import { AppError } from '@/application/errors/AppError';
import { notifyError } from '@/application/errors/errorHandler';
import { projectActions } from '@/application/project/projectActions';
import type { TaskDocument } from '@/domain/types';
import { projectFileService } from '@/infrastructure/project/projectFileService';
import { useProjectStore } from '@/stores/useProjectStore';

/** One block of conclusions. The same text from several tasks is kept once. */
export function joinRegressionConclusions(texts: string[]): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  for (const text of texts) {
    const trimmed = text.trim();
    if (!trimmed || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    parts.push(trimmed);
  }
  return parts.join('\n\n');
}

function isOpenTask(taskId: string, taskFilePath: string | null): boolean {
  const current = useProjectStore.getState().current;
  if (!current) {
    return false;
  }
  return (
    current.document.meta.id === taskId ||
    Boolean(taskFilePath && current.filePath === taskFilePath)
  );
}

/** Write «Выводы и рекомендации» onto the task file. */
export async function saveRegressionConclusions(args: {
  taskId: string;
  taskFilePath: string | null;
  conclusions: string;
}): Promise<boolean> {
  try {
    if (isOpenTask(args.taskId, args.taskFilePath)) {
      const current = useProjectStore.getState().current;
      if ((current?.document.meta.regressionConclusions ?? '') === args.conclusions) {
        return true;
      }
      useProjectStore.getState().updateProjectMeta({ regressionConclusions: args.conclusions });
      return projectActions.save({ silent: true });
    }

    if (!args.taskFilePath || args.taskFilePath.startsWith('__unsaved__')) {
      throw new AppError(
        'VALIDATION',
        'Задача не сохранена в файл. Откройте её и сохраните, затем повторите ввод.',
      );
    }
    if (!projectFileService.isAvailable()) {
      throw new AppError('IPC_UNAVAILABLE', 'Сохранение доступно только в Electron');
    }

    const opened = await projectFileService.openFromPath(args.taskFilePath);
    if ((opened.document.meta.regressionConclusions ?? '') === args.conclusions) {
      return true;
    }
    const document: TaskDocument = {
      ...opened.document,
      meta: {
        ...opened.document.meta,
        regressionConclusions: args.conclusions,
        updatedAt: new Date().toISOString(),
      },
    };
    await projectFileService.saveToPath(args.taskFilePath, document);
    return true;
  } catch (error) {
    notifyError(error, { title: 'Не удалось сохранить выводы' });
    return false;
  }
}
