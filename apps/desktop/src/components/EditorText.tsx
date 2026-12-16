import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  type RefObject,
  useState,
  type ReactNode,
} from 'react';
import { Quote } from 'lucide-react';
import { describeSelection, MAX_QUOTE, lineAt, positionEditor, type Selection } from '../utils/editor';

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
  const [selection, setSelection] = useState<Selection>(match ?? { start: 0, end: 0 });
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

  return (
    <>
      <textarea
        ref={editor}
        aria-label="文件编辑器"
        wrap="off"
        spellCheck={false}
        autoCorrect="off"
        autoCapitalize="off"
        value={text}
        onSelect={e => track(e.currentTarget)}
        onChange={e => {
          track(e.currentTarget);
          onChange(e.target.value);
        }}
        onKeyDown={e => {
          if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (dirty && !saving) void onSave();
          }
        }}
      />
      <div className="editor-position">
        <span>{tooLarge ? '最多选取 8000 字符' : `行 ${line} · 列 ${column}`}</span>
        {children}
        <button type="button" disabled={tooLarge || start >= end} onClick={quote} title="将所选代码插入草稿">
          <Quote size={12} /> 引用选区
        </button>
      </div>
    </>
  );
}
