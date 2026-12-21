import {
  Alert,
  Button,
  Checkbox,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notifyError } from '@/application/errors/errorHandler';
import { pmiExportTaskFromDocument } from '@/application/xray/loadPmiExportTasks';
import { xrayExportActions, type XrayExportRowResult } from '@/application/xray/xrayExportActions';
import { buildXrayCaseDraft } from '@/domain/xray/xrayTestDraft';
import { xrayConnectionStorage } from '@/infrastructure/xray/xrayConnectionStorage';
import { AppRoutes } from '@/routes/paths';
import { useProjectStore } from '@/stores/useProjectStore';

type XrayExportModalProps = {
  opened: boolean;
  onClose: () => void;
};

export function XrayExportModal({ opened, onClose }: XrayExportModalProps) {
  const navigate = useNavigate();
  const current = useProjectStore((state) => state.current);
  const [projectKey, setProjectKey] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [connectionReady, setConnectionReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, XrayExportRowResult>>({});

  const task = current
    ? pmiExportTaskFromDocument(current.document, current.filePath)
    : null;
  const cases = useMemo(
    () => (task?.document.testCases ?? []).filter((item) => !item.regressionOnly),
    [task],
  );

  useEffect(() => {
    if (!opened || !current) {
      return;
    }
    setResults({});
    setSelectedIds(
      current.document.testCases
        .filter((item) => !item.regressionOnly && !item.xrayIssueKey)
        .map((item) => item.id),
    );
    void xrayConnectionStorage
      .load()
      .then((connection) => {
        setConnectionReady(Boolean(connection.baseUrl.trim() && connection.deployment));
      })
      .catch((error) => notifyError(error));
    // Reset the case list only when the dialog opens for this task.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, current?.document.meta.id]);

  const blockedReason = task && !task.xrayTaskName ? 'укажите название задачи в Xray' : null;

  const createSelected = async () => {
    if (!task || !current) {
      return;
    }
    const connection = await xrayConnectionStorage.load();
    const rows = cases
      .filter((testCase) => selectedIds.includes(testCase.id))
      .map((testCase) => ({
        task,
        testCase,
        draft: buildXrayCaseDraft(testCase, task),
      }));
    if (rows.length === 0) {
      return;
    }
    setCreating(true);
    try {
      const created = await xrayExportActions.createCases({
        projectKey,
        priorityNames: connection.priorityNames,
        rows,
      });
      const next: Record<string, XrayExportRowResult> = {};
      for (const result of created) {
        next[result.caseId] = result;
      }
      setResults(next);
      setSelectedIds((ids) => ids.filter((id) => !next[id]?.issueKey));
    } catch (error) {
      notifyError(error);
    } finally {
      setCreating(false);
    }
  };

  const updateOne = async (caseId: string) => {
    if (!task) {
      return;
    }
    const testCase = cases.find((item) => item.id === caseId);
    if (!testCase?.xrayIssueKey) {
      return;
    }
    setUpdatingId(caseId);
    try {
      const connection = await xrayConnectionStorage.load();
      const result = await xrayExportActions.updateCase({
        row: {
          task,
          testCase,
          draft: buildXrayCaseDraft(testCase, task),
        },
        priorityNames: connection.priorityNames,
      });
      setResults((currentResults) => ({ ...currentResults, [caseId]: result }));
    } catch (error) {
      notifyError(error);
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title="Выгрузка ПМИ в Xray" centered size="lg">
      <Stack gap="md">
        {connectionReady ? null : (
          <Alert color="yellow" title="Нет подключения">
            Сначала укажите адрес Jira и нажмите «Проверить» в настройках.
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => {
                onClose();
                void navigate(AppRoutes.settings);
              }}
            >
              Открыть настройки
            </Button>
          </Alert>
        )}
        {blockedReason ? (
          <Alert color="yellow">{blockedReason}</Alert>
        ) : (
          <Text size="sm" c="dimmed">
            Папка: {[task?.application || 'Без приложения', task?.module || 'Без модуля', task?.xrayTaskName]
              .filter(Boolean)
              .join(' / ')}
          </Text>
        )}
        <TextInput
          label="Ключ проекта Jira"
          placeholder="CALC"
          value={projectKey}
          onChange={(event) => setProjectKey(event.currentTarget.value)}
          w={240}
        />
        <Text size="sm" fw={600}>
          Какие кейсы перенести
        </Text>
        {cases.length === 0 ? <Text size="sm">В задаче нет кейсов для выгрузки.</Text> : null}
        <ScrollArea.Autosize mah={320}>
          <Stack gap="xs">
            {cases.map((testCase) => {
              const draft = task ? buildXrayCaseDraft(testCase, task) : null;
              const already = Boolean(testCase.xrayIssueKey);
              const disabled = already || Boolean(blockedReason);
              return (
                <Group key={testCase.id} justify="space-between" wrap="nowrap" align="flex-start">
                  <Checkbox
                    checked={selectedIds.includes(testCase.id)}
                    disabled={disabled}
                    onChange={() => {
                      setSelectedIds((currentIds) =>
                        currentIds.includes(testCase.id)
                          ? currentIds.filter((id) => id !== testCase.id)
                          : [...currentIds, testCase.id],
                      );
                    }}
                    label={
                      <Stack gap={2}>
                        <Text size="sm">{draft?.summary ?? testCase.number}</Text>
                        {already ? (
                          <Text size="xs" c="dimmed">
                            уже в Xray {testCase.xrayIssueKey}
                          </Text>
                        ) : null}
                        {results[testCase.id] ? (
                          <Text size="xs" c={results[testCase.id]?.ok ? 'green' : 'red'}>
                            {results[testCase.id]?.message}
                          </Text>
                        ) : null}
                      </Stack>
                    }
                  />
                  {already ? (
                    <Button
                      size="compact-sm"
                      variant="light"
                      loading={updatingId === testCase.id}
                      disabled={!connectionReady || Boolean(blockedReason) || updatingId !== null}
                      onClick={() => void updateOne(testCase.id)}
                    >
                      Обновить
                    </Button>
                  ) : null}
                </Group>
              );
            })}
          </Stack>
        </ScrollArea.Autosize>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Закрыть
          </Button>
          <Button
            loading={creating}
            disabled={
              !connectionReady ||
              Boolean(blockedReason) ||
              selectedIds.length === 0 ||
              !projectKey.trim()
            }
            onClick={() => void createSelected()}
          >
            Создать в Xray
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
