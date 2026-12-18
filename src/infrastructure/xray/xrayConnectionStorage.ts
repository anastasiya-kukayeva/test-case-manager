import { AppError } from '@/application/errors/AppError';
import {
  EMPTY_XRAY_CONNECTION,
  EMPTY_XRAY_PRIORITY_MAP,
  type XrayAuthMode,
  type XrayConnection,
  type XrayDeploymentKind,
  type XrayPriorityMap,
  type XrayRegion,
} from '@/domain/types/xray';
import type { TestCasePriority } from '@/domain/types/enums';
import { StorageKeys } from '@/infrastructure/storage/storageKeys';

function requireStore() {
  const api = window.electronAPI;
  if (!api?.store) {
    throw new AppError(
      'IPC_UNAVAILABLE',
      'Настройки Xray доступны только в Electron. Запустите приложение через npm run dev.',
    );
  }
  return api.store;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function priorityMap(value: unknown): XrayPriorityMap {
  const record = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const pick = (key: TestCasePriority) => text(record[key]) || EMPTY_XRAY_PRIORITY_MAP[key];
  return {
    low: pick('low'),
    medium: pick('medium'),
    high: pick('high'),
    critical: pick('critical'),
  };
}

export function parseStoredXrayConnection(value: unknown): XrayConnection {
  const record = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const region = text(record.region);
  const authMode = text(record.authMode);
  const deployment = text(record.deployment);
  const parsedRegion: XrayRegion = region === 'us' || region === 'eu' || region === 'au' ? region : 'auto';
  const parsedAuth: XrayAuthMode = authMode === 'password' ? 'password' : 'token';
  const parsedDeployment: XrayDeploymentKind | null =
    deployment === 'cloud' || deployment === 'server' ? deployment : null;
  return {
    ...EMPTY_XRAY_CONNECTION,
    baseUrl: text(record.baseUrl),
    deployment: parsedDeployment,
    email: text(record.email),
    apiToken: text(record.apiToken),
    clientId: text(record.clientId),
    clientSecret: text(record.clientSecret),
    region: parsedRegion,
    authMode: parsedAuth,
    personalToken: text(record.personalToken),
    username: text(record.username),
    password: text(record.password),
    priorityNames: priorityMap(record.priorityNames),
  };
}

export const xrayConnectionStorage = {
  async load(): Promise<XrayConnection> {
    try {
      const raw = await requireStore().get(StorageKeys.XRAY_CONNECTION);
      return parseStoredXrayConnection(raw);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('STORAGE_READ', 'Не удалось прочитать подключение Xray', { cause: error });
    }
  },

  async save(connection: XrayConnection): Promise<void> {
    try {
      await requireStore().set(StorageKeys.XRAY_CONNECTION, connection);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError('STORAGE_WRITE', 'Не удалось сохранить подключение Xray', { cause: error });
    }
  },
};
