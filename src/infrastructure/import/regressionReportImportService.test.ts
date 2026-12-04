import { describe, expect, it } from 'vitest';
import mammoth from 'mammoth';
import { buildRegressionReportDocx } from '@/infrastructure/export/regressionReportDocx';
import {
  parseRegressionReportConclusions,
  parseRegressionReportHtml,
} from '@/infrastructure/import/parseRegressionReportHtml';

const companyRow = `
<table>
<tr><td><p>№</p></td><td><p>Модуль / Подраздел</p></td><td><p>Статус</p></td></tr>
<tr><td><p>1</p></td><td><p><strong>CPM. Депозитный договор.</strong> <strong>Заключение договора на индивидуальных условиях.</strong> При передаче параметров используется <a href="https://wiki.example/page">ТИ UEQG092M.</a></p></td><td><p>PASS</p></td></tr>
<tr><td><p>11</p></td><td><p><strong>CPM. Депозитный договор.</strong> Заключение договора на стандартных условиях</p></td><td><p>FAIL</p></td></tr>
</table>`;

describe('regression report import roundtrip', () => {
  it('reads cases from a report exported by the app', async () => {
    const bytes = await buildRegressionReportDocx({
      moduleName: 'CPM',
      taskShortName: 'Депозиты',
      conductedAt: new Date(2026, 9, 1),
      authorName: 'Кукаева А.Д.',
      environmentName: 'TEST',
      conclusions: '- Ключевые бизнес-функции протестированы.',
      cases: [
        {
          applicationName: 'Розница',
          moduleName: 'Депозиты',
          text: 'Открыть форму вклада',
          html: '<p>Открыть форму вклада</p>',
        },
      ],
    });
    const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
    const parsed = parseRegressionReportHtml(result.value);
    if (parsed.length === 0) {
      console.log(result.value);
    }
    expect(parsed).toEqual([
      expect.objectContaining({
        applicationName: 'Розница',
        moduleName: 'Депозиты',
        goalText: 'Открыть форму вклада',
        outcome: 'passed',
      }),
    ]);
    expect(parseRegressionReportConclusions(result.value)).toBe(
      '- Ключевые бизнес-функции протестированы.',
    );
  });

  it('reads a company report row with a bold title and a named link', () => {
    const parsed = parseRegressionReportHtml(companyRow);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      applicationName: 'CPM',
      moduleName: 'Депозитный договор',
      outcome: 'passed',
    });
    expect(parsed[0]?.goalText).toContain('Заключение договора на индивидуальных условиях');
    expect(parsed[0]?.goalText).toContain('ТИ UEQG092M.');
    expect(parsed[0]?.goalText).not.toContain('wiki.example');
    expect(parsed[1]).toMatchObject({
      goalText: 'Заключение договора на стандартных условиях',
      outcome: 'failed',
    });
  });

  it('reads the conclusions under the report heading and ignores a missing heading', () => {
    const html =
      '<h1>Выводы и рекомендации</h1><p>- Ключевые бизнес-функции протестированы.</p><p>Вторая строка</p>';
    expect(parseRegressionReportConclusions(html)).toBe(
      '- Ключевые бизнес-функции протестированы.\nВторая строка',
    );
    expect(parseRegressionReportConclusions('<p>Без раздела</p>')).toBeNull();
  });
});
