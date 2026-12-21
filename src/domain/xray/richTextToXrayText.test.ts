import { describe, expect, it } from 'vitest';
import { richTextToXrayText } from '@/domain/xray/richTextToXrayText';

describe('richTextToXrayText', () => {
  it('keeps paragraph breaks even when plain text lost them', () => {
    expect(
      richTextToXrayText({
        html: '<p>Абзац один</p><p>Абзац два</p>',
        plainText: 'Абзац одинАбзац два',
      }),
    ).toBe('Абзац один\nАбзац два');
  });

  it('keeps a manual line break', () => {
    expect(
      richTextToXrayText({
        html: '<p>Строка<br>продолжение</p>',
        plainText: 'Строкапродолжение',
      }),
    ).toBe('Строка\nпродолжение');
  });

  it('keeps numbered list items on separate lines', () => {
    expect(
      richTextToXrayText({
        html: '<ol><li><p>Первый</p></li><li><p>Второй</p></li></ol>',
        plainText: 'ПервыйВторой',
      }),
    ).toBe('1. Первый\n2. Второй');
  });
});
