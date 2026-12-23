import { useMultilineInput } from '../utils/useMultilineInput';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type RefObject,
  useState,
  type ReactNode,
} from 'react';
import { CornerDownLeft, Quote, X } from 'lucide-react';
import { describeSelection, MAX_QUOTE, lineAt, lineStart, positionEditor, type Selection } from '../utils/editor';

// Keep one text node for visible lines, even for very long documents.
function useLineNumbers(editor: RefObject<HTMLTextAreaElement | null>, count: number) {
  const output = useRef<HTMLPreElement>(null);
  useLayoutEffect(() => {
    const input = editor.current!;
    const numbers = output.current!;
    let first = -1;
    let rows = 0;
    let height = 0;
    let padding = 0;
    function sync() {
      if (!height) return;
      const top = input.scrollTop - padding;
      const start = Math.max(0, Math.floor(top / height));
      if (first !== start) {
        first = start;
        const length = Math.max(0, Math.min(count - start, rows));
        numbers.textContent = Array.from({ length }, (_, i) => start + i + 1).join('\n');
      }
      numbers.style.transform = 'translateY(' + (start * height - top) + 'px)';
    }
    function measure() {
      const style = getComputedStyle(input);
      height = parseFloat(style.lineHeight);
      padding = parseFloat(style.paddingTop);
      rows = Math.ceil(input.clientHeight / height) + 2;
      first = -1;
      sync();
    }
    const resize = new ResizeObserver(measure);
    resize.observe(input);
    resize.observe(numbers.parentElement!);
    input.addEventListener('scroll', sync, { passive: true });
    measure();
    return () => {
      resize.disconnect();
      input.removeEventListener('scroll', sync);
    };
  }, [editor, count]);
  return output;
}

export default function EditorText({
  editor,
  text,
  path,
  dirty,
  saving,
  match,
  onChange,
  onSave,
  onQuote,
  children,
}: {
  editor: RefObject<HTMLTextAreaElement | null>;
  text: string;
  path: string;
  dirty: boolean;
  saving: boolean;
  match?: Selection;
  children: ReactNode;
  onChange: (text: string) => void;
  onSave: () => Promise<void>;
  onQuote: (snippet: string) => void;
}) {
  useMultilineInput(editor);
  const [selection, setSelection] = useState<Selection>(match ?? { start: 0, end: 0 });
  const [jumping, setJumping] = useState(false);
  const lineInput = useRef<HTMLInputElement>(null);
  const count = useMemo(() => lineAt(text, text.length), [text]);
  const numbers = useLineNumbers(editor, count);
  const { start, end } = selection;
  const [line, column] = useMemo(() => {
    const from = start > 0 ? text.lastIndexOf('\n', start - 1) + 1 : 0;
    let column = 1;
    for (let pos = from; pos < start; pos += text.codePointAt(pos)! > 0xffff ? 2 : 1) column++;
    return [lineAt(text, start), column];
  }, [text, start]);
  const tooLarge = end - start > MAX_QUOTE;

  useLayoutEffect(() => {
    const el = editor.current;
    if (!el || !match) return;
    el.focus();
    positionEditor(el, match);
  }, [match]);

  const track = useCallback((el: HTMLTextAreaElement) => {
    const { selectionStart: start, selectionEnd: end } = el;
    setSelection(prev => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  // Native select also covers context-menu and programmatic selections.
  useEffect(() => {
    const el = editor.current!;
    const sync = () => track(el);
    el.addEventListener('select', sync);
    return () => el.removeEventListener('select', sync);
  }, [track]);

  function quote() {
    if (start >= end || tooLarge) return;
    onQuote(describeSelection(path, text, dirty, selection));
  }

  function finishJump(target?: number) {
    setJumping(false);
    const input = editor.current!;
    input.focus({ preventScroll: true });
    if (target === undefined) return;
    const pos = lineStart(text, target);
    if (pos !== undefined) {
      positionEditor(input, { start: pos, end: pos });
      track(input);
    }
  }

  return (
    <>
      <div className="editor-canvas">
        <div className="editor-gutter" style={{ width: Math.max(2, String(count).length) + 'ch' }} aria-hidden="true">
          <pre ref={numbers} />
        </div>
        <textarea
          ref={editor}
          aria-label="文件编辑器"
          wrap="off"
          spellCheck={false}
          autoCorrect="off"
          autoCapitalize="off"
          value={text}
          onFocus={() => setJumping(false)}
          onSelect={e => track(e.currentTarget)}
          onChange={e => {
            track(e.currentTarget);
            onChange(e.target.value);
          }}
          onKeyDown={e => {
            if (!(e.metaKey || e.ctrlKey) || e.nativeEvent.isComposing || e.altKey || e.shiftKey) return;
            if (e.key.toLowerCase() === 's') {
              e.preventDefault();
              if (dirty && !saving) void onSave();
            } else if (e.key.toLowerCase() === 'g') {
              e.preventDefault();
              setJumping(true);
            }
          }}
        />
      </div>
      {jumping && (
        <form
          className="line-jump"
          onSubmit={event => {
            event.preventDefault();
            finishJump(lineInput.current?.valueAsNumber);
          }}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            finishJump();
          }}
        >
          <label>
            跳转至
            <input type="number" ref={lineInput} aria-label="目标行号" min={1} max={count} defaultValue={line}
              autoFocus required onFocus={event => event.currentTarget.select()} />
            / {count}
          </label>
          <button type="submit" aria-label="确认跳转"><CornerDownLeft size={15} /></button>
          <button type="button" aria-label="取消跳转" onClick={() => finishJump()}><X size={15} /></button>
        </form>
      )}
      <div className="editor-position">
        <button type="button" className="editor-location" aria-label="跳转到行" title="跳转到行"
          aria-expanded={jumping} onClick={() => setJumping(v => !v)}>
          {tooLarge ? '最多选取 8000 字符' : `行 ${line} · 列 ${column}`}
        </button>
        {children}
        <button type="button" disabled={tooLarge || start >= end} onClick={quote} title="将所选代码插入草稿">
          <Quote size={12} /> 引用选区
        </button>
      </div>
    </>
  );
}
