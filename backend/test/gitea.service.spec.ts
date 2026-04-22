import { EventEmitter } from 'node:events';
import * as childProcess from 'node:child_process';
import { GiteaService } from '../src/modules/gitea/gitea.service';

describe('GiteaService', () => {
  const configService = {
    loadConfig: jest.fn().mockReturnValue({
      giteaBaseUrl: 'https://gitea.example.com',
      giteaToken: 'token',
      giteaAdminPassword: 'admin-password',
    }),
  } as any;

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('normalizes username when ensuring user exists', async () => {
    const service = new GiteaService(configService);
    const ensureUserSpy = jest.spyOn(service as any, 'ensureUser').mockResolvedValue(undefined);

    await service.ensureUserExists('  alice  ');

    expect(ensureUserSpy).toHaveBeenCalledWith('alice');
  });

  it('stars repository for target user via sudo header', async () => {
    const fetchMock = jest.spyOn(global, 'fetch' as any).mockResolvedValueOnce({ ok: true, status: 204 } as any);
    const service = new GiteaService(configService);

    await service.starRepositoryForUser('alice', 'org', 'repo');

    expect(fetchMock).toHaveBeenCalledWith(
      'https://gitea.example.com/api/v1/user/starred/org/repo',
      expect.objectContaining({
        method: 'PUT',
        headers: expect.objectContaining({
          Authorization: 'token token',
          Sudo: 'alice',
        }),
      }),
    );
  });

  it('runs git with hidden window on Windows', async () => {
    const spawnSpy = jest.spyOn(childProcess, 'spawn').mockImplementation(() => {
      const stderr = new EventEmitter();
      const proc = new EventEmitter() as EventEmitter & { stderr: EventEmitter };
      proc.stderr = stderr;
      setImmediate(() => proc.emit('exit', 0));
      return proc as any;
    });
    const service = new GiteaService(configService);

    await (service as any).runGit(['status'], 'C:/tmp/repo', { TEST_ENV: '1' });

    expect(spawnSpy).toHaveBeenCalledWith(
      'git',
      ['status'],
      expect.objectContaining({
        cwd: 'C:/tmp/repo',
        stdio: ['ignore', 'ignore', 'pipe'],
        windowsHide: true,
        env: expect.objectContaining({ TEST_ENV: '1' }),
      }),
    );
  });
});
