import { describe, expect, it } from 'vitest';
import { createEmptyRichText, createEmptyTestCase } from '@/domain/factories/createEntities';
import { buildXrayCaseDraft, xrayTestSummary } from '@/domain/xray/xrayTestDraft';
import {
  XRAY_UNASSIGNED_APPLICATION,
  XRAY_UNASSIGNED_MODULE,
  xrayFolderPath,
} from '@/domain/xray/xrayFolderPath';

describe('xrayFolderPath', () => {
  it('builds Application / Module / Xray task name', () => {
    expect(
      xrayFolderPath({
        application: 'Портал',
        module: 'Оплата',
        xrayTaskName: 'Счёт на оплату',
      }),
    ).toBe('Портал/Оплата/Счёт на оплату');
  });

  it('replaces slashes so a name does not add a folder level', () => {
    expect(
      xrayFolderPath({
        application: 'Портал/Web',
        module: 'Оплата',
        xrayTaskName: 'A/B',
      }),
    ).toBe('Портал·Web/Оплата/A·B');
  });

  it('fills empty application and module and rejects an empty task name', () => {
    expect(
      xrayFolderPath({ application: '  ', module: '', xrayTaskName: 'Задача' }),
    ).toBe(`${XRAY_UNASSIGNED_APPLICATION}/${XRAY_UNASSIGNED_MODULE}/Задача`);
    expect(xrayFolderPath({ application: 'Портал', module: 'Оплата', xrayTaskName: '  ' })).toBe(
      null,
    );
  });
});

describe('xrayTestSummary', () => {
  it('uses the case number and title, then the first goal line', () => {
    expect(
      xrayTestSummary({
        number: '3',
        title: 'Проверить проведение оплаты',
        goal: createEmptyRichText('другой текст'),
      }),
    ).toBe('3. Проверить проведение оплаты');
    expect(
      xrayTestSummary({
        number: '3',
        title: '',
        goal: createEmptyRichText('Первая строка\nвторая'),
      }),
    ).toBe('3. Первая строка');
  });

  it('blocks a draft until the Xray task name is filled', () => {
    const draft = buildXrayCaseDraft(
      createEmptyTestCase({
        number: '1',
        title: 'Вход',
        goal: createEmptyRichText('Цель входа'),
        preconditions: 'Есть пользователь',
        steps: { html: '<ol><li><p>Открыть</p></li></ol>', plainText: 'Открыть' },
        verificationResult: createEmptyRichText('Форма открыта'),
      }),
      { application: 'Портал', module: 'Вход', xrayTaskName: '' },
    );

    expect(draft.blockedReason).toBe('укажите название задачи в Xray');
    expect(draft.folderPath).toBeNull();
    expect(draft.description).toBe('Цель входа');
    expect(draft.steps.map((step) => [step.action, step.result])).toEqual([
      ['Есть пользователь', ''],
      ['Открыть', 'Форма открыта'],
    ]);
  });
});
