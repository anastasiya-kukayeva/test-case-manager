import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Group,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle, IconArrowLeft } from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notifyError } from '@/application/errors/errorHandler';
import { xrayExportActions, type XrayExportRowResult } from '@/application/xray/xrayExportActions';
import { loadPmiExportTasks, type PmiExportTask } from '@/application/xray/loadPmiExportTasks';
import type { TestCase } from '@/domain/types/testCase';
import { EMPTY_XRAY_PRIORITY_MAP, type XrayPriorityMap } from '@/domain/types/xray';
import { buildXrayCaseDraft, type XrayCaseDraft } from '@/domain/xray/xrayTestDraft';
import { xrayConnectionStorage } from '@/infrastructure/xray/xrayConnectionStorage';
import { AppRoutes } from '@/routes/paths';

type PreviewCase = {
  key: string;
  task: PmiExportTask;
  testCase: TestCase;
  draft: XrayCaseDraft;
};

type TreeNode = {
  name: string;
  children: TreeNode[];
  cases: PreviewCase[];
};

function caseKey(taskKey: string, caseId: string): string {
  return `${taskKey}:${caseId}`;
}

function exportableCases(task: PmiExportTask): TestCase[] {
  return task.document.testCases.filter((item) => !item.regressionOnly);
}

function insertCase(root: TreeNode, folderPath: string, preview: PreviewCase) {
  const segments = folderPath.split('/').filter(Boolean);
  let node = root;
  for (const segment of segments) {
    let child = node.children.find((item) => item.name === segment);
    if (!child) {
      child = { name: segment, children: [], cases: [] };
      node.children.push(child);
    }
    node = child;
  }
  node.cases.push(preview);
}

function buildTree(cases: PreviewCase[]): TreeNode {
  const root: TreeNode = { name: '', children: [], cases: [] };
  for (const preview of cases) {
    insertCase(root, preview.draft.folderPath ?? 'Без папки', preview);
  }
  return root;
}

function TreeBranch({
  node,
  depth,
  selectedKey,
  onSelect,
}: {
  node: TreeNode;
  depth: number;
  selectedKey: string | null;
  onSelect: (key: string) => void;
}) {
  return (
    <Stack gap={4}>
      {node.name ? (
        <Text size="sm" fw={600} pl={depth * 12}>
          {node.name}
        </Text>
      ) : null}
      {node.cases.map((preview) => (
        <Button
          key={preview.key}
          variant={selectedKey === preview.key ? 'light' : 'subtle'}
          size="compact-sm"
          justify="flex-start"
          ml={(depth + 1) * 12}
          onClick={() => onSelect(preview.key)}
        >
          {preview.draft.summary}
        </Button>
      ))}
      {node.children.map((child) => (
        <TreeBranch
          key={child.name}
          node={child}
          depth={node.name ? depth + 1 : depth}
          selectedKey={selectedKey}
          onSelect={onSelect}
        />
      ))}
    </Stack>
  );
}

export function XrayExportPage() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState<PmiExportTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTaskKeys, setSelectedTaskKeys] = useState<Set<string>>(() => new Set());
  const [projectKey, setProjectKey] = useState('');
  const [priorityNames, setPriorityNames] = useState<XrayPriorityMap>(EMPTY_XRAY_PRIORITY_MAP);
  const [connectionReady, setConnectionReady] = useState(false);
  const [preview, setPreview] = useState<PreviewCase[] | null>(null);
  const [selectedCaseKey, setSelectedCaseKey] = useState<string | null>(null);
  const [checkedCases, setCheckedCases] = useState<Set<string>>(() => new Set());
  const [creating, setCreating] = useState(false);
  const [results, setResults] = useState<Record<string, XrayExportRowResult>>({});

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [nextTasks, connection] = await Promise.all([
        loadPmiExportTasks(),
        xrayConnectionStorage.load(),
      ]);
      setTasks(nextTasks);
      setPriorityNames(connection.priorityNames);
      setConnectionReady(Boolean(connection.baseUrl.trim() && connection.deployment));
      setSelectedTaskKeys((current) => {
        const known = new Set(nextTasks.map((task) => task.taskKey));
        return new Set([...current].filter((key) => known.has(key)));
      });
    } catch (loadError) {
      setTasks([]);
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить задачи ПМИ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const showPreview = () => {
    const cases = tasks
      .filter((task) => selectedTaskKeys.has(task.taskKey))
      .flatMap((task) =>
        exportableCases(task).map((testCase) => ({
          key: caseKey(task.taskKey, testCase.id),
          task,
          testCase,
          draft: buildXrayCaseDraft(testCase, task),
        })),
      );
    setPreview(cases);
    setSelectedCaseKey(cases[0]?.key ?? null);
    setCheckedCases(
      new Set(
        cases
          .filter((item) => !item.draft.blockedReason && !item.testCase.xrayIssueKey)
          .map((item) => item.key),
      ),
    );
    setResults({});
  };

  const tree = useMemo(() => (preview ? buildTree(preview) : null), [preview]);
  const selected = preview?.find((item) => item.key === selectedCaseKey) ?? null;

  const createSelected = async () => {
    if (!preview) {
      return;
    }
    const rows = preview.filter((item) => checkedCases.has(item.key));
    if (rows.length === 0) {
      return;
    }
    setCreating(true);
    try {
      const created = await xrayExportActions.createCases({
        projectKey,
        priorityNames,
        rows,
      });
      const nextResults: Record<string, XrayExportRowResult> = {};
      for (const result of created) {
        nextResults[caseKey(result.taskKey, result.caseId)] = result;
      }
      setResults(nextResults);
      setPreview((current) =>
        current?.map((item) => {
          const result = nextResults[item.key];
          if (!result?.issueKey) {
            return item;
          }
          return {
            ...item,
            testCase: { ...item.testCase, xrayIssueKey: result.issueKey },
          };
        }) ?? null,
      );
      setCheckedCases((current) => {
        const next = new Set(current);
        for (const result of created) {
          if (result.issueKey) {
            next.delete(caseKey(result.taskKey, result.caseId));
          }
        }
        return next;
      });
    } catch (createError) {
      notifyError(createError);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Stack gap="lg">
      <Button
        variant="subtle"
        w="fit-content"
        leftSection={<IconArrowLeft size={16} />}
        onClick={() => void navigate(AppRoutes.tasks)}
      >
        Назад к задачам
      </Button>
      <div>
        <Title order={2}>Выгрузка ПМИ в Xray</Title>
        <Text c="dimmed" mt="xs">
          Задачи ПМИ складываются в дерево Приложение → Модуль → Название задачи в Xray. В каждой папке создаются ручные тесты.
        </Text>
      </div>
      {connectionReady ? null : (
        <Alert color="yellow" icon={<IconAlertCircle size={16} />} title="Нет подключения">
          Сначала укажите адрес Jira и нажмите «Проверить» в настройках.
          <Button variant="subtle" size="compact-sm" onClick={() => void navigate(AppRoutes.settings)}>
            Открыть настройки
          </Button>
        </Alert>
      )}
      {error ? (
        <Alert color="red" icon={<IconAlertCircle size={16} />}>
          {error}
        </Alert>
      ) : null}
      <TextInput
        label="Ключ проекта Jira"
        placeholder="CALC"
        value={projectKey}
        onChange={(event) => setProjectKey(event.currentTarget.value)}
        w={240}
      />
      <Card withBorder padding="md">
        <Stack gap="sm">
          {loading ? <Text size="sm">Загрузка задач…</Text> : null}
          {!loading && tasks.length === 0 ? <Text size="sm">Нет задач с шаблоном ПМИ.</Text> : null}
          {tasks.map((task) => {
            const ready = Boolean(task.xrayTaskName.trim());
            return (
              <Group key={task.taskKey} justify="space-between" wrap="nowrap">
                <Checkbox
                  checked={selectedTaskKeys.has(task.taskKey)}
                  disabled={!ready}
                  onChange={() => {
                    setSelectedTaskKeys((current) => {
                      const next = new Set(current);
                      if (next.has(task.taskKey)) {
                        next.delete(task.taskKey);
                      } else {
                        next.add(task.taskKey);
                      }
                      return next;
                    });
                  }}
                  label={
                    <Text size="sm">
                      {[task.application || 'Без приложения', task.module || 'Без модуля', task.xrayTaskName || task.taskName]
                        .filter(Boolean)
                        .join(' / ')}
                      {' · '}
                      {exportableCases(task).length} кейсов
                    </Text>
                  }
                />
                {ready ? null : (
                  <Badge color="yellow" variant="light">
                    укажите название задачи в Xray
                  </Badge>
                )}
              </Group>
            );
          })}
        </Stack>
      </Card>
      <Group>
        <Button variant="default" disabled={selectedTaskKeys.size === 0} onClick={showPreview}>
          Показать
        </Button>
        <Button
          loading={creating}
          disabled={!preview || checkedCases.size === 0 || !connectionReady}
          onClick={() => void createSelected()}
        >
          Создать в Xray
        </Button>
      </Group>
      {preview && tree ? (
        <Group align="flex-start" grow>
          <Card withBorder padding="md">
            <Text fw={600} mb="sm">
              Дерево
            </Text>
            {preview.length === 0 ? <Text size="sm">В выбранных задачах нет кейсов.</Text> : null}
            <TreeBranch
              node={tree}
              depth={0}
              selectedKey={selectedCaseKey}
              onSelect={setSelectedCaseKey}
            />
          </Card>
          <Card withBorder padding="md">
            {selected ? (
              <Stack gap="sm">
                <Group justify="space-between">
                  <Text fw={600}>{selected.draft.summary}</Text>
                  <Checkbox
                    checked={checkedCases.has(selected.key)}
                    disabled={Boolean(selected.draft.blockedReason || selected.testCase.xrayIssueKey)}
                    onChange={() => {
                      setCheckedCases((current) => {
                        const next = new Set(current);
                        if (next.has(selected.key)) {
                          next.delete(selected.key);
                        } else {
                          next.add(selected.key);
                        }
                        return next;
                      });
                    }}
                    label="Создать"
                  />
                </Group>
                <Text size="sm" c="dimmed">
                  {selected.draft.folderPath ?? 'Папка не задана'}
                </Text>
                {selected.testCase.xrayIssueKey ? (
                  <Badge color="green" variant="light">
                    уже в Xray {selected.testCase.xrayIssueKey}
                  </Badge>
                ) : null}
                {selected.draft.blockedReason ? (
                  <Badge color="yellow" variant="light">
                    {selected.draft.blockedReason}
                  </Badge>
                ) : null}
                {results[selected.key] ? (
                  <Alert color={results[selected.key]?.ok ? 'green' : 'red'}>
                    {results[selected.key]?.message}
                  </Alert>
                ) : null}
                {selected.draft.warnings.map((warning) => (
                  <Text key={warning} size="sm" c="yellow.8">
                    {warning}
                  </Text>
                ))}
                <Text size="sm" fw={600}>
                  Описание
                </Text>
                <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>
                  {selected.draft.description || '—'}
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
                    {selected.draft.steps.map((step, index) => (
                      <Table.Tr key={`${selected.key}-${index}`}>
                        <Table.Td>{index + 1}</Table.Td>
                        <Table.Td>{step.action || '—'}</Table.Td>
                        <Table.Td>{step.result || '—'}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Stack>
            ) : (
              <Text size="sm">Выберите кейс в дереве.</Text>
            )}
          </Card>
        </Group>
      ) : null}
    </Stack>
  );
}
