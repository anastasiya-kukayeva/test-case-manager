import { describe, expect, it } from 'vitest';
import { joinRegressionConclusions } from '@/application/regression/regressionConclusions';

describe('joinRegressionConclusions', () => {
  it('keeps one copy of the same text and drops empty blocks', () => {
    expect(joinRegressionConclusions(['  Текст  ', '', 'Текст', 'Другой'])).toBe('Текст\n\nДругой');
  });
});
