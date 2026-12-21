import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Modal,
  Stack,
  Table,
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

const CASE_LABEL_LIMIT = 100;

function caseListLabel(value: string): string {
  const text = value.trim();
  return text.length > CASE_LABEL_LIMIT ? text.slice(0, CASE_LABEL_LIMIT) : text;
}

type XrayExportModalProps = {
  opened: boolean;
  onClose: () => void;
};

export function XrayExportModal({ opened, onClose }: XrayExportModalProps) {
  const navigate = useNavigate();
  const current = useProjectStore((state) => state.current);
  const [projectKey, setProjectKey] = useState('BPMQA');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [connectionReady, setConnectionReady] = useState(false);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, XrayExportRowResult>>({});
  const [previewId, setPreviewId] = useState<string | null>(null);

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
    const exportable = current.document.testCases.filter((item) => !item.regressionOnly);
    setSelectedIds([]);
    setPreviewId(exportable[0]?.id ?? null);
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
  const previewCase = cases.find((item) => item.id === previewId) ?? null;
  const previewDraft = previewCase && task ? buildXrayCaseDraft(previewCase, task) : null;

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
    <Modal
      opened={opened}
      onClose={onClose}
      title="Выгрузка ПМИ в Xray"
      centered
      size={1120}
      styles={{
        content: {
          width: 1120,
          maxWidth: '96vw',
          height: '86vh',
          display: 'flex',
          flexDirection: 'column',
        },
        body: {
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
        },
      }}
    >
      <Stack gap="md" style={{ flex: 1, minHeight: 0 }}>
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
        <div style={{ display: 'flex', gap: 16, flex: 1, minHeight: 0, alignItems: 'stretch' }}>
          <div
            style={{
              width: 380,
              flex: '0 0 380px',
              minWidth: 380,
              overflow: 'auto',
              borderRight: '1px solid var(--mantine-color-default-border)',
              paddingRight: 12,
            }}
          >
            <Stack gap="xs">
              {cases.map((testCase) => {
                const draft = task ? buildXrayCaseDraft(testCase, task) : null;
                const already = Boolean(testCase.xrayIssueKey);
                const disabled = already || Boolean(blockedReason) || Boolean(draft?.blockedReason);
                return (
                  <Group key={testCase.id} justify="space-between" wrap="nowrap" align="flex-start">
                    <Checkbox
                      checked={selectedIds.includes(testCase.id)}
                      disabled={disabled}
                      style={{ flex: 1, minWidth: 0 }}
                      onChange={() => {
                        setPreviewId(testCase.id);
                        setSelectedIds((currentIds) =>
                          currentIds.includes(testCase.id)
                            ? currentIds.filter((id) => id !== testCase.id)
                            : [...currentIds, testCase.id],
                        );
                      }}
                      label={
                        <Stack gap={2}>
                          <Text
                            size="sm"
                            style={{ cursor: 'pointer', overflowWrap: 'anywhere' }}
                            onClick={() => setPreviewId(testCase.id)}
                          >
                            {caseListLabel(draft?.summary || 'Без названия теста в Jira')}
                          </Text>
                          {already ? (
                            <Text size="xs" c="dimmed">
                              уже в Xray {testCase.xrayIssueKey}
                            </Text>
                          ) : null}
                          {!already && draft?.blockedReason ? (
                            <Text size="xs" c="dimmed">
                              {draft.blockedReason}
                            </Text>
                          ) : null}
                        </Stack>
                      }
                    />
                    <Stack gap={4} align="flex-end" style={{ flex: '0 0 auto' }}>
                      <Button
                        size="compact-sm"
                        variant={previewId === testCase.id ? 'light' : 'subtle'}
                        onClick={() => setPreviewId(testCase.id)}
                      >
                        Показать
                      </Button>
                      {already ? (
                        <Button
                          size="compact-sm"
                          variant="light"
                          loading={updatingId === testCase.id}
                          disabled={
                            !connectionReady ||
                            Boolean(blockedReason) ||
                            Boolean(draft?.blockedReason) ||
                            updatingId !== null
                          }
                          onClick={() => void updateOne(testCase.id)}
                        >
                          Обновить
                        </Button>
                      ) : null}
                    </Stack>
                  </Group>
                );
              })}
            </Stack>
          </div>
          <Stack gap="sm" style={{ flex: 1, minWidth: 0, overflow: 'auto' }}>
            {previewCase && previewDraft ? (
              <>
                <Text fw={600}>{previewDraft.summary}</Text>
                <Text size="sm" c="dimmed">
                  {previewDraft.folderPath ?? 'Папка не задана'}
                </Text>
                {previewCase.xrayIssueKey ? (
                  <Badge color="green" variant="light" w="fit-content">
                    уже в Xray {previewCase.xrayIssueKey}
                  </Badge>
                ) : null}
                {previewDraft.blockedReason ? (
                  <Badge color="yellow" variant="light" w="fit-content">
                    {previewDraft.blockedReason}
                  </Badge>
                ) : null}
                {results[previewCase.id] ? (
                  <Alert color={results[previewCase.id]?.ok ? 'green' : 'red'}>
                    {results[previewCase.id]?.message}
                  </Alert>
                ) : null}
                {previewDraft.warnings.map((warning) => (
                  <Text key={warning} size="sm" c="yellow.8">
                    {warning}
                  </Text>
                ))}
                <Text size="sm" fw={600}>
                  Описание
                </Text>
                <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                  {previewDraft.description || '—'}
                </Text>
                <Table>
                  <Table.Thead>
                    <Table.Tr>
                      <Table.Th>№</Table.Th>
                      <Table.Th>Action</Table.Th>
                      <Table.Th>Expected Result</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {previewDraft.steps.map((step, index) => (
                      <Table.Tr key={`${previewCase.id}-${index}`}>
                        <Table.Td>{index + 1}</Table.Td>
                        <Table.Td style={{ whiteSpace: 'pre-wrap' }}>{step.action || '—'}</Table.Td>
                        <Table.Td style={{ whiteSpace: 'pre-wrap' }}>{step.result || '—'}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </>
            ) : (
              <Text size="sm">Выберите кейс, чтобы увидеть предпросмотр.</Text>
            )}
          </Stack>
        </div>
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
