import {
  ActionIcon,
  Alert,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Text,
  Title,
  Tooltip,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconFileImport,
  IconFileWord,
  IconRefresh,
} from '@tabler/icons-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  isRegressionMode,
  loadRegressionCasesByModule,
  REGRESSION_MODE_LABELS,
  UNASSIGNED_MODULE,
  type RegressionCaseItem,
  type RegressionCasesByModule,
  type RegressionMode,
  type RegressionTaskGroup,
} from '@/application/regression/loadRegressionGroups';
import { regressionCaseLabel } from '@/application/regression/regressionCaseLabel';
import { regressionCaseMatches } from '@/application/regression/regressionSearch';
import { exportActions } from '@/application/export/exportActions';
import {
  joinRegressionConclusions,
  saveRegressionConclusions,
} from '@/application/regression/regressionConclusions';
import {
  regressionReportImportActions,
  type RegressionImportTaskRef,
} from '@/application/import/regressionReportImportActions';
import { projectActions } from '@/application/project/projectActions';
import { testCaseActions } from '@/application/testCases/testCaseActions';
import { DuplicateTestCaseModal } from '@/components/testCases/DuplicateTestCaseModal';
import { RegressionConclusionsField } from '@/components/testCases/RegressionConclusionsField';
import { RegressionSearchField } from '@/components/testCases/RegressionSearchField';
import {
  TestCasesListTable,
  type TestCasesListRow,
} from '@/components/testCases/TestCasesListTable';
import { FadeIn } from '@/components/ui/FadeIn';
import type { TestResultOutcome } from '@/domain/types';
import { getTaskShortLabel } from '@/domain/utils/taskDisplay';
import { regressionBrowsePath, testCaseEditorPath } from '@/routes/paths';
import { useAppStore } from '@/stores/useAppStore';
import { useDirectoryStore } from '@/stores/useDirectoryStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUiStore } from '@/stores/useUiStore';

const EMPTY_GROUPS: RegressionCasesByModule = { modules: [], unassigned: [] };

function decodeScopeId(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function casesOf(tasks: RegressionTaskGroup[]): RegressionCaseItem[] {
  return tasks.flatMap((task) => task.cases);
}

function mapRegressionCases(
  groups: RegressionCasesByModule,
  mapCase: (entry: RegressionCaseItem) => RegressionCaseItem | null,
): RegressionCasesByModule {
  const applyTasks = (tasks: RegressionTaskGroup[]) =>
    tasks.map((task) => ({
      ...task,
      cases: task.cases.flatMap((entry) => {
        const next = mapCase(entry);
        return next ? [next] : [];
      }),
    }));
  return {
    modules: groups.modules.map((moduleGroup) => ({
      ...moduleGroup,
      tasks: applyTasks(moduleGroup.tasks),
    })),
    unassigned: applyTasks(groups.unassigned),
  };
}

function toDisplayRows(
  cases: RegressionCaseItem[],
  showSource: boolean,
  query: string,
): TestCasesListRow[] {
  return cases
    .filter((item) => regressionCaseMatches(item, query))
    .map((item, index) => ({
      id: item.id,
      number: String(index + 1),
      title: item.title,
      goal: item.goal
        ? { ...item.goal, plainText: regressionCaseLabel(item.goal, item.title) }
        : item.goal,
      includeInReport: item.includeInReport !== false,
      includeInRollbackReport: item.includeInRollbackReport !== false,
      includeInRegression: item.includeInRegression,
      includeInTaskRegression: item.includeInTaskRegression,
      testOutcome: item.testOutcome,
      sourceLabel: showSource
        ? item.taskShortLabel !== item.taskName
          ? `${item.taskShortLabel} — ${item.taskName}`
          : item.taskShortLabel
        : undefined,
    }));
}

export function RegressionScopeCasesPage() {
  const {
    mode: modeParam,
    scope,
    scopeId: scopeIdParam,
  } = useParams<{
    mode: string;
    scope: string;
    scopeId: string;
  }>();
  const navigate = useNavigate();
  const location = useLocation();
  const mode: RegressionMode | null = isRegressionMode(modeParam) ? modeParam : null;
  const scopeId = scopeIdParam ? decodeScopeId(scopeIdParam) : '';
  const isModule = scope === 'module';
  const isTask = scope === 'task';
  const recentProjects = useAppStore((state) => state.recentProjects);
  const modules = useDirectoryStore((state) => state.modules);
  const isDirectoryLoaded = useDirectoryStore((state) => state.isLoaded);
  const loadDirectory = useDirectoryStore((state) => state.load);
  const current = useProjectStore((state) => state.current);
  const searchQuery = useUiStore((state) => state.regressionSearch);

  const [groups, setGroups] = useState<RegressionCasesByModule>(EMPTY_GROUPS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [duplicateSource, setDuplicateSource] = useState<RegressionCaseItem | null>(null);
  const [exporting, setExporting] = useState<'regression' | 'rollback' | null>(null);
  const [importing, setImporting] = useState(false);
  const [leavingIds, setLeavingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [conclusionsState, setConclusionsState] = useState<{
    key: string;
    draft: string | null;
  }>({ key: '', draft: null });
  const hasLoadedRef = useRef(false);
  const hiddenIdsRef = useRef(new Set<string>());
  const leaveTimersRef = useRef(new Map<string, number>());

  const reload = useCallback(async () => {
    if (!mode) {
      setGroups(EMPTY_GROUPS);
      setLoading(false);
      return;
    }
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      if (!useDirectoryStore.getState().isLoaded) {
        await loadDirectory();
      }
      const loaded = await loadRegressionCasesByModule(mode);
      const hidden = hiddenIdsRef.current;
      setGroups(
        hidden.size === 0
          ? loaded
          : mapRegressionCases(loaded, (entry) => (hidden.has(entry.id) ? null : entry)),
      );
      hasLoadedRef.current = true;
    } catch (loadError) {
      setGroups(EMPTY_GROUPS);
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить регресс');
    } finally {
      setLoading(false);
    }
  }, [loadDirectory, mode]);

  useEffect(() => {
    void reload();
  }, [
    reload,
    recentProjects,
    modules,
    isDirectoryLoaded,
    current?.document.meta.id,
    current?.document.meta.module,
    current?.document.testCases,
  ]);

  const selection = useMemo(() => {
    if (isModule) {
      const moduleGroup = groups.modules.find(
        (item) => item.moduleName.toLocaleLowerCase('ru') === scopeId.toLocaleLowerCase('ru'),
      );
      return {
        title: moduleGroup?.moduleName || scopeId || 'Модуль',
        subtitle: 'Все кейсы модуля',
        moduleName: moduleGroup?.moduleName || scopeId,
        cases: moduleGroup ? casesOf(moduleGroup.tasks) : [],
        found: Boolean(moduleGroup),
        showSource: true,
      };
    }
    if (isTask) {
      const task = [...groups.modules.flatMap((item) => item.tasks), ...groups.unassigned].find(
        (item) => item.taskId === scopeId,
      );
      const taskModule = groups.modules.find((item) =>
        item.tasks.some((entry) => entry.taskId === scopeId),
      );
      return {
        title: task?.taskShortLabel || 'Задача',
        subtitle: task && task.taskShortLabel !== task.taskName ? task.taskName : 'Кейсы задачи',
        moduleName: taskModule?.moduleName ?? '',
        cases: task?.cases ?? [],
        found: Boolean(task),
        showSource: false,
      };
    }
    return {
      title: 'Список',
      subtitle: '',
      moduleName: '',
      cases: [] as RegressionCaseItem[],
      found: false,
      showSource: false,
    };
  }, [groups, isModule, isTask, scopeId]);

  const taskGroup = useMemo(() => {
    if (!isTask) {
      return null;
    }
    return (
      [...groups.modules.flatMap((item) => item.tasks), ...groups.unassigned].find(
        (item) => item.taskId === scopeId,
      ) ?? null
    );
  }, [groups, isTask, scopeId]);

  const conclusionsKey = isTask ? scopeId : '';
  if (conclusionsState.key !== conclusionsKey) {
    setConclusionsState({ key: conclusionsKey, draft: null });
  }
  const loadedConclusions = taskGroup?.conclusions ?? '';
  const conclusionsValue =
    conclusionsState.key === conclusionsKey
      ? (conclusionsState.draft ?? loadedConclusions)
      : loadedConclusions;

  const rememberConclusions = (taskId: string, value: string) => {
    setGroups((current) => ({
      modules: current.modules.map((moduleGroup) => ({
        ...moduleGroup,
        tasks: moduleGroup.tasks.map((task) =>
          task.taskId === taskId ? { ...task, conclusions: value } : task,
        ),
      })),
      unassigned: current.unassigned.map((task) =>
        task.taskId === taskId ? { ...task, conclusions: value } : task,
      ),
    }));
    setConclusionsState({ key: conclusionsKey, draft: null });
  };

  const persistConclusions = async (value: string) => {
    const next = value.trim();
    if (!taskGroup || next === (taskGroup.conclusions ?? '').trim()) {
      setConclusionsState({ key: conclusionsKey, draft: null });
      return;
    }
    const saved = await saveRegressionConclusions({
      taskId: taskGroup.taskId,
      taskFilePath: taskGroup.taskFilePath,
      conclusions: next,
    });
    if (saved) {
      rememberConclusions(taskGroup.taskId, next);
    }
  };

  const rows = useMemo(
    () => toDisplayRows(selection.cases, selection.showSource, searchQuery),
    [selection.cases, selection.showSource, searchQuery],
  );

  const caseById = useMemo(() => {
    const map = new Map<string, RegressionCaseItem>();
    for (const item of selection.cases) {
      map.set(item.id, item);
    }
    return map;
  }, [selection.cases]);

  const taskRefFromGroup = (task: RegressionTaskGroup): RegressionImportTaskRef => {
    const first = task.cases[0];
    return {
      taskId: task.taskId,
      taskShortLabel: task.taskShortLabel,
      taskFilePath: task.taskFilePath,
      application: first?.application ?? '',
      module: first && first.module !== UNASSIGNED_MODULE ? first.module : '',
    };
  };

  const importTargets = (): RegressionImportTaskRef[] => {
    if (isTask) {
      const task = [...groups.modules.flatMap((item) => item.tasks), ...groups.unassigned].find(
        (item) => item.taskId === scopeId,
      );
      if (task) {
        return [taskRefFromGroup(task)];
      }
      if (current?.document.meta.id === scopeId) {
        return [
          {
            taskId: current.document.meta.id,
            taskShortLabel: getTaskShortLabel(current.document.meta),
            taskFilePath: current.filePath,
            application: current.document.meta.application?.trim() ?? '',
            module: current.document.meta.module?.trim() ?? '',
          },
        ];
      }
      const recent = recentProjects.find((item) => item.id === scopeId);
      if (recent?.filePath) {
        return [
          {
            taskId: recent.id,
            taskShortLabel: getTaskShortLabel(recent),
            taskFilePath: recent.filePath,
            application: '',
            module: '',
          },
        ];
      }
      return [];
    }
    if (isModule) {
      const moduleGroup = groups.modules.find(
        (item) => item.moduleName.toLocaleLowerCase('ru') === scopeId.toLocaleLowerCase('ru'),
      );
      return moduleGroup ? moduleGroup.tasks.map(taskRefFromGroup) : [];
    }
    return [];
  };

  const importReport = async () => {
    if (!mode) {
      return;
    }
    setImporting(true);
    try {
      const imported = await regressionReportImportActions.importReport({
        mode,
        singleTask: isTask,
        tasks: importTargets(),
      });
      if (imported) {
        setConclusionsState({ key: conclusionsKey, draft: null });
        await reload();
      }
    } finally {
      setImporting(false);
    }
  };

  const exportReport = async (kind: 'regression' | 'rollback') => {
    if (!useDirectoryStore.getState().isLoaded) {
      await loadDirectory();
    }
    const directory = useDirectoryStore.getState();
    const author = directory.people.find((person) => person.role === 'author' && person.isDefault);
    const environment = directory.environments.find((item) => item.isDefault);
    setExporting(kind);
    try {
      const marked = (item: { includeInReport: boolean; includeInRollbackReport: boolean }) =>
        kind === 'rollback'
          ? item.includeInRollbackReport !== false
          : item.includeInReport !== false;
      const included = selection.cases.filter(marked);
      const namedCases = included.length > 0 ? included : selection.cases;
      const conclusions = isTask
        ? conclusionsValue.trim()
        : joinRegressionConclusions(
            [...groups.modules.flatMap((item) => item.tasks), ...groups.unassigned]
              .filter((task) => namedCases.some((item) => item.taskId === task.taskId))
              .map((task) => task.conclusions),
          );
      if (isTask) {
        await persistConclusions(conclusions);
      }
      const taskShortNames: string[] = [];
      const seenTaskNames = new Set<string>();
      for (const item of namedCases) {
        const name = item.taskShortLabel.trim();
        const key = name.toLocaleLowerCase('ru');
        if (!name || seenTaskNames.has(key)) {
          continue;
        }
        seenTaskNames.add(key);
        taskShortNames.push(name);
      }
      await exportActions.exportRegressionReport({
        kind,
        moduleName: selection.moduleName,
        taskShortName: taskShortNames.join(', ') || selection.title,
        authorName: author?.name ?? '',
        environmentName: environment?.name ?? '',
        cases: included.map((item) => ({
          applicationName: item.application,
          moduleName: item.module === UNASSIGNED_MODULE ? '' : item.module,
          text: regressionCaseLabel(item.goal, item.title),
          html: item.goal?.html,
        })),
        conclusions,
      });
    } finally {
      setExporting(null);
    }
  };

  const back = () => {
    if (mode) {
      void navigate(regressionBrowsePath(mode));
    }
  };

  const editorState = (caseMode: RegressionMode) => ({
    from: 'regression' as const,
    mode: caseMode,
    returnTo: location.pathname,
  });

  const ensureTaskOpen = async (item: RegressionCaseItem): Promise<boolean> => {
    const open = useProjectStore.getState().current;
    const sameTask =
      Boolean(open) &&
      ((item.taskFilePath && open?.filePath === item.taskFilePath) ||
        open?.document.meta.id === item.taskId);

    if (sameTask) {
      return true;
    }

    if (!item.taskFilePath || item.taskFilePath.startsWith('__unsaved__')) {
      setError('Файл задачи не сохранён — откройте задачу вручную.');
      return false;
    }

    return projectActions.openRecent(item.taskFilePath, {
      preserveRecentOrder: true,
    });
  };

  const openCase = async (row: TestCasesListRow) => {
    if (!mode) {
      return;
    }
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    setOpeningId(row.id);
    try {
      const ok = await ensureTaskOpen(item);
      if (!ok) {
        return;
      }
      void navigate(testCaseEditorPath(row.id), { state: editorState(mode) });
    } finally {
      setOpeningId(null);
    }
  };

  const deleteCase = async (row: TestCasesListRow) => {
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    setDeletingId(row.id);
    try {
      const ok = await ensureTaskOpen(item);
      if (!ok) {
        return;
      }
      const removed = await testCaseActions.remove([row.id]);
      if (removed && item.taskFilePath) {
        await projectActions.save();
      }
    } finally {
      setDeletingId(null);
    }
  };

  const openDuplicate = (row: TestCasesListRow) => {
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    setDuplicateSource(item);
  };

  const changeOutcome = async (row: TestCasesListRow, outcome: TestResultOutcome) => {
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    const ok = await ensureTaskOpen(item);
    if (!ok) {
      return;
    }
    const updated = testCaseActions.setOutcome(row.id, outcome);
    if (updated && item.taskFilePath) {
      await projectActions.save();
    }
  };

  const changeRegression = async (
    row: TestCasesListRow,
    patch: { includeInRegression?: boolean; includeInTaskRegression?: boolean },
  ) => {
    const item = caseById.get(row.id);
    if (!item || !mode) {
      return;
    }
    const nextRegression = patch.includeInRegression ?? item.includeInRegression;
    const nextTaskRegression = patch.includeInTaskRegression ?? item.includeInTaskRegression;
    const stays = mode === 'task' ? nextTaskRegression : nextRegression;

    setGroups((current) =>
      mapRegressionCases(current, (entry) =>
        entry.id === row.id
          ? {
              ...entry,
              includeInRegression: nextRegression,
              includeInTaskRegression: nextTaskRegression,
            }
          : entry,
      ),
    );

    const cancelLeave = (id: string) => {
      const timer = leaveTimersRef.current.get(id);
      if (timer !== undefined) {
        window.clearTimeout(timer);
        leaveTimersRef.current.delete(id);
      }
      hiddenIdsRef.current.delete(id);
      setLeavingIds((current) => {
        if (!current.has(id)) {
          return current;
        }
        const next = new Set(current);
        next.delete(id);
        return next;
      });
    };

    if (!stays) {
      hiddenIdsRef.current.add(row.id);
      setLeavingIds((current) => new Set(current).add(row.id));
      const timer = window.setTimeout(() => {
        leaveTimersRef.current.delete(row.id);
        setGroups((current) =>
          mapRegressionCases(current, (entry) => (entry.id === row.id ? null : entry)),
        );
        setLeavingIds((current) => {
          if (!current.has(row.id)) {
            return current;
          }
          const next = new Set(current);
          next.delete(row.id);
          return next;
        });
      }, 200);
      leaveTimersRef.current.set(row.id, timer);
    }

    const ok = await ensureTaskOpen(item);
    if (!ok) {
      cancelLeave(row.id);
      await reload();
      return;
    }
    const updated = testCaseActions.setRegressionFlags(row.id, patch);
    if (!updated) {
      cancelLeave(row.id);
      await reload();
      return;
    }
    if (item.taskFilePath) {
      await projectActions.save();
    }
  };

  const changeIncludeInReport = async (row: TestCasesListRow, includeInReport: boolean) => {
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    const ok = await ensureTaskOpen(item);
    if (!ok) {
      return;
    }
    const updated = testCaseActions.setIncludeInReport(row.id, includeInReport);
    if (updated && item.taskFilePath) {
      await projectActions.save();
    }
  };

  const changeIncludeInRollbackReport = async (
    row: TestCasesListRow,
    includeInRollbackReport: boolean,
  ) => {
    const item = caseById.get(row.id);
    if (!item) {
      return;
    }
    const ok = await ensureTaskOpen(item);
    if (!ok) {
      return;
    }
    const updated = testCaseActions.setIncludeInRollbackReport(row.id, includeInRollbackReport);
    if (updated && item.taskFilePath) {
      await projectActions.save();
    }
  };

  if (!mode || (!isModule && !isTask)) {
    return (
      <Stack gap="md">
        <Alert color="yellow" title="Неизвестный список">
          Вернитесь к выбору регресса.
        </Alert>
        <Button w="fit-content" onClick={() => void navigate('/regression')}>
          К регрессу
        </Button>
      </Stack>
    );
  }

  const title = REGRESSION_MODE_LABELS[mode];
  const checkboxLabel = mode === 'task' ? 'Добавить в регресс задачи?' : 'Добавить в регресс?';
  const duplicateLabel = regressionCaseLabel(duplicateSource?.goal, duplicateSource?.title);

  return (
    <Stack gap="lg">
      <Button
        variant="subtle"
        w="fit-content"
        leftSection={<IconArrowLeft size={16} />}
        onClick={back}
      >
        К списку регресса
      </Button>

      <FadeIn>
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={2}>{selection.title}</Title>
            <Text c="dimmed" mt="xs">
              {title}
              {selection.subtitle ? ` · ${selection.subtitle}` : ''}
              {' · '}
              кейсы с отметкой «{checkboxLabel}»
            </Text>
          </div>
          <Group gap="xs">
            <Button
              size="sm"
              variant="light"
              loading={importing}
              leftSection={<IconFileImport size={14} />}
              onClick={() => void importReport()}
            >
              Импорт отчета из Word
            </Button>
            <Button
              size="sm"
              variant="light"
              loading={exporting === 'regression'}
              disabled={exporting !== null && exporting !== 'regression'}
              leftSection={<IconFileWord size={14} />}
              onClick={() => void exportReport('regression')}
            >
              Экспорт отчета по регрессии в Word
            </Button>
            <Button
              size="sm"
              variant="light"
              loading={exporting === 'rollback'}
              disabled={exporting !== null && exporting !== 'rollback'}
              leftSection={<IconFileWord size={14} />}
              onClick={() => void exportReport('rollback')}
            >
              Экспорт отчета отката в Word
            </Button>
            <Tooltip label="Обновить">
              <ActionIcon variant="default" onClick={() => void reload()} loading={loading}>
                <IconRefresh size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </FadeIn>

      {error ? (
        <Alert color="red" icon={<IconAlertCircle size={16} />} title="Ошибка">
          {error}
        </Alert>
      ) : null}

      {loading ? (
        <Group justify="center" py="xl">
          <Loader size="sm" />
          <Text size="sm" c="dimmed">
            Загрузка…
          </Text>
        </Group>
      ) : null}

      {!loading && !selection.found ? (
        <Alert color="gray" title="Список не найден">
          {isModule ? 'Модуль не найден в этом регрессе.' : 'Задача не найдена в этом регрессе.'}
        </Alert>
      ) : null}

      {!loading && selection.found ? (
        <>
          <Card withBorder padding="md" radius="lg">
            <RegressionSearchField />
          </Card>
          <Card withBorder padding="md" radius="lg">
            <TestCasesListTable
              rows={rows}
              onOpen={(row) => void openCase(row)}
              onDuplicate={(row) => void openDuplicate(row)}
              onDelete={(row) => void deleteCase(row)}
              onOutcomeChange={(row, outcome) => void changeOutcome(row, outcome)}
              onIncludeInReportChange={(row, includeInReport) =>
                void changeIncludeInReport(row, includeInReport)
              }
              onIncludeInRollbackReportChange={(row, includeInRollbackReport) =>
                void changeIncludeInRollbackReport(row, includeInRollbackReport)
              }
              onRegressionChange={(row, patch) => void changeRegression(row, patch)}
              leavingIds={leavingIds}
              openingId={openingId}
              deletingId={deletingId}
              emptyText={searchQuery.trim() ? 'Ничего не найдено' : 'Нет кейсов'}
            />
          </Card>
          {isTask ? (
            <Card withBorder padding="md" radius="lg">
              <RegressionConclusionsField
                value={conclusionsValue}
                onChange={(value) => setConclusionsState({ key: conclusionsKey, draft: value })}
                onBlur={(value) => void persistConclusions(value)}
              />
            </Card>
          ) : null}
        </>
      ) : null}

      <DuplicateTestCaseModal
        opened={Boolean(duplicateSource)}
        sourceNumber={duplicateSource?.number}
        sourceLabel={duplicateLabel}
        onClose={() => setDuplicateSource(null)}
        onConfirm={async (target) => {
          if (!duplicateSource || !mode) {
            return;
          }
          const created = await testCaseActions.copyToTask({
            caseId: duplicateSource.id,
            sourceTaskId: duplicateSource.taskId,
            sourceFilePath: duplicateSource.taskFilePath,
            target,
          });
          if (!created) {
            return;
          }
          setDuplicateSource(null);
          if (target.current) {
            void navigate(testCaseEditorPath(created.id), { state: editorState(mode) });
            return;
          }
          void navigate(testCaseEditorPath(created.id));
        }}
      />
    </Stack>
  );
}
