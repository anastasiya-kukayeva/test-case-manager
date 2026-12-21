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

export function xrayTestSummary(testCase: Pick<TestCase, 'jiraTestName'>): string {
  const summary = testCase.jiraTestName.trim();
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
    blockedReason: !folderPath
      ? 'укажите название задачи в Xray'
      : xrayTestSummary(testCase)
        ? null
        : 'укажите название теста в Jira',
  };
}
