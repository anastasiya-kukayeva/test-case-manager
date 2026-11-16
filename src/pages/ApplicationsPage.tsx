import {
  Accordion,
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Stack,
  Text,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import { IconAlertCircle, IconApps, IconPlus, IconRefresh } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  loadApplicationTaskGroups,
  UNASSIGNED_APPLICATION_MODULE,
  type ApplicationGroup,
  type ApplicationTaskItem,
} from '@/application/applications/loadApplicationTaskGroups';
import { projectActions } from '@/application/project/projectActions';
import { CreateProjectModal } from '@/components/project/CreateProjectModal';
import { FadeIn } from '@/components/ui/FadeIn';
import { AppRoutes } from '@/routes/paths';
import { useAppStore } from '@/stores/useAppStore';
import { useDirectoryStore } from '@/stores/useDirectoryStore';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUiStore } from '@/stores/useUiStore';

const UNASSIGNED_LABEL = 'Без приложения';

function applicationAccordionValue(group: ApplicationGroup): string {
  return group.applicationId ?? `name:${group.applicationName}`;
}

function taskCount(group: ApplicationGroup): number {
  return group.modules.reduce((sum, moduleGroup) => sum + moduleGroup.tasks.length, 0);
}

export function ApplicationsPage() {
  const navigate = useNavigate();
  const recentProjects = useAppStore((state) => state.recentProjects);
  const applications = useDirectoryStore((state) => state.applications);
  const directoryModules = useDirectoryStore((state) => state.modules);
  const isDirectoryLoaded = useDirectoryStore((state) => state.isLoaded);
  const loadDirectory = useDirectoryStore((state) => state.load);
  const current = useProjectStore((state) => state.current);

  const [groups, setGroups] = useState<ApplicationGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [createOpened, setCreateOpened] = useState(false);
  const [createApplication, setCreateApplication] = useState('');
  const [createModule, setCreateModule] = useState('');
  const expandedApplications = useUiStore((state) => state.applicationListExpandedIds);
  const setExpandedApplications = useUiStore((state) => state.setApplicationListExpandedIds);
  const expandedModules = useUiStore((state) => state.applicationModuleExpanded);
  const setExpandedModules = useUiStore((state) => state.setApplicationModuleExpanded);
  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!useDirectoryStore.getState().isLoaded) {
        await loadDirectory();
      }
      const next = await loadApplicationTaskGroups();
      setGroups(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить приложения');
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, [loadDirectory]);

  useEffect(() => {
    void reload();
  }, [
    reload,
    recentProjects,
    applications,
    directoryModules,
    isDirectoryLoaded,
    current?.document.meta.id,
    current?.document.meta.application,
    current?.document.meta.module,
  ]);

  const openTask = async (
    applicationValue: string,
    moduleName: string,
    task: ApplicationTaskItem,
  ) => {
    useUiStore.getState().rememberApplicationSection(applicationValue, moduleName);
    setOpeningId(task.taskId);
    try {
      const open = useProjectStore.getState().current;
      const sameTask =
        Boolean(open) &&
        ((task.taskFilePath && open?.filePath === task.taskFilePath) ||
          open?.document.meta.id === task.taskId);

      if (!sameTask) {
        if (!task.taskFilePath || task.taskFilePath.startsWith('__unsaved__')) {
          setError('Файл задачи не сохранён — откройте задачу вручную.');
          return;
        }
        const ok = await projectActions.openRecent(task.taskFilePath, {
          preserveRecentOrder: true,
        });
        if (!ok) {
          return;
        }
      }

      useUiStore.getState().setTaskOpenedFrom('applications');
      void navigate(AppRoutes.taskCurrent);
    } finally {
      setOpeningId(null);
    }
  };

  const openCreateForModule = (
    applicationValue: string,
    applicationName: string,
    moduleName: string,
  ) => {
    useUiStore.getState().rememberApplicationSection(applicationValue, moduleName);
    setCreateApplication(applicationName === UNASSIGNED_LABEL ? '' : applicationName);
    setCreateModule(moduleName === UNASSIGNED_APPLICATION_MODULE ? '' : moduleName);
    setCreateOpened(true);
  };

  return (
    <Stack gap="lg">
      <FadeIn>
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={2}>Приложения</Title>
            <Text c="dimmed" mt="xs">
              Задачи по приложениям. Внутри приложения — модули, клик по модулю раскрывает его
              задачи.
            </Text>
          </div>
          <Tooltip label="Обновить">
            <ActionIcon variant="default" onClick={() => void reload()} loading={loading}>
              <IconRefresh size={16} />
            </ActionIcon>
          </Tooltip>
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
            Загрузка приложений…
          </Text>
        </Group>
      ) : null}

      {!loading && groups.length === 0 ? (
        <Alert color="gray" title="Нет приложений" icon={<IconApps size={16} />}>
          Добавьте приложение в разделе «Справочник», затем выберите его в карточке задачи.
        </Alert>
      ) : null}

      {!loading && groups.length > 0 ? (
        <FadeIn>
          <Accordion
            multiple
            variant="separated"
            radius="lg"
            value={expandedApplications}
            onChange={setExpandedApplications}
          >
            {groups.map((group) => {
              const applicationValue = applicationAccordionValue(group);
              return (
                <Accordion.Item key={applicationValue} value={applicationValue}>
                  <Accordion.Control>
                    <Group justify="space-between" pr="md" wrap="nowrap">
                      <Text fw={700} lineClamp={1}>
                        {group.applicationName}
                      </Text>
                      <Badge variant="light">{taskCount(group)}</Badge>
                    </Group>
                  </Accordion.Control>
                  <Accordion.Panel>
                    <Stack gap="sm">
                      {group.modules.length === 0 ? (
                        <Text size="sm" c="dimmed">
                          Нет задач, привязанных к этому приложению
                        </Text>
                      ) : (
                        <Accordion
                          multiple
                          variant="contained"
                          radius="md"
                          value={expandedModules[applicationValue] ?? []}
                          onChange={(moduleNames) =>
                            setExpandedModules(applicationValue, moduleNames)
                          }
                        >
                          {group.modules.map((moduleGroup) => (
                            <Accordion.Item
                              key={moduleGroup.moduleName}
                              value={moduleGroup.moduleName}
                            >
                              <Accordion.Control>
                                <Group justify="space-between" pr="md" wrap="nowrap">
                                  <Text fw={600} lineClamp={1}>
                                    {moduleGroup.moduleName}
                                  </Text>
                                  <Badge variant="light" size="sm">
                                    {moduleGroup.tasks.length}
                                  </Badge>
                                </Group>
                              </Accordion.Control>
                              <Accordion.Panel>
                                <Stack gap="sm">
                                  <Button
                                    size="xs"
                                    variant="light"
                                    leftSection={<IconPlus size={14} />}
                                    w="fit-content"
                                    onClick={() =>
                                      openCreateForModule(
                                        applicationValue,
                                        group.applicationName,
                                        moduleGroup.moduleName,
                                      )
                                    }
                                  >
                                    Создать задачу
                                  </Button>
                                  {moduleGroup.tasks.map((task) => (
                                    <UnstyledButton
                                      key={task.taskId}
                                      onClick={() =>
                                        void openTask(
                                          applicationValue,
                                          moduleGroup.moduleName,
                                          task,
                                        )
                                      }
                                      disabled={openingId === task.taskId}
                                      style={{
                                        display: 'block',
                                        width: '100%',
                                        padding: '10px 12px',
                                        borderRadius: 8,
                                        textAlign: 'left',
                                      }}
                                      className="tcm-app-task-row"
                                    >
                                      <Text fw={600} size="sm">
                                        {task.taskShortLabel}
                                      </Text>
                                      {task.taskShortLabel !== task.taskName ? (
                                        <Text size="xs" c="dimmed" lineClamp={1}>
                                          {task.taskName}
                                        </Text>
                                      ) : null}
                                    </UnstyledButton>
                                  ))}
                                </Stack>
                              </Accordion.Panel>
                            </Accordion.Item>
                          ))}
                        </Accordion>
                      )}
                    </Stack>
                  </Accordion.Panel>
                </Accordion.Item>
              );
            })}
          </Accordion>
        </FadeIn>
      ) : null}

      <CreateProjectModal
        opened={createOpened}
        initialApplication={createApplication}
        initialModule={createModule}
        onClose={() => {
          setCreateOpened(false);
          setCreateApplication('');
          setCreateModule('');
        }}
        onCreated={() => {
          void reload();
          useUiStore.getState().setTaskOpenedFrom('applications');
          void navigate(AppRoutes.taskCurrent);
        }}
      />
    </Stack>
  );
}
