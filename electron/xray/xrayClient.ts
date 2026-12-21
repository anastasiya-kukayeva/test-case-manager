import { session, type Session } from 'electron';
import { jiraPasswordFromEnv } from './jiraPassword';

export type XrayDeploymentKind = 'cloud' | 'server';

export type XrayConnectionInput = {
  baseUrl: string;
  deployment: XrayDeploymentKind | null;
  email: string;
  apiToken: string;
  clientId: string;
  clientSecret: string;
  region: 'auto' | 'us' | 'eu' | 'au';
  authMode: 'token' | 'password';
  personalToken: string;
  username: string;
  password: string;
};

export type XrayProbeResult = {
  ok: boolean;
  deployment: XrayDeploymentKind | null;
  deploymentLabel: string;
  message: string;
  priorities: Array<{ id: string; name: string }>;
};

export type XrayCreateTestRequest = {
  projectKey: string;
  folderPath: string;
  summary: string;
  description: string;
  priorityName: string;
  steps: Array<{ action: string; data: string; result: string }>;
};

export type XrayCreatedTest = {
  issueId: string;
  issueKey: string;
  warnings: string[];
  stepError?: string;
};

export type XrayUpdateTestRequest = {
  issueKey: string;
  issueId: string;
  folderPath: string;
  summary: string;
  description: string;
  priorityName: string;
  steps: Array<{ action: string; data: string; result: string }>;
};

const REGION_HOSTS: Record<'us' | 'eu' | 'au', string> = {
  us: 'https://us.xray.cloud.getxray.app',
  eu: 'https://eu.xray.cloud.getxray.app',
  au: 'https://au.xray.cloud.getxray.app',
};

type CloudToken = {
  host: string;
  clientId: string;
  token: string;
  expiresAt: number;
};

let cloudToken: CloudToken | null = null;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function normalizeJiraBaseUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Укажите адрес Jira');
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProtocol);
  } catch {
    throw new Error('Адрес Jira не похож на ссылку');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('Адрес Jira должен начинаться с http:// или https://');
  }
  return url.origin;
}

function jiraErrorMessage(body: unknown, status: number): string {
  const record = asRecord(body);
  if (record) {
    if (Array.isArray(record.errorMessages) && record.errorMessages.length > 0) {
      return record.errorMessages.map((item) => String(item)).join('; ');
    }
    const errors = asRecord(record.errors);
    if (errors) {
      const text = Object.entries(errors)
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join('; ');
      if (text) {
        return text;
      }
    }
    if (typeof record.message === 'string' && record.message.trim()) {
      return record.message.trim();
    }
    const graphqlErrors = Array.isArray(record.errors) ? record.errors : [];
    const graphqlText = graphqlErrors
      .map((item) => {
        const entry = asRecord(item);
        return entry && typeof entry.message === 'string' ? entry.message : '';
      })
      .filter(Boolean)
      .join('; ');
    if (graphqlText) {
      return graphqlText;
    }
  }
  if (typeof body === 'string' && body.trim()) {
    return body.trim().slice(0, 400);
  }
  return `HTTP ${status}`;
}

function describeNetworkError(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  const seen = new Set<unknown>();
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const record = current as { message?: unknown; code?: unknown; cause?: unknown };
    if (typeof record.code === 'string' && record.code) {
      parts.push(record.code);
    }
    if (typeof record.message === 'string' && record.message && record.message !== 'fetch failed') {
      parts.push(record.message);
    }
    current = record.cause;
  }
  const text = parts.join(' ');
  if (/ENOTFOUND|EAI_AGAIN|ERR_NAME_NOT_RESOLVED/i.test(text)) {
    return 'Адрес Jira не найден. Проверьте имя сервера.';
  }
  if (/ECONNREFUSED|ERR_CONNECTION_REFUSED/i.test(text)) {
    return 'Jira не приняла соединение. Проверьте адрес и порт.';
  }
  if (/CERT|certificate|ERR_CERT|UNABLE_TO_VERIFY|SELF_SIGNED/i.test(text)) {
    return 'Сертификат Jira не принят. Откройте этот адрес в браузере и проверьте, что сертификат установлен на этом компьютере.';
  }
  if (/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|ERR_CONNECTION_TIMED_OUT|TimeoutError|aborted/i.test(text)) {
    return 'Jira не ответила за 30 секунд.';
  }
  if (/ERR_PROXY|PROXY/i.test(text)) {
    return 'Прокси не пустил запрос к Jira.';
  }
  const detail = parts.filter((part) => !/^[A-Z0-9_]+$/.test(part)).join('; ');
  return detail ? `Нет соединения с Jira: ${detail}` : 'Нет соединения с Jira';
}

let jiraSession: Session | null = null;

function jiraRequestSession(): Session {
  if (!jiraSession) {
    // A browser User-Agent makes Jira treat POST as a browser call and fail XSRF,
    // even when X-Atlassian-Token is no-check. Keep the app window user agent unchanged.
    jiraSession = session.fromPartition('jira-rest');
    jiraSession.setUserAgent('test-case-manager');
  }
  return jiraSession;
}

async function requestText(
  url: string,
  init: RequestInit,
): Promise<{ status: number; body: unknown; text: string }> {
  let response: Response;
  try {
    // Chromium stack: Windows certificate store and system proxy, unlike Node fetch.
    response = await jiraRequestSession().fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  } catch (error) {
    throw new Error(describeNetworkError(error));
  }
  const text = await response.text();
  let body: unknown = text;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = text;
    }
  } else {
    body = null;
  }
  return { status: response.status, body, text };
}

function authHeaders(connection: XrayConnectionInput, baseUrl: string): Record<string, string> {
  if (connection.deployment === 'cloud' || baseUrl.includes('.atlassian.net')) {
    const email = connection.email.trim();
    const token = connection.apiToken.trim();
    if (!email || !token) {
      throw new Error('Для Jira Cloud нужны email и API-токен Atlassian');
    }
    const basic = Buffer.from(`${email}:${token}`, 'utf8').toString('base64');
    return {
      Authorization: `Basic ${basic}`,
      Accept: 'application/json',
      'X-Atlassian-Token': 'no-check',
    };
  }
  if (connection.authMode === 'password') {
    const username = connection.username.trim();
    const password = connection.password || jiraPasswordFromEnv();
    if (!username || !password) {
      throw new Error('Для Jira укажите логин и пароль');
    }
    const basic = Buffer.from(`${username}:${password}`, 'utf8').toString('base64');
    return {
      Authorization: `Basic ${basic}`,
      Accept: 'application/json',
      'X-Atlassian-Token': 'no-check',
    };
  }
  const personal = connection.personalToken.trim();
  if (!personal) {
    throw new Error('Для Jira укажите персональный токен');
  }
  return {
    Authorization: `Bearer ${personal}`,
    Accept: 'application/json',
    'X-Atlassian-Token': 'no-check',
  };
}

function deploymentFromServerInfo(
  body: unknown,
  baseUrl: string,
): { kind: XrayDeploymentKind; label: string } {
  const record = asRecord(body);
  const raw = typeof record?.deploymentType === 'string' ? record.deploymentType : '';
  if (raw.toLowerCase() === 'cloud' || baseUrl.includes('.atlassian.net')) {
    return { kind: 'cloud', label: 'Jira Cloud' };
  }
  if (raw.toLowerCase().includes('data')) {
    return { kind: 'server', label: 'Jira Data Center' };
  }
  return { kind: 'server', label: raw ? `Jira ${raw}` : 'Jira Server' };
}

async function readPriorities(
  baseUrl: string,
  headers: Record<string, string>,
  api: '2' | '3',
): Promise<Array<{ id: string; name: string }>> {
  const response = await requestText(`${baseUrl}/rest/api/${api}/priority`, { headers });
  if (response.status < 200 || response.status >= 300 || !Array.isArray(response.body)) {
    return [];
  }
  return response.body.flatMap((item) => {
    const record = asRecord(item);
    if (!record || typeof record.name !== 'string') {
      return [];
    }
    return [{ id: String(record.id ?? record.name), name: record.name }];
  });
}

async function authenticateCloud(host: string, clientId: string, clientSecret: string): Promise<string> {
  const cached = cloudToken;
  if (
    cached &&
    cached.host === host &&
    cached.clientId === clientId &&
    cached.expiresAt > Date.now()
  ) {
    return cached.token;
  }
  const response = await requestText(`${host}/api/v2/authenticate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ client_id: clientId, client_secret: clientSecret }),
  });
  if (response.status < 200 || response.status >= 300 || typeof response.body !== 'string' || !response.body) {
    throw new Error(jiraErrorMessage(response.body, response.status));
  }
  cloudToken = {
    host,
    clientId,
    token: response.body,
    expiresAt: Date.now() + 23 * 60 * 60 * 1000,
  };
  return response.body;
}

async function probeCloudXray(connection: XrayConnectionInput): Promise<string> {
  const clientId = connection.clientId.trim();
  const clientSecret = connection.clientSecret.trim();
  if (!clientId || !clientSecret) {
    throw new Error('Укажите Client ID и Client Secret Xray');
  }
  const regions = connection.region === 'auto' ? (['us', 'eu', 'au'] as const) : [connection.region];
  let lastError = 'Xray не принял ключ';
  for (const region of regions) {
    try {
      await authenticateCloud(REGION_HOSTS[region], clientId, clientSecret);
      return REGION_HOSTS[region];
    } catch (error) {
      lastError = error instanceof Error ? error.message : lastError;
    }
  }
  throw new Error(lastError);
}

async function probeServerXray(baseUrl: string, headers: Record<string, string>): Promise<void> {
  const response = await requestText(`${baseUrl}/rest/raven/1.0/api/settings/teststepstatuses`, {
    headers,
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error('Jira отвечает, у пользователя нет доступа к Xray');
  }
  if (response.status < 200 || response.status >= 300) {
    throw new Error('На этом Jira не отвечает Xray (/rest/raven)');
  }
}

function textField(record: Record<string, unknown>, key: string): string {
  return typeof record[key] === 'string' ? record[key] : '';
}

export function parseXrayConnection(value: unknown): XrayConnectionInput {
  const record = asRecord(value) ?? {};
  const region = textField(record, 'region');
  const authMode = textField(record, 'authMode');
  const deployment = textField(record, 'deployment');
  return {
    baseUrl: textField(record, 'baseUrl'),
    deployment: deployment === 'cloud' || deployment === 'server' ? deployment : null,
    email: textField(record, 'email'),
    apiToken: textField(record, 'apiToken'),
    clientId: textField(record, 'clientId'),
    clientSecret: textField(record, 'clientSecret'),
    region: region === 'us' || region === 'eu' || region === 'au' ? region : 'auto',
    authMode: authMode === 'password' ? 'password' : 'token',
    personalToken: textField(record, 'personalToken'),
    username: textField(record, 'username'),
    password: textField(record, 'password'),
  };
}

export async function probeXray(connection: XrayConnectionInput): Promise<XrayProbeResult> {
  try {
    const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
    const headers = authHeaders(
      {
        ...connection,
        deployment: connection.deployment ?? (baseUrl.includes('.atlassian.net') ? 'cloud' : 'server'),
      },
      baseUrl,
    );
    const info = await requestText(`${baseUrl}/rest/api/2/serverInfo`, { headers });
    if (info.status < 200 || info.status >= 300) {
      return {
        ok: false,
        deployment: null,
        deploymentLabel: '',
        message: `Jira не ответила: ${jiraErrorMessage(info.body, info.status)}`,
        priorities: [],
      };
    }
    const deployment = deploymentFromServerInfo(info.body, baseUrl);
    const priorities = await readPriorities(baseUrl, headers, deployment.kind === 'cloud' ? '3' : '2');
    try {
      if (deployment.kind === 'cloud') {
        await probeCloudXray(connection);
      } else {
        await probeServerXray(baseUrl, headers);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Xray не отвечает';
      return {
        ok: false,
        deployment: deployment.kind,
        deploymentLabel: deployment.label,
        message: `${deployment.label} отвечает. ${message}`,
        priorities,
      };
    }
    return {
      ok: true,
      deployment: deployment.kind,
      deploymentLabel: deployment.label,
      message: `${deployment.label}, Xray отвечает`,
      priorities,
    };
  } catch (error) {
    return {
      ok: false,
      deployment: null,
      deploymentLabel: '',
      message: error instanceof Error ? error.message : 'Не удалось проверить соединение',
      priorities: [],
    };
  }
}

function plainTextToAdf(text: string): Record<string, unknown> {
  const lines = text.split(/\r?\n/);
  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) =>
      line
        ? { type: 'paragraph', content: [{ type: 'text', text: line }] }
        : { type: 'paragraph' },
    ),
  };
}

function readIssueKey(value: unknown, depth = 0): string {
  if (depth > 6 || value == null) {
    return '';
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return readIssueKey(JSON.parse(trimmed) as unknown, depth + 1);
      } catch {
        return '';
      }
    }
    return /^[A-Z][A-Z0-9_]+-\d+$/.test(trimmed) ? trimmed : '';
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const key = readIssueKey(item, depth + 1);
      if (key) {
        return key;
      }
    }
    return '';
  }
  const record = asRecord(value);
  if (!record) {
    return '';
  }
  if (typeof record.key === 'string') {
    const key = readIssueKey(record.key, depth + 1);
    if (key) {
      return key;
    }
  }
  for (const nested of Object.values(record)) {
    const key = readIssueKey(nested, depth + 1);
    if (key) {
      return key;
    }
  }
  return '';
}

async function cloudHost(connection: XrayConnectionInput): Promise<string> {
  if (connection.region !== 'auto') {
    return REGION_HOSTS[connection.region];
  }
  return probeCloudXray(connection);
}

async function createCloudTest(
  connection: XrayConnectionInput,
  test: XrayCreateTestRequest,
): Promise<XrayCreatedTest> {
  const host = await cloudHost(connection);
  const token = await authenticateCloud(host, connection.clientId.trim(), connection.clientSecret.trim());
  const fields: Record<string, unknown> = {
    summary: test.summary,
    project: { key: test.projectKey },
  };
  if (test.description.trim()) {
    fields.description = plainTextToAdf(test.description);
  }
  if (test.priorityName.trim()) {
    fields.priority = { name: test.priorityName.trim() };
  }
  const query = `
    mutation CreateManualTest($folderPath: String, $steps: [CreateStepInput], $jira: JSON!) {
      createTest(
        testType: { name: "Manual" }
        folderPath: $folderPath
        steps: $steps
        jira: $jira
      ) {
        test {
          issueId
          jira(fields: ["key"])
        }
        warnings
      }
    }
  `;
  const response = await requestText(`${host}/api/v2/graphql`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      query,
      variables: {
        folderPath: test.folderPath,
        steps: test.steps.map((step) => ({
          action: step.action,
          data: step.data,
          result: step.result,
        })),
        jira: { fields },
      },
    }),
  });
  const record = asRecord(response.body);
  const errors = record && Array.isArray(record.errors) ? record.errors : [];
  if (response.status < 200 || response.status >= 300 || errors.length > 0) {
    throw new Error(jiraErrorMessage(response.body, response.status));
  }
  const data = asRecord(record?.data);
  const created = asRecord(data?.createTest);
  const testNode = asRecord(created?.test);
  const issueId = typeof testNode?.issueId === 'string' ? testNode.issueId : '';
  const issueKey = readIssueKey(testNode?.jira);
  if (!issueId || !issueKey) {
    throw new Error('Xray создал ответ без ключа задачи');
  }
  const warnings = Array.isArray(created?.warnings)
    ? created.warnings.map((item) => String(item)).filter(Boolean)
    : [];
  return { issueId, issueKey, warnings };
}

type FolderNode = { id: number; name: string; folders: FolderNode[] };

function readFolderNode(value: unknown): FolderNode | null {
  const record = asRecord(value);
  if (!record || typeof record.name !== 'string' || typeof record.id !== 'number') {
    return null;
  }
  const folders = Array.isArray(record.folders)
    ? record.folders.flatMap((item) => {
        const node = readFolderNode(item);
        return node ? [node] : [];
      })
    : [];
  return { id: record.id, name: record.name, folders };
}

async function loadFolderTree(
  baseUrl: string,
  headers: Record<string, string>,
  projectKey: string,
): Promise<{ rootId: number; children: FolderNode[] }> {
  const response = await requestText(
    `${baseUrl}/rest/raven/1.0/api/testrepository/${encodeURIComponent(projectKey)}/folders`,
    { headers },
  );
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Не удалось прочитать папки Xray: ${jiraErrorMessage(response.body, response.status)}`);
  }
  const record = asRecord(response.body);
  const rootId = record && typeof record.id === 'number' ? record.id : -1;
  const children = Array.isArray(record?.folders)
    ? record.folders.flatMap((item) => {
        const node = readFolderNode(item);
        return node ? [node] : [];
      })
    : [];
  return { rootId, children };
}

function readCreatedFolderId(body: unknown): number | null {
  if (typeof body === 'number') {
    return body;
  }
  const record = asRecord(body);
  if (!record) {
    return null;
  }
  if (typeof record.id === 'number') {
    return record.id;
  }
  if (typeof record.id === 'string' && Number.isFinite(Number(record.id))) {
    return Number(record.id);
  }
  return null;
}

async function ensureFolder(
  baseUrl: string,
  headers: Record<string, string>,
  projectKey: string,
  folderPath: string,
): Promise<number> {
  const segments = folderPath.split('/').map((segment) => segment.trim()).filter(Boolean);
  let tree = await loadFolderTree(baseUrl, headers, projectKey);
  let parentId = tree.rootId;
  let children = tree.children;
  for (const segment of segments) {
    const existing = children.find((folder) => folder.name === segment);
    if (existing) {
      parentId = existing.id;
      children = existing.folders;
      continue;
    }
    const created = await requestText(
      `${baseUrl}/rest/raven/1.0/api/testrepository/${encodeURIComponent(projectKey)}/folders/${parentId}`,
      {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: segment }),
      },
    );
    if (created.status < 200 || created.status >= 300) {
      throw new Error(`Не удалось создать папку «${segment}»: ${jiraErrorMessage(created.body, created.status)}`);
    }
    const id = readCreatedFolderId(created.body);
    if (id == null) {
      tree = await loadFolderTree(baseUrl, headers, projectKey);
      parentId = tree.rootId;
      children = tree.children;
      for (const part of segments.slice(0, segments.indexOf(segment) + 1)) {
        const found = children.find((folder) => folder.name === part);
        if (!found) {
          throw new Error(`Папка «${segment}» не появилась в Test Repository`);
        }
        parentId = found.id;
        children = found.folders;
      }
      continue;
    }
    parentId = id;
    children = [];
  }
  return parentId;
}

async function findTestTypeFieldId(
  baseUrl: string,
  headers: Record<string, string>,
): Promise<string | null> {
  const response = await requestText(`${baseUrl}/rest/api/2/field`, { headers });
  if (!Array.isArray(response.body)) {
    return null;
  }
  const match = response.body.find((item) => {
    const record = asRecord(item);
    return record?.custom === true && typeof record.name === 'string' && record.name.trim().toLowerCase() === 'test type';
  });
  const record = asRecord(match);
  return record && typeof record.id === 'string' ? record.id : null;
}

async function createServerTest(
  connection: XrayConnectionInput,
  test: XrayCreateTestRequest,
): Promise<XrayCreatedTest> {
  const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
  const headers = authHeaders({ ...connection, deployment: 'server' }, baseUrl);
  const fields: Record<string, unknown> = {
    project: { key: test.projectKey },
    summary: test.summary,
    issuetype: { name: 'Test' },
  };
  if (test.description.trim()) {
    fields.description = test.description;
  }
  if (test.priorityName.trim()) {
    fields.priority = { name: test.priorityName.trim() };
  }
  const testTypeFieldId = await findTestTypeFieldId(baseUrl, headers);
  if (testTypeFieldId) {
    fields[testTypeFieldId] = { value: 'Manual' };
  }
  const created = await requestText(`${baseUrl}/rest/api/2/issue`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  const createdRecord = asRecord(created.body);
  if (created.status < 200 || created.status >= 300 || !createdRecord) {
    throw new Error(jiraErrorMessage(created.body, created.status));
  }
  const issueKey = typeof createdRecord.key === 'string' ? createdRecord.key : '';
  const issueId = createdRecord.id != null ? String(createdRecord.id) : '';
  if (!issueKey) {
    throw new Error('Jira создала задачу без ключа');
  }

  const warnings: string[] = [];
  if (!testTypeFieldId) {
    warnings.push('Поле Test Type не найдено, тип Manual не проставлен');
  }
  let stepError: string | undefined;
  for (const [index, step] of test.steps.entries()) {
    const stepResponse = await requestText(
      `${baseUrl}/rest/raven/1.0/api/test/${encodeURIComponent(issueKey)}/step`,
      {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: step.action,
          data: step.data,
          result: step.result,
        }),
      },
    );
    if (stepResponse.status < 200 || stepResponse.status >= 300) {
      stepError = `Шаг ${index + 1} не записан: ${jiraErrorMessage(stepResponse.body, stepResponse.status)}`;
      break;
    }
  }
  if (!stepError) {
    try {
      const folderId = await ensureFolder(baseUrl, headers, test.projectKey, test.folderPath);
      const linked = await requestText(
        `${baseUrl}/rest/raven/1.0/api/testrepository/${encodeURIComponent(test.projectKey)}/folders/${folderId}/tests`,
        {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ add: [issueKey] }),
        },
      );
      if (linked.status < 200 || linked.status >= 300) {
        stepError = `Test создан, но не попал в папку: ${jiraErrorMessage(linked.body, linked.status)}`;
      }
    } catch (error) {
      stepError = error instanceof Error ? error.message : 'Test создан, но папка не собрана';
    }
  }
  return { issueId, issueKey, warnings, stepError };
}

const ISSUE_KEY = /^[A-Z][A-Z0-9_]+-\d+$/;

function normalizeIssueKey(value: string): string {
  const issueKey = value.trim().toUpperCase();
  if (!ISSUE_KEY.test(issueKey)) {
    throw new Error('Ключ теста Xray указан неверно');
  }
  return issueKey;
}

async function graphqlCloud(
  connection: XrayConnectionInput,
  query: string,
  variables: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const host = await cloudHost(connection);
  const token = await authenticateCloud(host, connection.clientId.trim(), connection.clientSecret.trim());
  const response = await requestText(`${host}/api/v2/graphql`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ query, variables }),
  });
  const record = asRecord(response.body);
  const errors = record && Array.isArray(record.errors) ? record.errors : [];
  if (response.status < 200 || response.status >= 300 || errors.length > 0) {
    throw new Error(jiraErrorMessage(response.body, response.status));
  }
  return asRecord(record?.data) ?? {};
}

async function cloudIssueId(connection: XrayConnectionInput, issueKey: string, knownId: string): Promise<string> {
  if (knownId.trim()) {
    return knownId.trim();
  }
  const data = await graphqlCloud(
    connection,
    `query FindTest($jql: String!) {
      getTests(jql: $jql, limit: 1) {
        results { issueId }
      }
    }`,
    { jql: `key = ${issueKey}` },
  );
  const results = asRecord(data.getTests)?.results;
  const first = Array.isArray(results) ? asRecord(results[0]) : null;
  const issueId = typeof first?.issueId === 'string' ? first.issueId : '';
  if (!issueId) {
    throw new Error(`В Xray не найден тест ${issueKey}`);
  }
  return issueId;
}

async function replaceCloudSteps(
  connection: XrayConnectionInput,
  issueId: string,
  steps: XrayUpdateTestRequest['steps'],
): Promise<void> {
  await graphqlCloud(
    connection,
    `mutation ClearSteps($issueId: String!) {
      removeAllTestSteps(issueId: $issueId)
    }`,
    { issueId },
  );
  for (const step of steps) {
    await graphqlCloud(
      connection,
      `mutation AddStep($issueId: String!, $step: CreateStepInput!) {
        addTestStep(issueId: $issueId, step: $step) { id }
      }`,
      { issueId, step: { action: step.action, data: step.data, result: step.result } },
    );
  }
}

async function updateCloudTest(
  connection: XrayConnectionInput,
  test: XrayUpdateTestRequest,
): Promise<XrayCreatedTest> {
  const issueKey = normalizeIssueKey(test.issueKey);
  const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
  const headers = authHeaders({ ...connection, deployment: 'cloud' }, baseUrl);
  const fields: Record<string, unknown> = {
    summary: test.summary,
    description: plainTextToAdf(test.description),
  };
  if (test.priorityName.trim()) {
    fields.priority = { name: test.priorityName.trim() };
  }
  const updated = await requestText(`${baseUrl}/rest/api/3/issue/${encodeURIComponent(issueKey)}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (updated.status < 200 || updated.status >= 300) {
    throw new Error(jiraErrorMessage(updated.body, updated.status));
  }
  const issueId = await cloudIssueId(connection, issueKey, test.issueId);
  let stepError: string | undefined;
  try {
    await replaceCloudSteps(connection, issueId, test.steps);
    if (test.folderPath.trim()) {
      await graphqlCloud(
        connection,
        `mutation MoveTest($issueId: String!, $folderPath: String!) {
          updateTestFolder(issueId: $issueId, folderPath: $folderPath)
        }`,
        { issueId, folderPath: test.folderPath },
      );
    }
  } catch (error) {
    stepError = error instanceof Error ? error.message : 'Поля обновлены, но шаги не записаны';
  }
  return { issueId, issueKey, warnings: [], stepError };
}

function readServerStepIds(body: unknown): string[] {
  const list = Array.isArray(body)
    ? body
    : Array.isArray(asRecord(body)?.steps)
      ? (asRecord(body)?.steps as unknown[])
      : [];
  return list.flatMap((item) => {
    const record = asRecord(item);
    if (!record || record.id == null) {
      return [];
    }
    return [String(record.id)];
  });
}

async function replaceServerSteps(
  baseUrl: string,
  headers: Record<string, string>,
  issueKey: string,
  steps: XrayUpdateTestRequest['steps'],
): Promise<void> {
  const current = await requestText(`${baseUrl}/rest/raven/1.0/api/test/${encodeURIComponent(issueKey)}/step`, {
    headers,
  });
  if (current.status < 200 || current.status >= 300) {
    throw new Error(jiraErrorMessage(current.body, current.status));
  }
  for (const stepId of readServerStepIds(current.body)) {
    const removed = await requestText(
      `${baseUrl}/rest/raven/1.0/api/test/${encodeURIComponent(issueKey)}/step/${encodeURIComponent(stepId)}`,
      { method: 'DELETE', headers },
    );
    if (removed.status < 200 || removed.status >= 300) {
      throw new Error(jiraErrorMessage(removed.body, removed.status));
    }
  }
  for (const [index, step] of steps.entries()) {
    const added = await requestText(`${baseUrl}/rest/raven/1.0/api/test/${encodeURIComponent(issueKey)}/step`, {
      method: 'PUT',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: step.action, data: step.data, result: step.result }),
    });
    if (added.status < 200 || added.status >= 300) {
      throw new Error(`Шаг ${index + 1} не записан: ${jiraErrorMessage(added.body, added.status)}`);
    }
  }
}

async function updateServerTest(
  connection: XrayConnectionInput,
  test: XrayUpdateTestRequest,
): Promise<XrayCreatedTest> {
  const issueKey = normalizeIssueKey(test.issueKey);
  const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
  const headers = authHeaders({ ...connection, deployment: 'server' }, baseUrl);
  const fields: Record<string, unknown> = {
    summary: test.summary,
    description: test.description,
  };
  if (test.priorityName.trim()) {
    fields.priority = { name: test.priorityName.trim() };
  }
  const updated = await requestText(`${baseUrl}/rest/api/2/issue/${encodeURIComponent(issueKey)}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  if (updated.status < 200 || updated.status >= 300) {
    throw new Error(jiraErrorMessage(updated.body, updated.status));
  }
  let stepError: string | undefined;
  try {
    await replaceServerSteps(baseUrl, headers, issueKey, test.steps);
    const projectKey = issueKey.split('-')[0] ?? '';
    if (test.folderPath.trim() && projectKey) {
      const folderId = await ensureFolder(baseUrl, headers, projectKey, test.folderPath);
      const linked = await requestText(
        `${baseUrl}/rest/raven/1.0/api/testrepository/${encodeURIComponent(projectKey)}/folders/${folderId}/tests`,
        {
          method: 'PUT',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ add: [issueKey] }),
        },
      );
      if (linked.status < 200 || linked.status >= 300) {
        stepError = `Тест обновлён, но не попал в папку: ${jiraErrorMessage(linked.body, linked.status)}`;
      }
    }
  } catch (error) {
    stepError = error instanceof Error ? error.message : 'Поля обновлены, но шаги не записаны';
  }
  return { issueId: test.issueId, issueKey, warnings: [], stepError };
}

export async function updateXrayManualTest(
  connection: XrayConnectionInput,
  test: XrayUpdateTestRequest,
): Promise<XrayCreatedTest> {
  if (connection.deployment === 'server') {
    return updateServerTest(connection, test);
  }
  const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
  if (baseUrl.includes('.atlassian.net') || connection.deployment === 'cloud') {
    return updateCloudTest(connection, test);
  }
  return updateServerTest(connection, test);
}

export async function createXrayManualTest(
  connection: XrayConnectionInput,
  test: XrayCreateTestRequest,
): Promise<XrayCreatedTest> {
  const projectKey = test.projectKey.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]+$/.test(projectKey)) {
    throw new Error('Ключ проекта Jira указан неверно');
  }
  const payload = { ...test, projectKey };
  if (connection.deployment === 'server') {
    return createServerTest(connection, payload);
  }
  const baseUrl = normalizeJiraBaseUrl(connection.baseUrl);
  if (baseUrl.includes('.atlassian.net') || connection.deployment === 'cloud') {
    return createCloudTest(connection, payload);
  }
  return createServerTest(connection, payload);
}
