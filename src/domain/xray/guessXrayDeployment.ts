import type { XrayDeploymentKind } from '@/domain/types/xray';

/** Hostname hint used before Jira serverInfo confirms the deployment. */
export function guessXrayDeployment(baseUrl: string): XrayDeploymentKind {
  const host = baseUrl.trim().toLowerCase();
  if (host.includes('.atlassian.net') || host.includes('.jira.com')) {
    return 'cloud';
  }
  return 'server';
}
