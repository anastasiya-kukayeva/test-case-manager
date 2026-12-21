import type { RecentTask, TaskDocument } from '@/domain/types';
import { projectFileService } from '@/infrastructure/project/projectFileService';
import { normalizeWorkspaceDirectory } from '@/infrastructure/workspace/paths';
import { readWorkspaceTaskList } from '@/infrastructure/workspace/workspaceCatalog';
import { useAppStore } from '@/stores/useAppStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { resolveTemplateId } from '@/templates/registry';

export type PmiExportTask = {
  taskKey: string;
  filePath: string | null;
  taskName: string;
  application: string;
  module: string;
  xrayTaskName: string;
  document: TaskDocument;
};

function exportTaskKey(filePath: string | null, taskId: string): string {
  if (!filePath) {
    return `id:${taskId}`;
  }
  return `file:${filePath.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()}`;
}

export function pmiExportTaskFromDocument(
  document: TaskDocument,
  filePath: string | null,
): PmiExportTask {
  return toExportTask(document, filePath);
}

function toExportTask(document: TaskDocument, filePath: string | null): PmiExportTask {
  const meta = document.meta;
  return {
    taskKey: exportTaskKey(filePath, meta.id),
    filePath,
    taskName: meta.name?.trim() || 'Без названия',
    application: meta.application?.trim() || '',
    module: meta.module?.trim() || '',
    xrayTaskName: meta.xrayTaskName?.trim() || '',
    document,
  };
}

/**
 * PMI tasks from the open document, the working folder and recent files.
 */
export async function loadPmiExportTasks(): Promise<PmiExportTask[]> {
  const tasks: PmiExportTask[] = [];
  const seen = new Set<string>();
  const take = (document: TaskDocument, filePath: string | null) => {
    if (resolveTemplateId(document.meta.templateId) !== 'pmi') {
      return;
    }
    const key = exportTaskKey(filePath, document.meta.id);
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    tasks.push(toExportTask(document, filePath));
  };

  const current = useProjectStore.getState().current;
  if (current) {
    take(current.document, current.filePath);
  }

  const sources: RecentTask[] = [];
  const workspaceDir = normalizeWorkspaceDirectory(
    useAppStore.getState().settings.storage.defaultProjectsDirectory,
  );
  if (workspaceDir && projectFileService.isAvailable()) {
    try {
      sources.push(...(await readWorkspaceTaskList(workspaceDir)));
    } catch {
      // The recent list still covers tasks outside a broken folder.
    }
  }
  sources.push(...(useAppStore.getState().recentProjects as RecentTask[]));

  for (const source of sources) {
    if (!source.filePath || source.filePath.startsWith('__unsaved__')) {
      continue;
    }
    if (seen.has(exportTaskKey(source.filePath, source.id))) {
      continue;
    }
    if (!projectFileService.isAvailable()) {
      break;
    }
    try {
      const opened = await projectFileService.openFromPath(source.filePath);
      take(opened.document, opened.filePath);
    } catch {
      // Skip unreadable files.
    }
  }

  return tasks.sort((left, right) => {
    const byApplication = left.application.localeCompare(right.application, 'ru');
    if (byApplication !== 0) {
      return byApplication;
    }
    const byModule = left.module.localeCompare(right.module, 'ru');
    if (byModule !== 0) {
      return byModule;
    }
    return (left.xrayTaskName || left.taskName).localeCompare(right.xrayTaskName || right.taskName, 'ru');
  });
}
