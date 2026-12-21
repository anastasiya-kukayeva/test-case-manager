import { AppError } from '@/application/errors/AppError';
import type {
  XrayConnection,
  XrayCreateTestRequest,
  XrayCreatedTest,
  XrayProbeResult,
  XrayUpdateTestRequest,
} from '@/domain/types/xray';

function requireXrayApi() {
  const api = window.electronAPI?.xray;
  if (!api?.call) {
    throw new AppError(
      'IPC_UNAVAILABLE',
      'Запросы к Xray доступны только в Electron. Запустите приложение через npm run dev.',
    );
  }
  return api;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseProbe(value: unknown): XrayProbeResult {
  const record = asRecord(value);
  if (!record || typeof record.message !== 'string') {
    throw new AppError('UNKNOWN', 'Пустой ответ проверки Xray');
  }
  const deployment = record.deployment === 'cloud' || record.deployment === 'server' ? record.deployment : null;
  const priorities = Array.isArray(record.priorities)
    ? record.priorities.flatMap((item) => {
        const entry = asRecord(item);
        if (!entry || typeof entry.name !== 'string') {
          return [];
        }
        return [{ id: String(entry.id ?? entry.name), name: entry.name }];
      })
    : [];
  return {
    ok: record.ok === true,
    deployment,
    deploymentLabel: typeof record.deploymentLabel === 'string' ? record.deploymentLabel : '',
    message: record.message,
    priorities,
  };
}

function parseCreated(value: unknown): XrayCreatedTest {
  const record = asRecord(value);
  if (!record || typeof record.issueKey !== 'string' || !record.issueKey) {
    throw new AppError('UNKNOWN', 'Xray не вернул ключ созданного теста');
  }
  return {
    issueId: typeof record.issueId === 'string' ? record.issueId : '',
    issueKey: record.issueKey,
    warnings: Array.isArray(record.warnings) ? record.warnings.map((item) => String(item)) : [],
    stepError: typeof record.stepError === 'string' && record.stepError ? record.stepError : undefined,
  };
}

export const xrayGateway = {
  async probe(connection: XrayConnection): Promise<XrayProbeResult> {
    try {
      const result = await requireXrayApi().call({ action: 'probe', connection });
      return parseProbe(result);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw AppError.fromUnknown(error, 'Не удалось проверить соединение с Xray');
    }
  },

  async createManualTest(test: XrayCreateTestRequest): Promise<XrayCreatedTest> {
    try {
      const result = await requireXrayApi().call({ action: 'createManualTest', test });
      return parseCreated(result);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw AppError.fromUnknown(error, 'Не удалось создать тест в Xray');
    }
  },

  async updateManualTest(test: XrayUpdateTestRequest): Promise<XrayCreatedTest> {
    try {
      const result = await requireXrayApi().call({ action: 'updateManualTest', test });
      return parseCreated(result);
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw AppError.fromUnknown(error, 'Не удалось обновить тест в Xray');
    }
  },
};
