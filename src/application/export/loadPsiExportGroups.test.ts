import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadPsiExportGroups } from '@/application/export/loadPsiExportGroups';
import { createEmptyTaskDocument } from '@/domain/factories/createEntities';
import { projectFileService } from '@/infrastructure/project/projectFileService';
import { useAppStore } from '@/stores/useAppStore';
import { useProjectStore } from '@/stores/useProjectStore';

describe('loadPsiExportGroups', () => {
  beforeEach(() => {
    useProjectStore.setState({ current: null });
    useAppStore.setState({ recentProjects: [] });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps every PSI file, including copies that share one task id', async () => {
    const shared = createEmptyTaskDocument({
      meta: { id: 'same', name: 'Копия А', shortName: 'А', module: 'Депозиты', templateId: 'psi' },
    });
    const copy = createEmptyTaskDocument({
      meta: { id: 'same', name: 'Копия Б', shortName: 'Б', module: 'Депозиты', templateId: 'psi' },
    });
    const methodology = createEmptyTaskDocument({
      meta: { id: 'pmi', name: 'Методика', shortName: 'ПМИ', templateId: 'pmi' },
    });
    const files: Record<string, ReturnType<typeof createEmptyTaskDocument>> = {
      'D:/tasks/a.tctask': shared,
      'D:/tasks/b.tctask': copy,
      'D:/tasks/pmi.tctask': methodology,
    };

    vi.spyOn(projectFileService, 'isAvailable').mockReturnValue(true);
    vi.spyOn(projectFileService, 'openFromPath').mockImplementation(async (filePath: string) => {
      const document = files[filePath];
      if (!document) {
        throw new Error(`missing ${filePath}`);
      }
      return { filePath, document };
    });

    useAppStore.setState({
      recentProjects: [
        {
          id: 'same',
          name: 'Копия А',
          shortName: 'А',
          filePath: 'D:/tasks/a.tctask',
          openedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'same::D:/tasks/b.tctask',
          name: 'Копия Б',
          shortName: 'Б',
          filePath: 'D:/tasks/b.tctask',
          openedAt: '2026-01-02T00:00:00.000Z',
        },
        {
          id: 'pmi',
          name: 'Методика',
          filePath: 'D:/tasks/pmi.tctask',
          openedAt: '2026-01-03T00:00:00.000Z',
        },
      ],
    });

    const groups = await loadPsiExportGroups();
    const tasks = groups.flatMap((group) => group.tasks);

    expect(tasks.map((task) => task.taskShortLabel)).toEqual(['А', 'Б']);
    expect(new Set(tasks.map((task) => task.taskId)).size).toBe(2);
  });
});
