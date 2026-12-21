import type { TestCasePriority } from '@/domain/types/enums';

export type XrayRegion = 'auto' | 'us' | 'eu' | 'au';

export type XrayAuthMode = 'token' | 'password';

export type XrayDeploymentKind = 'cloud' | 'server';

export type XrayPriorityMap = Record<TestCasePriority, string>;

/** Credentials and options stored in electron-store, not in the task file. */
export type XrayConnection = {
  baseUrl: string;
  deployment: XrayDeploymentKind | null;
  email: string;
  apiToken: string;
  clientId: string;
  clientSecret: string;
  region: XrayRegion;
  authMode: XrayAuthMode;
  personalToken: string;
  username: string;
  password: string;
  priorityNames: XrayPriorityMap;
};

export type XrayPriorityOption = {
  id: string;
  name: string;
};

export type XrayProbeResult = {
  ok: boolean;
  deployment: XrayDeploymentKind | null;
  deploymentLabel: string;
  message: string;
  priorities: XrayPriorityOption[];
};

export type XrayManualStep = {
  action: string;
  data: string;
  result: string;
};

export type XrayCreateTestRequest = {
  projectKey: string;
  folderPath: string;
  summary: string;
  description: string;
  priorityName: string;
  steps: XrayManualStep[];
};

/** Update one existing Test. The Jira key is the stored xrayIssueKey. */
export type XrayUpdateTestRequest = {
  issueKey: string;
  issueId: string;
  folderPath: string;
  summary: string;
  description: string;
  priorityName: string;
  steps: XrayManualStep[];
};

export type XrayCreatedTest = {
  issueId: string;
  issueKey: string;
  warnings: string[];
  /** Present when the Test exists but steps or the folder were not finished. */
  stepError?: string;
};

export const EMPTY_XRAY_PRIORITY_MAP: XrayPriorityMap = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Highest',
};

export const EMPTY_XRAY_CONNECTION: XrayConnection = {
  baseUrl: '',
  deployment: null,
  email: '',
  apiToken: '',
  clientId: '',
  clientSecret: '',
  region: 'auto',
  authMode: 'token',
  personalToken: '',
  username: '',
  password: '',
  priorityNames: { ...EMPTY_XRAY_PRIORITY_MAP },
};
