import { AppError } from '@/application/errors/AppError';
import { projectActions } from '@/application/project/projectActions';
import type { PmiExportTask } from '@/application/xray/loadPmiExportTasks';
import type { TestCase } from '@/domain/types/testCase';
import type { XrayPriorityMap } from '@/domain/types/xray';
import type { XrayCaseDraft } from '@/domain/xray/xrayTestDraft';
import { projectFileService } from '@/infrastructure/project/projectFileService';
import { xrayGateway } from '@/infrastructure/xray/xrayGateway';
import { useProjectStore } from '@/stores/useProjectStore';

export type XrayExportRow = {
  task: PmiExportTask;
  testCase: TestCase;
  draft: XrayCaseDraft;
};

export type XrayExportRowResult = {
  taskKey: string;
  caseId: string;
  ok: boolean;
  message: string;
  issueKey?: string;
};

function samePath(left: string | null, right: string | null): boolean {
  if (!left || !right) {
    return false;
  }
  const normalize = (value: string) => value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  return normalize(left) === normalize(right);
}

async function persistLink(
  task: PmiExportTask,
  caseId: string,
  link: { issueId: string; issueKey: string },
): Promise<void> {
  const current = useProjectStore.getState().current;
  const isCurrent = Boolean(
    current &&
      ((task.filePath && samePath(task.filePath, current.filePath)) ||
        (!task.filePath && current.document.meta.id === task.document.meta.id)),
  );
  if (isCurrent) {
    useProjectStore.getState().updateTestCase(caseId, {
      xrayIssueId: link.issueId,
      xrayIssueKey: link.issueKey,
    });
    const saved = await projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
    if (!saved) {
      throw new AppError('STORAGE_WRITE', 'Test создан в Xray, но задачу не удалось сохранить');
    }
    return;
  }
  if (!task.filePath) {
    throw new AppError('STORAGE_WRITE', 'Test создан в Xray, но у задачи нет файла');
  }
  const opened = await projectFileService.openFromPath(task.filePath);
  await projectFileService.saveToPath(task.filePath, {
    ...opened.document,
    testCases: opened.document.testCases.map((item) =>
      item.id === caseId
        ? { ...item, xrayIssueId: link.issueId, xrayIssueKey: link.issueKey }
        : item,
    ),
  });
}

export const xrayExportActions = {
  async createCases(input: {
    projectKey: string;
    rows: XrayExportRow[];
    priorityNames: XrayPriorityMap;
  }): Promise<XrayExportRowResult[]> {
    const projectKey = input.projectKey.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) {
      throw new AppError('VALIDATION', 'Укажите ключ проекта Jira, например CALC');
    }
    const results: XrayExportRowResult[] = [];
    for (const row of input.rows) {
      const caseId = row.testCase.id;
      if (row.draft.blockedReason || !row.draft.folderPath) {
        results.push({
          taskKey: row.task.taskKey,
          caseId,
          ok: false,
          message: row.draft.blockedReason ?? 'укажите название задачи в Xray',
        });
        continue;
      }
      if (row.testCase.xrayIssueKey) {
        results.push({
          taskKey: row.task.taskKey,
          caseId,
          ok: true,
          message: `уже в Xray ${row.testCase.xrayIssueKey}`,
          issueKey: row.testCase.xrayIssueKey,
        });
        continue;
      }
      try {
        const created = await xrayGateway.createManualTest({
          projectKey,
          folderPath: row.draft.folderPath,
          summary: row.draft.summary,
          description: row.draft.description,
          priorityName: input.priorityNames[row.testCase.priority]?.trim() ?? '',
          steps: row.draft.steps,
        });
        await persistLink(row.task, caseId, created);
        const warning = [...created.warnings, created.stepError].filter(Boolean).join(' ');
        results.push({
          taskKey: row.task.taskKey,
          caseId,
          ok: !created.stepError,
          message: warning || `создан ${created.issueKey}`,
          issueKey: created.issueKey,
        });
      } catch (error) {
        results.push({
          taskKey: row.task.taskKey,
          caseId,
          ok: false,
          message: error instanceof Error ? error.message : 'Не удалось создать тест',
        });
      }
    }
    return results;
  },

  async updateCase(input: {
    row: XrayExportRow;
    priorityNames: XrayPriorityMap;
  }): Promise<XrayExportRowResult> {
    const { row } = input;
    const caseId = row.testCase.id;
    const issueKey = row.testCase.xrayIssueKey?.trim() ?? '';
    if (!issueKey) {
      return {
        taskKey: row.task.taskKey,
        caseId,
        ok: false,
        message: 'У кейса нет ключа Xray',
      };
    }
    if (row.draft.blockedReason || !row.draft.folderPath) {
      return {
        taskKey: row.task.taskKey,
        caseId,
        ok: false,
        message: row.draft.blockedReason ?? 'укажите название задачи в Xray',
      };
    }
    try {
      const updated = await xrayGateway.updateManualTest({
        issueKey,
        issueId: row.testCase.xrayIssueId?.trim() ?? '',
        folderPath: row.draft.folderPath,
        summary: row.draft.summary,
        description: row.draft.description,
        priorityName: input.priorityNames[row.testCase.priority]?.trim() ?? '',
        steps: row.draft.steps,
      });
      if (updated.issueId && updated.issueId !== row.testCase.xrayIssueId) {
        await persistLink(row.task, caseId, { issueId: updated.issueId, issueKey: updated.issueKey });
      }
      return {
        taskKey: row.task.taskKey,
        caseId,
        ok: !updated.stepError,
        message: updated.stepError || `обновлён ${updated.issueKey}`,
        issueKey: updated.issueKey,
      };
    } catch (error) {
      return {
        taskKey: row.task.taskKey,
        caseId,
        ok: false,
        message: error instanceof Error ? error.message : 'Не удалось обновить тест',
        issueKey,
      };
    }
  },
};
