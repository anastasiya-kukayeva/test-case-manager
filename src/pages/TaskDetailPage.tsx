import {
  Badge,
  Button,
  Card,
  Group,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import {
  IconArrowLeft,
  IconDeviceFloppy,
  IconFileWord,
  IconFileExport,
  IconListDetails,
  IconX,
} from '@tabler/icons-react';
import dayjs from 'dayjs';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { exportActions } from '@/application/export/exportActions';
import { projectActions } from '@/application/project/projectActions';
import { confirmAction } from '@/application/ui/confirmAction';
import { ImportWordTestCasesButton } from '@/components/testCases/ImportWordTestCasesButton';
import { XrayExportModal } from '@/components/xray/XrayExportModal';
import { FormRichTextEditor } from '@/components/editor/FormRichTextEditor';
import { ProseTextarea } from '@/components/editor/ProseTextarea';
import { DirectoryApplicationSelect } from '@/components/directory/DirectoryApplicationSelect';
import { DirectoryModuleSelect } from '@/components/directory/DirectoryModuleSelect';
import { TestObjectLinksField } from '@/components/project/TestObjectLinksField';
import { FadeIn } from '@/components/ui/FadeIn';
import { getTaskShortLabel } from '@/domain/utils/taskDisplay';
import { AppRoutes } from '@/routes/paths';
import { useProjectStore } from '@/stores/useProjectStore';
import { useUiStore } from '@/stores/useUiStore';
import { listTemplates, resolveTemplateId } from '@/templates/registry';

export function TaskDetailPage() {
  const navigate = useNavigate();
  const current = useProjectStore((state) => state.current);
  const updateProjectMeta = useProjectStore((state) => state.updateProjectMeta);
  const openedFromApplications = useUiStore((state) => state.taskOpenedFrom === 'applications');
  const backTo = openedFromApplications ? AppRoutes.applications : AppRoutes.tasks;
  const backLabel = openedFromApplications ? 'К списку Приложений' : 'К списку задач';
  const leavingRef = useRef(false);
  const [xrayExportOpened, setXrayExportOpened] = useState(false);

  const leaveTaskPage = useCallback(
    async (to: string) => {
      if (leavingRef.current) {
        return;
      }
      leavingRef.current = true;
      try {
        await projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
        void navigate(to);
      } finally {
        leavingRef.current = false;
      }
    },
    [navigate],
  );

  useEffect(() => {
    return () => {
      void projectActions.saveIfDirty({ silent: true, allowSaveAs: true });
    };
  }, []);

  if (!current) {
    return (
      <Stack gap="lg">
        <FadeIn>
          <Title order={2}>Текущая задача</Title>
          <Text c="dimmed" mt="xs">
            Задача не выбрана. Откройте её из списка задач.
          </Text>
        </FadeIn>
        <Button
          w="fit-content"
          leftSection={<IconArrowLeft size={16} />}
          onClick={() => void navigate(AppRoutes.tasks)}
        >
          К списку задач
        </Button>
      </Stack>
    );
  }

  const templateId = resolveTemplateId(current.document.meta.templateId);
  const showPmiSections = templateId === 'pmi';

  const changeTemplate = async (next: string | null) => {
    if (next !== 'pmi' && next !== 'psi') {
      return;
    }
    if (next === templateId) {
      return;
    }
    const confirmed = await confirmAction({
      title: 'Сменить шаблон?',
      message:
        'Поля, которых нет в новом шаблоне, пропадут из выгрузки Word. В файле задачи они останутся.',
      confirmLabel: 'Сменить',
    });
    if (!confirmed) {
      return;
    }
    updateProjectMeta({ templateId: next });
  };

  return (
    <Stack gap="lg">
      <FadeIn>
        <Group justify="space-between" align="flex-start">
          <div>
            <Button
              variant="subtle"
              size="compact-sm"
              leftSection={<IconArrowLeft size={16} />}
              mb="xs"
              onClick={() => void leaveTaskPage(backTo)}
            >
              {backLabel}
            </Button>
            <Title order={2}>{getTaskShortLabel(current.document.meta)}</Title>
            <Text c="dimmed" mt="xs">
              Текущая задача
            </Text>
          </div>
          <Group gap="xs">
            <Button
              size="sm"
              variant="filled"
              leftSection={<IconListDetails size={14} />}
              onClick={() => void leaveTaskPage(AppRoutes.testCases)}
            >
              Тест-кейсы задачи
            </Button>
            {templateId === 'pmi' ? (
              <Button
                size="sm"
                variant="light"
                leftSection={<IconFileExport size={14} />}
                onClick={() => setXrayExportOpened(true)}
              >
                Выгрузка в Xray
              </Button>
            ) : null}
            <ImportWordTestCasesButton />
            <Button
              size="sm"
              variant="light"
              leftSection={<IconFileWord size={14} />}
              onClick={() => void exportActions.exportTaskToDocx()}
            >
              Экспорт Word
            </Button>
            <Button
              size="sm"
              variant="light"
              leftSection={<IconDeviceFloppy size={14} />}
              onClick={() => void projectActions.save()}
            >
              Сохранить
            </Button>
            <Button
              size="sm"
              variant="light"
              color="red"
              leftSection={<IconX size={14} />}
              onClick={() =>
                void projectActions.close().then((ok) => {
                  if (ok) {
                    void navigate(AppRoutes.tasks);
                  }
                })
              }
            >
              Закрыть
            </Button>
          </Group>
        </Group>
      </FadeIn>

      <FadeIn delay={0.05}>
        <Card withBorder padding="lg" radius="lg">
          <Stack gap="sm">
            <Group gap="xs">
              <Badge color={current.isDirty ? 'orange' : 'green'} variant="light">
                {current.isDirty ? 'Есть изменения' : 'Сохранено'}
              </Badge>
              {current.lastSavedAt ? (
                <Text size="xs" c="dimmed">
                  Последнее сохранение:{' '}
                  {dayjs(current.lastSavedAt).format('DD.MM.YYYY HH:mm:ss')}
                </Text>
              ) : null}
            </Group>

            <Select
              label="Шаблон документа"
              data={listTemplates().map((item) => ({ value: item.id, label: item.title }))}
              value={templateId}
              allowDeselect={false}
              onChange={(value) => void changeTemplate(value)}
            />
            <ProseTextarea
              label="Название задачи"
              description="Текстовое поле, до 2000 символов"
              placeholder="Введите название задачи, которое хотите видеть на титульном листе"
              value={current.document.meta.name}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ name: value });
              }}
              minRows={3}
              autosize
              maxRows={8}
              maxLength={2000}
            />
            <TextInput
              label="Краткое название"
              description="Для меню и списков, до 80 символов"
              placeholder="Например: Релиз 2"
              value={current.document.meta.shortName ?? ''}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ shortName: value });
              }}
              maxLength={80}
            />
            <TextInput
              label="Номер релиза"
              description="На титульный лист Word — под названием задачи, по центру"
              placeholder="Например: Релиз 9"
              value={current.document.meta.releaseNumber ?? ''}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ releaseNumber: value });
              }}
              maxLength={80}
            />
            <TextInput
              label="Название задачи в Xray"
              description="Папка в Xray, в которую попадут тест-кейсы этой задачи"
              placeholder="Например: Счёт на оплату"
              value={current.document.meta.xrayTaskName ?? ''}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ xrayTaskName: value });
              }}
              maxLength={255}
            />
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
              <DirectoryApplicationSelect
                value={current.document.meta.application ?? ''}
                onChange={(application) => updateProjectMeta({ application })}
              />
              <DirectoryModuleSelect
                value={current.document.meta.module ?? ''}
                onChange={(module) => updateProjectMeta({ module })}
              />
            </SimpleGrid>
            {showPmiSections ? (
            <>
            <ProseTextarea
              label="Объект испытаний"
              description="Описание объекта; ссылки задаются отдельно ниже"
              value={current.document.meta.testObject}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ testObject: value });
              }}
              minRows={2}
              autosize
            />
            <TestObjectLinksField
              value={current.document.meta.testObjectLinks ?? []}
              onChange={(testObjectLinks) => updateProjectMeta({ testObjectLinks })}
            />
            <div>
              <Text size="sm" fw={500} mb={6}>
                Цель испытаний
              </Text>
              <FormRichTextEditor
                value={current.document.meta.testGoal}
                onChange={(testGoal) => updateProjectMeta({ testGoal })}
                placeholder="Цель испытаний…"
                minHeight={100}
              />
            </div>
            <ProseTextarea
              label="Общие положения"
              value={current.document.meta.generalProvisions}
              onChange={(event) => {
                const value = event.currentTarget?.value ?? event.target?.value ?? '';
                updateProjectMeta({ generalProvisions: value });
              }}
              minRows={2}
              autosize
            />
            <div>
              <Text size="sm" fw={500} mb={6}>
                Требования к функциональности
              </Text>
              <FormRichTextEditor
                value={current.document.meta.functionalRequirements}
                onChange={(functionalRequirements) =>
                  updateProjectMeta({ functionalRequirements })
                }
                placeholder="Требования…"
                minHeight={120}
              />
            </div>
            <div>
              <Text size="sm" fw={500} mb={6}>
                Риски и ограничения
              </Text>
              <FormRichTextEditor
                value={current.document.meta.risksAndLimitations ?? { html: '', plainText: '' }}
                onChange={(risksAndLimitations) => updateProjectMeta({ risksAndLimitations })}
                placeholder="Риски и ограничения…"
                minHeight={120}
              />
            </div>
            </>
            ) : null}

            <Text size="sm" c="dimmed">
              Путь: {current.filePath ?? 'ещё не сохранён на диск'}
            </Text>
            <Text size="sm" c="dimmed">
              Тест-кейсов в задаче:{' '}
              {current.document.testCases.filter((item) => !item.regressionOnly).length}
            </Text>
          </Stack>
        </Card>
      </FadeIn>
      <XrayExportModal opened={xrayExportOpened} onClose={() => setXrayExportOpened(false)} />
    </Stack>
  );
}
