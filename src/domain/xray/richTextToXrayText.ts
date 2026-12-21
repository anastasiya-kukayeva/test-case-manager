import type { RichTextContent } from '@/domain/types/testCase';

const LIST_MARK = '\u0000';

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function listPrefix(html: string, index: number): string {
  const before = html.slice(0, index);
  const lower = before.toLowerCase();
  const orderedAt = lower.lastIndexOf('<ol');
  const unorderedAt = lower.lastIndexOf('<ul');
  const listStart = Math.max(orderedAt, unorderedAt);
  const previousItems = (before.slice(Math.max(listStart, 0)).match(/<li\b/gi) ?? []).length;
  if (orderedAt > unorderedAt) {
    return `${previousItems + 1}. `;
  }
  return '- ';
}

/** Plain text for an Xray field: paragraphs, lists and line breaks stay visible. */
export function richTextToXrayText(content: RichTextContent): string {
  const html = content.html?.trim() ?? '';
  if (!html) {
    return (content.plainText ?? '').replace(/\r\n/g, '\n').trim();
  }

  const marked = html.replace(/<li\b[^>]*>/gi, (_match, offset: number) => {
    return `\n${LIST_MARK}${listPrefix(html, offset)}`;
  });

  const lines = decodeHtml(
    marked
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|tr|blockquote|li)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\u00a0/g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0);

  const text = lines
    .map((line) => (line.startsWith(LIST_MARK) ? line.slice(LIST_MARK.length) : line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return text;
}
