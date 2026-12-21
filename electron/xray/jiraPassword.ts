import fs from 'node:fs';
import path from 'node:path';

const PASSWORD_KEY = 'JIRA_PASSWORD';

function readPasswordFile(filePath: string): string {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }
    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }
    const key = trimmed.slice(0, separator).trim();
    if (key !== PASSWORD_KEY) {
      continue;
    }
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    return value;
  }
  return '';
}

/** Reads JIRA_PASSWORD from the project .env. Does not log the value. */
export function loadJiraPassword(appRoot: string): void {
  if (process.env[PASSWORD_KEY]?.trim()) {
    return;
  }
  const password = readPasswordFile(path.join(appRoot, '.env'));
  if (password) {
    process.env[PASSWORD_KEY] = password;
  }
}

export function jiraPasswordFromEnv(): string {
  return process.env[PASSWORD_KEY]?.trim() ?? '';
}
