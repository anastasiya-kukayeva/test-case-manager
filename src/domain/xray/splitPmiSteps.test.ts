import { describe, expect, it } from 'vitest';
import { createEmptyRichText } from '@/domain/factories/createEntities';
import { splitPmiSteps } from '@/domain/xray/splitPmiSteps';
import type { RichTextContent } from '@/domain/types/testCase';

function rich(html: string, plainText: string): RichTextContent {
  return { html, plainText };
}

describe('splitPmiSteps', () => {
  it('puts preconditions first and the whole verification on the last step', () => {
    const split = splitPmiSteps({
      preconditions: 'Пользователь авторизован',
      steps: rich(
        '<ol><li><p>Открыть форму</p></li><li><p>Нажать оплатить</p></li></ol>',
        '1. Открыть форму\n2. Нажать оплатить',
      ),
      verificationResult: rich('<p>Платёж проведён</p>', 'Платёж проведён'),
    });

    expect(split.steps).toEqual([
      { action: 'Пользователь авторизован', data: '', result: '' },
      { action: 'Открыть форму', data: '', result: '' },
      { action: 'Нажать оплатить', data: '', result: 'Платёж проведён' },
    ]);
  });

  it('keeps preconditions as the first action and verification only on the last action', () => {
    const split = splitPmiSteps({
      preconditions: 'Есть счёт',
      steps: rich('<ol><li><p>Шаг 1</p></li><li><p>Шаг 2</p></li></ol>', ''),
      verificationResult: rich('', 'Ожидаемый итог'),
    });

    expect(split.steps.map((step) => step.action)).toEqual(['Есть счёт', 'Шаг 1', 'Шаг 2']);
    expect(split.steps.map((step) => step.result)).toEqual(['', '', 'Ожидаемый итог']);
    expect(split.steps.every((step) => step.data === '')).toBe(true);
  });

  it('does not add a step when preconditions are empty', () => {
    const split = splitPmiSteps({
      preconditions: '   ',
      steps: rich('<ol><li><p>Только шаг</p></li></ol>', ''),
      verificationResult: createEmptyRichText(),
    });

    expect(split.steps).toEqual([{ action: 'Только шаг', data: '', result: '' }]);
  });

  it('flattens a nested list item into the next step', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: rich(
        '<ol><li><p>Родитель</p><ol><li><p>Вложенный</p></li></ol></li><li><p>Дальше</p></li></ol>',
        '',
      ),
      verificationResult: createEmptyRichText(),
    });

    expect(split.steps.map((step) => step.action)).toEqual(['Родитель', 'Вложенный', 'Дальше']);
  });

  it('splits numbered plain lines and keeps a continuation on the previous step', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: rich('<p>1. Первый\nпродолжение</p><p>2) Второй</p>', '1. Первый\nпродолжение\n2) Второй'),
      verificationResult: createEmptyRichText(),
    });

    expect(split.steps.map((step) => step.action)).toEqual(['Первый продолжение', 'Второй']);
  });

  it('keeps one paragraph as a single step', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: rich('<p>Проверить оплату целиком</p>', 'Проверить оплату целиком'),
      verificationResult: rich('', 'Успех'),
    });

    expect(split.steps).toEqual([
      { action: 'Проверить оплату целиком', data: '', result: 'Успех' },
    ]);
  });

  it('uses preconditions as the only action when the methodology has no steps', () => {
    const split = splitPmiSteps({
      preconditions: 'Открыт стенд',
      steps: createEmptyRichText(),
      verificationResult: rich('', 'Стенд доступен'),
    });

    expect(split.steps).toEqual([{ action: 'Открыт стенд', data: '', result: 'Стенд доступен' }]);
  });

  it('keeps verification when there is no action text', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: createEmptyRichText(),
      verificationResult: rich('<p>Итог</p>', 'Итог'),
    });

    expect(split.steps).toEqual([{ action: '', data: '', result: 'Итог' }]);
  });

  it('warns when nothing can be sent as a step', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: createEmptyRichText(),
      verificationResult: createEmptyRichText(),
    });

    expect(split.steps).toEqual([]);
    expect(split.warnings).toContain('нет шагов');
  });

  it('keeps line breaks and list markers in the expected result', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: rich('<ol><li><p>Шаг</p></li></ol>', 'Шаг'),
      verificationResult: rich(
        '<p>Первая строка</p><p>Вторая строка</p><ul><li><p>Пункт</p></li></ul>',
        'Первая строкаВторая строкаПункт',
      ),
    });

    expect(split.steps[0]?.result).toBe('Первая строка\nВторая строка\n- Пункт');
  });

  it('warns when a step contained an image', () => {
    const split = splitPmiSteps({
      preconditions: '',
      steps: rich('<ol><li><p>Смотреть <img src="data:image/png;base64,aaa"></p></li></ol>', 'Смотреть'),
      verificationResult: createEmptyRichText(),
    });

    expect(split.steps[0]?.action).toBe('Смотреть');
    expect(split.warnings).toContain('в шаге были вложения, в Xray ушёл текст');
  });
});
