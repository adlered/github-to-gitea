import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { RepositorySyncEntity } from '../../entities/repository-sync.entity';
import { SyncTaskEntity } from '../../entities/sync-task.entity';
import { RuntimeConfigService } from '../../config/config.service';
import { SyncQueueService } from './sync-queue.service';
import { SyncService } from './sync.service';

@Injectable()
export class SyncBootstrapService implements OnModuleInit {
  constructor(
    @InjectRepository(RepositorySyncEntity)
    private readonly repositorySyncRepo: Repository<RepositorySyncEntity>,
    private readonly configService: RuntimeConfigService,
    private readonly syncQueueService: SyncQueueService,
    private readonly syncService: SyncService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.syncQueueService.resetInterruptedTasks();
    if (!this.configService.isConfigured()) {
      return;
    }
    const activeRepoNames = await this.resumePendingTasks();
    await this.enqueueUnsyncedRepositories(activeRepoNames);
  }

  private async resumePendingTasks(): Promise<Set<string>> {
    const pendingTasks = await this.syncQueueService.listPendingTasks();
    const activeRepoNames = new Set<string>();
    for (const task of pendingTasks) {
      activeRepoNames.add(task.repoFullName);
      this.syncQueueService.resume(task.id, await this.createRunner(task));
    }
    return activeRepoNames;
  }

  private async createRunner(task: SyncTaskEntity): Promise<() => Promise<unknown>> {
    const entity = await this.repositorySyncRepo.findOne({ where: { fullName: task.repoFullName } });
    if (!entity) {
      return async () => {
        throw new Error(`Pending sync task ${task.id} cannot be resumed because repository '${task.repoFullName}' no longer exists`);
      };
    }
    return () => this.syncService.syncEntity(entity);
  }

  private async enqueueUnsyncedRepositories(activeRepoNames: Set<string>): Promise<void> {
    const unsynced = await this.repositorySyncRepo.find({ where: { lastSyncedAt: IsNull(), enabled: true } });
    for (const entity of unsynced) {
      if (activeRepoNames.has(entity.fullName)) {
        continue;
      }
      activeRepoNames.add(entity.fullName);
      await this.syncQueueService.enqueue(entity.fullName, () => this.syncService.syncEntity(entity));
    }
  }
}
