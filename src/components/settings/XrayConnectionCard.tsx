import {
  Alert,
  Button,
  Card,
  Group,
  PasswordInput,
  SegmentedControl,
  Select,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { useEffect, useState } from 'react';
import { notifyError, notifySuccess } from '@/application/errors/errorHandler';
import type { TestCasePriority } from '@/domain/types/enums';
import {
  EMPTY_XRAY_CONNECTION,
  type XrayConnection,
  type XrayDeploymentKind,
  type XrayPriorityOption,
  type XrayProbeResult,
} from '@/domain/types/xray';
import { guessXrayDeployment } from '@/domain/xray/guessXrayDeployment';
import { xrayConnectionStorage } from '@/infrastructure/xray/xrayConnectionStorage';
import { xrayGateway } from '@/infrastructure/xray/xrayGateway';

const PRIORITY_FIELDS: Array<{ key: TestCasePriority; label: string; hints: string[] }> = [
  { key: 'low', label: 'Низкий', hints: ['low', 'lowest', 'низкий', 'самый низкий'] },
  { key: 'medium', label: 'Средний', hints: ['medium', 'средний'] },
  { key: 'high', label: 'Высокий', hints: ['high', 'высокий'] },
  { key: 'critical', label: 'Критический', hints: ['highest', 'critical', 'критический', 'наивысший'] },
];

function mergeSecrets(draft: XrayConnection, stored: XrayConnection): XrayConnection {
  return {
    ...draft,
    apiToken: draft.apiToken.trim() || stored.apiToken,
    clientSecret: draft.clientSecret.trim() || stored.clientSecret,
    personalToken: draft.personalToken.trim() || stored.personalToken,
    password: draft.password || stored.password,
  };
}

function alignPriorities(options: XrayPriorityOption[], current: XrayConnection['priorityNames']) {
  const names = options.map((item) => item.name);
  const next = { ...current };
  for (const field of PRIORITY_FIELDS) {
    if (names.includes(next[field.key])) {
      continue;
    }
    const found = names.find((name) => field.hints.includes(name.toLocaleLowerCase('ru')));
    if (found) {
      next[field.key] = found;
    }
  }
  return next;
}

export function XrayConnectionCard() {
  const [stored, setStored] = useState<XrayConnection>(EMPTY_XRAY_CONNECTION);
  const [form, setForm] = useState<XrayConnection>(EMPTY_XRAY_CONNECTION);
  const [priorities, setPriorities] = useState<XrayPriorityOption[]>([]);
  const [status, setStatus] = useState<XrayProbeResult | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void xrayConnectionStorage.load().then((connection) => {
      setStored(connection);
      setForm({
        ...connection,
        apiToken: '',
        clientSecret: '',
        personalToken: '',
        password: '',
      });
    }).catch((error) => notifyError(error));
  }, []);

  const patch = (partial: Partial<XrayConnection>) => {
    setForm((current) => ({ ...current, ...partial }));
  };

  const probe = async (forcedDeployment?: XrayDeploymentKind) => {
    const guessed = forcedDeployment ?? form.deployment ?? guessXrayDeployment(form.baseUrl);
    const draft = mergeSecrets({ ...form, deployment: guessed }, stored);
    setForm((current) => ({ ...current, deployment: guessed }));
    setBusy(true);
    try {
      const result = await xrayGateway.probe(draft);
      const deployment = result.deployment ?? guessed;
      const next = {
        ...draft,
        deployment,
        priorityNames: alignPriorities(result.priorities, draft.priorityNames),
      };
      setPriorities(result.priorities);
      setStatus(result);
      setForm((current) => ({
        ...current,
        deployment,
        priorityNames: next.priorityNames,
        ...(result.ok
          ? { apiToken: '', clientSecret: '', personalToken: '', password: '' }
          : {}),
      }));
      if (result.ok) {
        await xrayConnectionStorage.save(next);
        setStored(next);
        notifySuccess(result.message);
      }
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    const next = mergeSecrets(form, stored);
    setBusy(true);
    try {
      await xrayConnectionStorage.save(next);
      setStored(next);
      setForm((current) => ({
        ...current,
        apiToken: '',
        clientSecret: '',
        personalToken: '',
        password: '',
      }));
      notifySuccess('Подключение Xray сохранено');
    } catch (error) {
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const detect = () => {
    void probe(guessXrayDeployment(form.baseUrl));
  };

  const deployment = form.deployment ?? (form.baseUrl.trim() ? guessXrayDeployment(form.baseUrl) : null);
  const priorityData = priorities.map((item) => ({ value: item.name, label: item.name }));

  return (
    <Card withBorder padding="lg" radius="md">
      <Stack gap="md">
        <div>
          <Text fw={600}>Xray</Text>
          <Text size="sm" c="dimmed">
            Адрес Jira и доступ для выгрузки тест-кейсов. Секреты хранятся на этом компьютере и в файл задачи не попадают.
          </Text>
        </div>
        <TextInput
          label="Адрес Jira"
          description="Без /browse и без /rest"
          placeholder="https://company.atlassian.net"
          value={form.baseUrl}
          onChange={(event) => patch({ baseUrl: event.currentTarget.value })}
        />
        <Group>
          <Button variant="default" loading={busy} onClick={detect}>
            Определить тип
          </Button>
          {deployment ? (
            <Text size="sm">{deployment === 'cloud' ? 'Форма Jira Cloud' : 'Форма своего Jira'}</Text>
          ) : null}
        </Group>
        {deployment === 'cloud' ? (
          <>
            <TextInput
              label="Email Atlassian"
              value={form.email}
              onChange={(event) => patch({ email: event.currentTarget.value })}
            />
            <PasswordInput
              label="API-токен Atlassian"
              placeholder={stored.apiToken ? 'сохранён' : ''}
              value={form.apiToken}
              onChange={(event) => patch({ apiToken: event.currentTarget.value })}
            />
            <TextInput
              label="Xray Client ID"
              value={form.clientId}
              onChange={(event) => patch({ clientId: event.currentTarget.value })}
            />
            <PasswordInput
              label="Xray Client Secret"
              placeholder={stored.clientSecret ? 'сохранён' : ''}
              value={form.clientSecret}
              onChange={(event) => patch({ clientSecret: event.currentTarget.value })}
            />
            <Select
              label="Регион Xray"
              data={[
                { value: 'auto', label: 'Определить автоматически' },
                { value: 'us', label: 'US' },
                { value: 'eu', label: 'EU' },
                { value: 'au', label: 'Австралия' },
              ]}
              value={form.region}
              allowDeselect={false}
              onChange={(value) => {
                if (value === 'auto' || value === 'us' || value === 'eu' || value === 'au') {
                  patch({ region: value });
                }
              }}
            />
          </>
        ) : null}
        {deployment === 'server' ? (
          <>
            <div>
              <Text size="sm" mb={6}>
                Вход
              </Text>
              <SegmentedControl
                value={form.authMode}
                onChange={(value) => patch({ authMode: value === 'password' ? 'password' : 'token' })}
                data={[
                  { value: 'token', label: 'Персональный токен' },
                  { value: 'password', label: 'Логин и пароль' },
                ]}
              />
            </div>
            {form.authMode === 'password' ? (
              <>
                <TextInput
                  label="Логин"
                  value={form.username}
                  onChange={(event) => patch({ username: event.currentTarget.value })}
                />
                <PasswordInput
                  label="Пароль"
                  description="Либо оставьте пустым и впишите пароль в JIRA_PASSWORD в файле .env в корне проекта"
                  placeholder={stored.password ? 'сохранён' : ''}
                  value={form.password}
                  onChange={(event) => patch({ password: event.currentTarget.value })}
                />
              </>
            ) : (
              <PasswordInput
                label="Персональный токен"
                placeholder={stored.personalToken ? 'сохранён' : ''}
                value={form.personalToken}
                onChange={(event) => patch({ personalToken: event.currentTarget.value })}
              />
            )}
          </>
        ) : null}
        {priorityData.length > 0 ? (
          <Stack gap="sm">
            <Text size="sm" fw={600}>
              Приоритеты Jira
            </Text>
            {PRIORITY_FIELDS.map((field) => (
              <Select
                key={field.key}
                label={field.label}
                data={priorityData}
                value={form.priorityNames[field.key]}
                allowDeselect={false}
                onChange={(value) => {
                  if (value) {
                    patch({ priorityNames: { ...form.priorityNames, [field.key]: value } });
                  }
                }}
              />
            ))}
          </Stack>
        ) : null}
        {status ? (
          <Alert color={status.ok ? 'green' : 'yellow'} title={status.deploymentLabel || 'Проверка'}>
            {status.message}
          </Alert>
        ) : null}
        <Group>
          <Button loading={busy} onClick={() => void probe()}>
            Проверить
          </Button>
          <Button variant="default" loading={busy} onClick={() => void save()}>
            Сохранить
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
