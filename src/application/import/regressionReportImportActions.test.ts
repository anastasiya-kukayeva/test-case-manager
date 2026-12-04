import { describe, expect, it } from 'vitest';
import { chooseRegressionImportTask } from '@/application/import/regressionReportImportActions';
import type { RegressionImportTaskRef } from '@/application/import/regressionReportImportActions';

const row = {
  applicationName: 'CPM',
  moduleName: 'Депозитный договор',
  goalHtml: '<p>Заключение договора</p>',
  goalText: 'Заключение договора',
  outcome: 'passed' as const,
};

function task(taskShortLabel: string, module: string, application = ''): RegressionImportTaskRef {
  return {
    taskId: taskShortLabel,
    taskShortLabel,
    taskFilePath: `D:/tasks/${taskShortLabel}.tctask`,
    application,
    module,
  };
}

describe('chooseRegressionImportTask', () => {
  it('uses the module when the report application matches no task', () => {
    const only = task('FR9', 'Депозитный договор', 'Розница');
    expect(
      chooseRegressionImportTask(row, [only, task('Другой', 'Платежи', 'Розница')], []),
    ).toEqual(only);
  });

  it('keeps the import when several tasks share that module', () => {
    const first = task('FR9', 'Депозитный договор', 'Розница');
    const second = task('FR17', 'Депозитный договор', 'Розница');
    expect(chooseRegressionImportTask(row, [first, second], [])).toEqual(first);
  });

  it('prefers the open task among several of the same module', () => {
    const first = task('FR9', 'Депозитный договор');
    const second = task('FR17', 'Депозитный договор');
    expect(
      chooseRegressionImportTask(row, [first, second], [], (item) => item.taskId === 'FR17'),
    ).toEqual(second);
  });
});
