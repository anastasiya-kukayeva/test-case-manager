import { Alert, Anchor, Button, Stack, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconInfoCircle } from '@tabler/icons-react';
import { useCallback, useMemo, useRef, useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { notifyError, notifySuccess } from '@/application/errors/errorHandler';
import { projectActions } from '@/application/project/projectActions';
import { formValuesToTestCasePatch } from '@/application/testCases/testCaseFormMapper';
import { TestCaseEditorForm } from '@/components/editor/TestCaseEditorForm';
import type { TestCaseEditorFormValues } from '@/domain/schemas/testCaseSchema';
import { isRegressionMode, type RegressionMode } from '@/application/regression/loadRegressionGroups';
import { AppRoutes, regressionBrowsePath } from '@/routes/paths';
import { useProjectStore } from '@/stores/useProjectStore';
import { xrayConnectionStorage } from '@/infrastructure/xray/xrayConnectionStorage';
import { resolveTemplateId } from '@/templates/registry';

export function TestCaseEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const navState = location.state as { from?: string; mode?: string; returnTo?: string } | null;
  const fromRegression = navState?.from === 'regression';
  const regressionMode: RegressionMode = isRegressionMode(navState?.mode) ? navState.mode : 'suite';
  const regressionReturn =
    navState?.returnTo?.startsWith(`/regression/browse/${regressionMode}/`)
      ? navState.returnTo
      : regressionBrowsePath(regressionMode);
  const listRoute = fromRegression ? regressionReturn : AppRoutes.testCases;
  const current = useProjectStore((state) => state.current);
  const updateTestCase = useProjectStore((state) => state.updateTestCase);
  const flushRef = useRef<(() => void) | null>(null);
  const leavingRef = useRef(false);
  const [jiraBaseUrl, setJiraBaseUrl] = useState('');

  const testCase = useMemo(
    () => current?.document.testCases.find((item) => item.id === id) ?? null,
    [current, id],
  );

  const persist = useCallback(
    (values: TestCaseEditorFormValues, notify: boolean) => {
      if (!id) {
        return;
      }
      updateTestCase(id, formValuesToTestCasePatch(values));
      if (notify) {
        notifySuccess('Тест-кейс сохранён');
      }
    },
    [id, updateTestCase],
  );

  const leaveToList = useCallback(async () => {
    if (leavingRef.current) {
      return;
    }
    leavingRef.current = true;
    try {
      flushRef.current?.();
      await projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
      void navigate(listRoute);
    } finally {
      leavingRef.current = false;
    }
  }, [navigate, listRoute]);

  useEffect(() => {
    void xrayConnectionStorage.load().then((connection) => {
      setJiraBaseUrl(connection.baseUrl.trim());
    }).catch(() => {
      setJiraBaseUrl('');
    });
  }, []);

  const openXrayIssue = () => {
    if (!testCase?.xrayIssueKey || !jiraBaseUrl) {
      return;
    }
    const url = `${jiraBaseUrl.replace(/\/$/, '')}/browse/${testCase.xrayIssueKey}`;
    const openExternal = window.electronAPI?.shell.openExternal;
    if (!openExternal) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    void openExternal(url).then((message) => {
      if (message) {
        notifyError(new Error(message));
      }
    });
  };

  // Flush + save when leaving via sidebar / route change (not only the Back button).
  useEffect(() => {
    return () => {
      flushRef.current?.();
      void projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
    };
  }, []);

  if (!current) {
    return (
      <Stack gap="md">
        <Alert icon={<IconInfoCircle size={16} />} color="yellow" title="Задача не открыта">
          Откройте задачу, чтобы редактировать тест-кейсы.
        </Alert>
        <Button w="fit-content" onClick={() => void navigate(AppRoutes.tasks)}>
          К задачам
        </Button>
      </Stack>
    );
  }

  if (!testCase) {
    return (
      <Stack gap="md">
        <Title order={3}>Тест-кейс не найден</Title>
        <Text c="dimmed">Возможно, он был удалён.</Text>
        <Button
          w="fit-content"
          leftSection={<IconArrowLeft size={16} />}
          onClick={() => void navigate(listRoute)}
        >
          {fromRegression ? 'К списку регресса' : 'К списку тест-кейсов'}
        </Button>
      </Stack>
    );
  }

  return (
    <Stack gap="md">
      <Button
        variant="subtle"
        w="fit-content"
        leftSection={<IconArrowLeft size={16} />}
        onClick={() => void leaveToList()}
      >
        Назад к списку
      </Button>

      {testCase.xrayIssueKey ? (
        <Anchor component="button" type="button" onClick={openXrayIssue}>
          {testCase.xrayIssueKey}
        </Anchor>
      ) : null}

      <TestCaseEditorForm
        key={testCase.id}
        templateId={resolveTemplateId(current.document.meta.templateId)}
        testCase={testCase}
        taskName={current.document.meta.name}
        onSave={(values) => {
          void (async () => {
            persist(values, true);
            await projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
          })();
        }}
        onAutoSave={(values) => persist(values, false)}
        onRegisterFlush={(flush) => {
          flushRef.current = flush;
        }}
      />
    </Stack>
  );
}
