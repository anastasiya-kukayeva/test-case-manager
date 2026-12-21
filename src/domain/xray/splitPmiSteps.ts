import type { RichTextContent } from '@/domain/types/testCase';
import type { XrayManualStep } from '@/domain/types/xray';
import { richTextToXrayText } from '@/domain/xray/richTextToXrayText';

const NUMBERED_LINE = /^\s*\d+[.)]\s+/;

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function textOf(html: string): string {
  return decodeHtml(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/p>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function indexOfClose(html: string, from: number, tag: string): number {
  const openRe = new RegExp(`<${tag}\\b[^>]*>`, 'gi');
  const closeRe = new RegExp(`</${tag}>`, 'gi');
  let depth = 1;
  let cursor = from;
  while (cursor < html.length) {
    openRe.lastIndex = cursor;
    closeRe.lastIndex = cursor;
    const open = openRe.exec(html);
    const close = closeRe.exec(html);
    if (!close) {
      return html.length;
    }
    if (open && open.index < close.index) {
      depth += 1;
      cursor = open.index + open[0].length;
      continue;
    }
    depth -= 1;
    cursor = close.index + close[0].length;
    if (depth === 0) {
      return close.index;
    }
  }
  return html.length;
}

function innerHtml(html: string, openEnd: number, tag: string): { inner: string; after: number } {
  const closeAt = indexOfClose(html, openEnd, tag);
  return { inner: html.slice(openEnd, closeAt), after: closeAt };
}

function withoutNestedLists(html: string): string {
  let result = '';
  let cursor = 0;
  const openRe = /<(ol|ul)\b[^>]*>/gi;
  while (cursor < html.length) {
    openRe.lastIndex = cursor;
    const open = openRe.exec(html);
    if (!open) {
      result += html.slice(cursor);
      break;
    }
    result += html.slice(cursor, open.index);
    const tag = (open[1] ?? 'ol').toLowerCase();
    const { after } = innerHtml(html, open.index + open[0].length, tag);
    const closeTag = `</${tag}>`;
    cursor = html.slice(after).toLowerCase().startsWith(closeTag) ? after + closeTag.length : after;
  }
  return result;
}

function listActions(html: string): string[] | null {
  if (!/<li\b/i.test(html)) {
    return null;
  }
  const actions: string[] = [];
  const openRe = /<li\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(html))) {
    const { inner } = innerHtml(html, match.index + match[0].length, 'li');
    const text = textOf(withoutNestedLists(inner));
    if (text) {
      actions.push(text);
    }
  }
  return actions;
}

function plainActions(plainText: string): string[] {
  const lines = plainText.split(/\r?\n/);
  const numbered = lines.some((line) => NUMBERED_LINE.test(line));
  if (!numbered) {
    return lines.map((line) => line.trim()).filter(Boolean);
  }
  const actions: string[] = [];
  for (const line of lines) {
    if (!line.trim()) {
      continue;
    }
    if (NUMBERED_LINE.test(line)) {
      actions.push(line.replace(NUMBERED_LINE, '').trim());
      continue;
    }
    if (actions.length === 0) {
      actions.push(line.trim());
      continue;
    }
    actions[actions.length - 1] = `${actions[actions.length - 1]} ${line.trim()}`.trim();
  }
  return actions.filter(Boolean);
}

function stepActions(steps: RichTextContent): string[] {
  const fromHtml = listActions(steps.html ?? '');
  if (fromHtml && fromHtml.length > 0) {
    return fromHtml;
  }
  return plainActions(steps.plainText ?? '');
}

function hasDroppedMedia(html: string): boolean {
  return /<img\b|data:image/i.test(html);
}

export function splitPmiSteps(input: {
  steps: RichTextContent;
  verificationResult: RichTextContent;
  preconditions: string;
}): { steps: XrayManualStep[]; warnings: string[] } {
  const warnings: string[] = [];
  if (
    hasDroppedMedia(input.steps.html ?? '') ||
    hasDroppedMedia(input.verificationResult.html ?? '')
  ) {
    warnings.push('в шаге были вложения, в Xray ушёл текст');
  }

  const actions = stepActions(input.steps);
  const preconditions = input.preconditions.trim();
  const verification = richTextToXrayText(input.verificationResult);
  const ordered = preconditions ? [preconditions, ...actions] : [...actions];

  if (ordered.length === 0 && verification) {
    return {
      steps: [{ action: '', data: '', result: verification }],
      warnings,
    };
  }

  if (ordered.length === 0) {
    warnings.push('нет шагов');
    return { steps: [], warnings };
  }

  return {
    steps: ordered.map((action, index) => ({
      action,
      data: '',
      result: index === ordered.length - 1 ? verification : '',
    })),
    warnings,
  };
}
