import { api } from '../bridge';

export const DIRECTORY_PAGE_SIZE = 150;

export interface OpenFileState {
  path: string;
  text: string;
  hash: string;
  crlf: boolean;
  match?: Selection;
}

export interface Selection {
  start: number;
  end: number;
}

export async function readSnapshot(path: string, sessionId?: string): Promise<OpenFileState> {
  const result = await api('execute_tool', { sessionId, name: 'file_read', args: { path, raw: true } });
  if (
    typeof result.content !== 'string' ||
    result.has_more ||
    result.text_truncated ||
    typeof result.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(result.sha256)
  ) {
    throw new Error('未收到完整文件或版本校验值，无法安全编辑。');
  }
  // Textareas normalize line endings. Restore uniform CRLF when writing Windows files.
  const crlf = result.content.includes('\r\n') && !/(^|[^\r])\n|\r(?!\n)/.test(result.content);
  const text = result.content.replace(/\r\n?/g, '\n');
  return { path, text, hash: result.sha256, crlf };
}

// Treat each side as a single inclusive block of changed lines. This is
// deliberately conservative for scattered edits. Work is linear even for a
// two-megabyte single line, with no line arrays or quadratic diff matrix.
function changedBlock(base: string, next: string) {
  let prefix = 0;
  while (prefix < base.length && base[prefix] === next[prefix]) prefix++;
  const start = prefix ? base.lastIndexOf('\n', prefix - 1) + 1 : 0;
  let suffix = 0;
  const max = Math.min(base.length, next.length) - start;
  while (suffix < max && base[base.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix++;
  const boundary = (text: string) => text.length === suffix || text[text.length - suffix - 1] === '\n';
  while (suffix && !(boundary(base) && boundary(next))) suffix--;
  return { start, end: base.length - suffix, replacement: next.slice(start, next.length - suffix) };
}

export function mergeDraft(base: string, draft: string, disk: string): string | null {
  if (draft === disk || base === disk) return draft;
  if (base === draft) return disk;
  const [first, second] = [changedBlock(base, draft), changedBlock(base, disk)].sort(
    (a, b) => a.start - b.start,
  );
  if (first.start === second.start || first.end > second.start) return null;
  return (
    base.slice(0, first.start) +
    first.replacement +
    base.slice(first.end, second.start) +
    second.replacement +
    base.slice(second.end)
  );
}

export function lineStart(text: string, line: number) {
  if (!Number.isSafeInteger(line) || line < 1) return;
  let offset = 0;
  for (let n = 1; n < line; n++) {
    offset = text.indexOf('\n', offset) + 1;
    if (!offset) return;
  }
  return offset;
}

export function locateMatch(
  text: string,
  { line, query }: { line: number; query: string },
): Selection | undefined {
  const offset = lineStart(text, line);
  if (offset === undefined) return;
  if (!query) return { start: offset, end: offset };
  const newline = text.indexOf('\n', offset);
  const found = text.slice(offset, newline < 0 ? text.length : newline).indexOf(query);
  if (found < 0) return;
  return { start: offset + found, end: offset + found + query.length };
}

export function lineAt(text: string, offset: number) {
  let line = 1;
  for (let i = text.indexOf('\n'); i !== -1 && i < offset; i = text.indexOf('\n', i + 1)) line++;
  return line;
}

export function positionEditor(el: HTMLTextAreaElement, match: Selection) {
  el.setSelectionRange(match.start, match.end);
  const style = getComputedStyle(el);
  el.scrollTop = (lineAt(el.value, match.start) - 0.5) * parseFloat(style.lineHeight) - el.clientHeight / 2;
  // Use actual font metrics for long lines, including CJK and tab stops.
  const ruler = document.createElement('span');
  ruler.style.cssText = 'position:absolute;visibility:hidden;white-space:pre;tab-size:2';
  ruler.style.fontFamily = style.fontFamily;
  ruler.style.fontSize = style.fontSize;
  ruler.textContent = el.value.slice(el.value.lastIndexOf('\n', match.start - 1) + 1, match.start);
  el.parentElement!.append(ruler);
  el.scrollLeft = ruler.offsetWidth - el.clientWidth / 3;
  ruler.remove();
}

export const MAX_QUOTE = 8000;

export function describeQuote(label: string, content: string, dirty = false, truncated = false) {
  const title =
    label.replace(/[\r\n]/g, ' ') + (dirty ? '（未保存）' : '') + (truncated ? '（节选前 8000 字符）' : '');
  // An indented block keeps Markdown fences inside the quoted text.
  return title + '\n\n' + content.replace(/\n$/, '').replace(/^/gm, '    ');
}

export function describeSelection(path: string, text: string, dirty: boolean, { start, end }: Selection) {
  if (start >= end || end - start > MAX_QUOTE) return '';
  const first = lineAt(text, start),
    last = lineAt(text, end - 1);
  return describeQuote(
    path + ':L' + first + (last === first ? '' : '-L' + last),
    text.slice(start, end),
    dirty,
  );
}
