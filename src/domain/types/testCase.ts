import type { TestAttachment } from '@/domain/types/attachment';
import type {
  TestCasePriority,
  TestCaseStatus,
  TestResultOutcome,
} from '@/domain/types/enums';

export type RichTextContent = {
  html: string;
  plainText: string;
};

export type PsiStep = {
  id: string;
  content: RichTextContent;
};

export type PsiResultItem = {
  id: string;
  expected: RichTextContent;
  actual: RichTextContent;
};

export type TestCase = {
  id: string;
  number: string;
  title: string;
  /** Optional Jira Test summary. Empty until the editor field is filled. */
  jiraTestName: string;
  section: string;
  module: string;
  author: string;
  developer: string;
  businessAnalyst: string;
  priority: TestCasePriority;
  status: TestCaseStatus;
  goal: RichTextContent;
  goalImages: TestAttachment[];
  preconditions: string;
  /** Free-form steps text; supports numbered lists via rich text. */
  steps: RichTextContent;
  /** Numbered reproduction steps for the PSI template. */
  psiSteps?: PsiStep[];
  /** Paired expected/actual results for the PSI template. Numbers are shared. */
  psiResults?: PsiResultItem[];
  verificationResult: RichTextContent;
  verificationAttachments: TestAttachment[];
  testOutcome: TestResultOutcome;
  /** Whether the case is marked for a future report. Does not change export yet. */
  includeInReport: boolean;
  /** Whether the case is included in the rollback report. Absent means yes. */
  includeInRollbackReport: boolean;
  /** Marker for the shared regression list. */
  includeInRegression: boolean;
  /** Marker for this task's own regression list. */
  includeInTaskRegression: boolean;
  /** Imported from a regression report: shown on the regression pages only. */
  regressionOnly?: boolean;
  /** Xray Test issue id after a successful export. */
  xrayIssueId?: string;
  /** Xray Test issue key, for example CALC-123. */
  xrayIssueKey?: string;
  createdAt: string;
  updatedAt: string;
};

/** Either regression checkbox puts the case in the regression list once. */
export function isMarkedForRegression(testCase: {
  includeInRegression?: boolean;
  includeInTaskRegression?: boolean;
}): boolean {
  return Boolean(testCase.includeInRegression || testCase.includeInTaskRegression);
}

export type TestCaseSummary = Pick<
  TestCase,
  | 'id'
  | 'number'
  | 'title'
  | 'section'
  | 'module'
  | 'author'
  | 'developer'
  | 'businessAnalyst'
  | 'priority'
  | 'status'
  | 'createdAt'
  | 'updatedAt'
>;
