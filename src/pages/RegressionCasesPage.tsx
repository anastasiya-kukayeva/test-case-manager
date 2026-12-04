import {
  Alert,
  Button,
  Card,
  Group,
  Stack,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { IconArrowLeft, IconInfoCircle } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toTestCaseRows } from '@/application/testCases/filterTestCases';
import { regressionCaseLabel } from '@/application/regression/regressionCaseLabel';
import { matchesPartialQuery } from '@/application/regression/regressionSearch';
import {
  isRegressionMode,
  matchesRegressionMode,
  REGRESSION_MODE_LABELS,
  type RegressionMode,
} from '@/application/regression/loadRegressionGroups';
import { saveRegressionConclusions } from '@/application/regression/regressionConclusions';
import { testCaseActions } from '@/application/testCases/testCaseActions';
import { DuplicateTestCaseModal } from '@/components/testCases/DuplicateTestCaseModal';
import { RegressionConclusionsField } from '@/components/testCases/RegressionConclusionsField';
import { RegressionSearchField } from '@/components/testCases/RegressionSearchField';
import {
  TestCasesListTable,
  type TestCasesListRow,
} from '@/components/testCases/TestCasesListTable';
import { getTaskShortLabel } from '@/domain/utils/taskDisplay';
import { AppRoutes, regressionBrowsePath, testCaseEditorPath } from '@/routes/paths';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUiStore } from '@/stores/useUiStore';

function modeFromState(state: unknown): RegressionMode {
  const mode = (state as { mode?: string } | null)?.mode;
  return isRegressionMode(mode) ? mode : 'suite';
}

export function RegressionCasesPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const mode = modeFromState(location.state);
  const current = useProjectStore((state) => state.current);
  const searchQuery = useUiStore((state) => state.regressionSearch);
  const [duplicateSource, setDuplicateSource] = useState<TestCasesListRow | null>(null);
  const loadedConclusions = current?.document.meta.regressionConclusions ?? '';
  const conclusionsKey = current?.document.meta.id ?? '';
  const [conclusionsState, setConclusionsState] = useState<{
    key: string;
    draft: string | null;
  }>({ key: conclusionsKey, draft: null });
  if (conclusionsState.key !== conclusionsKey) {
    setConclusionsState({ key: conclusionsKey, draft: null });
  }
  const conclusionsValue =
    conclusionsState.key === conclusionsKey
      ? (conclusionsState.draft ?? loadedConclusions)
      : loadedConclusions;

  const allRows = useMemo(() => {
    if (!current) {
      return [];
    }
    const cases = current.document.testCases.filter((item) => matchesRegressionMode(item, mode));
    return toTestCaseRows(cases, current.document.meta.name);
  }, [current, mode]);

  const filteredRows = useMemo(() => {
    const meta = current?.document.meta;
    return allRows
      .filter((row) =>
        matchesPartialQuery(searchQuery, [
          row.number,
          row.title,
          row.goal?.plainText,
          row.taskName,
          meta?.shortName,
          meta?.application,
          meta?.module,
        ]),
      )
      .map((row, index) => ({
        ...row,
        number: String(index + 1),
        goal: row.goal
          ? { ...row.goal, plainText: regressionCaseLabel(row.goal, row.title) }
          : row.goal,
      }));
  }, [allRows, current?.document.meta, searchQuery]);

  const openEditor = (id: string) => {
    void navigate(testCaseEditorPath(id), { state: { from: 'regression', mode } });
  };

  if (!current) {
    return (
      <Stack gap="lg">
        <Title order={2}>{REGRESSION_MODE_LABELS[mode]}</Title>
        <Alert icon={<IconInfoCircle size={16} />} title="Задача не открыта" color="yellow">
          Выберите задачу в списке регресса.
        </Alert>
        <Button w="fit-content" onClick={() => void navigate(regressionBrowsePath(mode))}>
          К списку
        </Button>
      </Stack>
    );
  }

  const duplicateSourceNumber = current.document.testCases.find(
    (item) => item.id === duplicateSource?.id,
  )?.number;
  const duplicateLabel = regressionCaseLabel(duplicateSource?.goal, duplicateSource?.title);
  const checkboxLabel = mode === 'task' ? 'Добавить в регресс задачи?' : 'Добавить в регресс?';

  return (
    <Stack gap="lg">
      <Button
        variant="subtle"
        w="fit-content"
        leftSection={<IconArrowLeft size={16} />}
        onClick={() => void navigate(regressionBrowsePath(mode))}
      >
        К списку
      </Button>

      <Group justify="space-between" align="flex-start">
        <Tooltip label="Открыть карточку задачи" position="top-start">
          <UnstyledButton
            className="tcm-task-name-link"
            aria-label="Открыть карточку задачи"
            onClick={() => void navigate(AppRoutes.taskCurrent)}
            style={{ borderRadius: 'var(--mantine-radius-md)' }}
          >
            <Title order={2}>{getTaskShortLabel(current.document.meta)}</Title>
          </UnstyledButton>
        </Tooltip>
      </Group>

      <Text c="dimmed" size="sm">
        {REGRESSION_MODE_LABELS[mode]} · кейсы с отметкой «{checkboxLabel}»
        {filteredRows.length > 0 ? ` · ${filteredRows.length}` : ''}
      </Text>

      <Card withBorder padding="md" radius="lg">
        <RegressionSearchField />
      </Card>

      <Card withBorder padding="md" radius="lg">
        <TestCasesListTable
          rows={filteredRows}
          onOpen={(row) => openEditor(row.id)}
          onDuplicate={(row) => setDuplicateSource(row)}
          onDelete={(row) => {
            void testCaseActions.remove([row.id]);
          }}
          onOutcomeChange={(row, outcome) => {
            testCaseActions.setOutcome(row.id, outcome);
          }}
          onIncludeInReportChange={(row, includeInReport) => {
            testCaseActions.setIncludeInReport(row.id, includeInReport);
          }}
          onIncludeInRollbackReportChange={(row, includeInRollbackReport) => {
            testCaseActions.setIncludeInRollbackReport(row.id, includeInRollbackReport);
          }}
          onRegressionChange={(row, patch) => {
            testCaseActions.setRegressionFlags(row.id, patch);
          }}
          emptyText={searchQuery.trim() ? 'Ничего не найдено' : 'Нет кейсов для этого списка'}
        />
      </Card>

      <Card withBorder padding="md" radius="lg">
        <RegressionConclusionsField
          value={conclusionsValue}
          onChange={(value) => setConclusionsState({ key: conclusionsKey, draft: value })}
          onBlur={(value) => {
            const next = value.trim();
            if (!current || next === (current.document.meta.regressionConclusions ?? '').trim()) {
              setConclusionsState({ key: conclusionsKey, draft: null });
              return;
            }
            void saveRegressionConclusions({
              taskId: current.document.meta.id,
              taskFilePath: current.filePath,
              conclusions: next,
            }).then((saved) => {
              if (saved) {
                setConclusionsState({ key: conclusionsKey, draft: null });
              }
            });
          }}
        />
      </Card>

      <DuplicateTestCaseModal
        opened={Boolean(duplicateSource)}
        sourceNumber={duplicateSourceNumber}
        sourceLabel={duplicateLabel}
        onClose={() => setDuplicateSource(null)}
        onConfirm={async (target) => {
          if (!duplicateSource) {
            return;
          }
          const created = await testCaseActions.copyToTask({
            caseId: duplicateSource.id,
            sourceTaskId: current.document.meta.id,
            sourceFilePath: current.filePath,
            target,
          });
          if (!created) {
            return;
          }
          setDuplicateSource(null);
          if (target.current) {
            openEditor(created.id);
            return;
          }
          void navigate(testCaseEditorPath(created.id));
        }}
      />
    </Stack>
  );
}
