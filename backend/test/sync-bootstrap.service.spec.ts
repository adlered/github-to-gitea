import { SyncBootstrapService } from '../src/modules/sync/sync-bootstrap.service';

describe('SyncBootstrapService', () => {
  it('restores pending tasks and skips duplicate unsynced repos on startup', async () => {
    const pendingTask = { id: 11, repoFullName: 'foo/pending' } as any;
    const pendingEntity = { fullName: 'foo/pending', lastSyncedAt: null, enabled: true } as any;
    const idleEntity = { fullName: 'foo/idle', lastSyncedAt: null, enabled: true } as any;
    const repositorySyncRepo = {
      findOne: jest.fn().mockImplementation(async ({ where: { fullName } }) => (fullName === 'foo/pending' ? pendingEntity : null)),
      find: jest.fn().mockResolvedValue([pendingEntity, idleEntity]),
    } as any;
    const queueService = {
      resetInterruptedTasks: jest.fn().mockResolvedValue(undefined),
      listPendingTasks: jest.fn().mockResolvedValue([pendingTask]),
      resume: jest.fn(),
      enqueue: jest.fn().mockResolvedValue({ id: 99 }),
    } as any;
    const syncService = {
      syncEntity: jest.fn().mockResolvedValue(pendingEntity),
    } as any;

    const service = new SyncBootstrapService(
      repositorySyncRepo,
      { isConfigured: () => true } as any,
      queueService,
      syncService,
    );

    await service.onModuleInit();

    expect(queueService.resetInterruptedTasks).toHaveBeenCalledTimes(1);
    expect(queueService.listPendingTasks).toHaveBeenCalledTimes(1);
    expect(queueService.resume).toHaveBeenCalledWith(11, expect.any(Function));
    expect(queueService.enqueue).toHaveBeenCalledTimes(1);
    expect(queueService.enqueue).toHaveBeenCalledWith('foo/idle', expect.any(Function));

    await queueService.resume.mock.calls[0][1]();
    expect(syncService.syncEntity).toHaveBeenCalledWith(pendingEntity);
  });

  it('fails a recovered task when its repository record is missing', async () => {
    const missingTask = { id: 7, repoFullName: 'foo/missing' } as any;
    const queueService = {
      resetInterruptedTasks: jest.fn().mockResolvedValue(undefined),
      listPendingTasks: jest.fn().mockResolvedValue([missingTask]),
      resume: jest.fn(),
      enqueue: jest.fn(),
    } as any;

    const service = new SyncBootstrapService(
      {
        findOne: jest.fn().mockResolvedValue(null),
        find: jest.fn().mockResolvedValue([]),
      } as any,
      { isConfigured: () => true } as any,
      queueService,
      { syncEntity: jest.fn() } as any,
    );

    await service.onModuleInit();

    await expect(queueService.resume.mock.calls[0][1]()).rejects.toThrow(
      "Pending sync task 7 cannot be resumed because repository 'foo/missing' no longer exists",
    );
    expect(queueService.enqueue).not.toHaveBeenCalled();
  });
});
