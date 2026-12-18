import type { TestCase } from '@/domain/types/testCase';
import type { XrayManualStep } from '@/domain/types/xray';
import { splitPmiSteps } from '@/domain/xray/splitPmiSteps';
import { xrayFolderPath } from '@/domain/xray/xrayFolderPath';

const SUMMARY_LIMIT = 255;

export type XrayCaseDraft = {
  summary: string;
  description: string;
  folderPath: string | null;
  steps: XrayManualStep[];
  warnings: string[];
  blockedReason: string | null;
};

export function xrayTestSummary(testCase: Pick<TestCase, 'number' | 'title' | 'goal'>): string {
  const title = testCase.title.trim();
  const goalLine =
    testCase.goal.plainText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) ?? '';
  const label = title || goalLine || 'Без названия';
  const number = testCase.number.trim();
  const summary = number ? `${number}. ${label}` : label;
  return summary.length > SUMMARY_LIMIT ? summary.slice(0, SUMMARY_LIMIT) : summary;
}

export function buildXrayCaseDraft(
  testCase: TestCase,
  task: { application: string; module: string; xrayTaskName: string },
): XrayCaseDraft {
  const folderPath = xrayFolderPath(task);
  const split = splitPmiSteps({
    steps: testCase.steps,
    verificationResult: testCase.verificationResult,
    preconditions: testCase.preconditions,
  });
  return {
    summary: xrayTestSummary(testCase),
    description: testCase.goal.plainText.trim(),
    folderPath,
    steps: split.steps,
    warnings: split.warnings,
    blockedReason: folderPath ? null : 'укажите название задачи в Xray',
  };
}
