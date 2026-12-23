import { useLayoutEffect, useRef, useState } from 'react';
import { Copy, Square, Terminal, Trash2, X } from 'lucide-react';
import { IconButton } from './Mark';

/**
 * Reverses macOS/WebKit smart punctuation and autocorrect mutations inside the
 * CLI input while leaving pastes, undo/redo, and IME composition untouched.
 */
function normalizeTerminalInputEdit(
  prev: string,
  next: string,
  inputType: string,
  isComposing: boolean,
): { value: string; caret: number } | null {
  if (
    isComposing ||
    inputType === 'insertFromPaste' ||
    inputType === 'insertFromDrop' ||
    inputType === 'historyUndo' ||
    inputType === 'historyRedo'
  ) {
    return null;
  }

  let prefix = 0;
  const minLen = Math.min(prev.length, next.length);
  while (prefix < minLen && prev[prefix] === next[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < prev.length - prefix &&
    suffix < next.length - prefix &&
    prev[prev.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix++;
  }

  const removed = prev.slice(prefix, prev.length - suffix);
  const inserted = next.slice(prefix, next.length - suffix);

  let replacement: string | null = null;
  if (
    (removed === '-' && (inserted === '\u2014' || inserted === '\u2013')) ||
    (removed.startsWith('--') &&
      (inserted.startsWith('\u2014') || inserted.startsWith('\u2013')) &&
      inserted.slice(1).startsWith(removed.slice(2)))
  ) {
    replacement = '--' + inserted.slice(1);
  } else if (inputType === 'insertReplacementText') {
    if (inserted === '\u2014' || inserted === '\u2013') replacement = '--';
    else if (inserted === '\u201C' || inserted === '\u201D') replacement = '"';
    else if (inserted === '\u2018' || inserted === '\u2019') replacement = "'";
    else if (
      removed &&
      removed !== inserted &&
      removed.toLowerCase() === inserted.toLowerCase()
    ) {
      replacement = removed;
    }
  }

  if (replacement === null) return null;
  return {
    value: next.slice(0, prefix) + replacement + next.slice(next.length - suffix),
    caret: prefix + replacement.length,
  };
}

export default function TerminalPanel({
  terminal,
  command,
  deviceName,
  workspace,
  terminalBusy,
  running,
  projectBusy,
  onCommandChange,
  onRunCommand,
  onStopCommand,
  onCopyTerminal,
  onClearTerminal,
  onClose,
}: {
  terminal: string | null;
  command: string;
  deviceName: string;
  workspace: string;
  terminalBusy: boolean;
  running: boolean;
  projectBusy: boolean;
  onCommandChange: (value: string) => void;
  onRunCommand: (overrideCommand?: string) => Promise<void>;
  onStopCommand: () => void;
  onCopyTerminal: () => Promise<void>;
  onClearTerminal: () => void;
  onClose: () => void;
}) {
  const [height, setHeight] = useState<number>();
  const resize = (value: number) => setHeight(Math.round(Math.max(136, Math.min(value, window.innerHeight * .46))));
  const outputRef = useRef<HTMLPreElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingCaretRef = useRef<number | null>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const draftCommandRef = useRef('');

  useLayoutEffect(() => {
    const caret = pendingCaretRef.current;
    pendingCaretRef.current = null;
    if (caret !== null && inputRef.current) {
      inputRef.current.setSelectionRange(caret, caret);
    }
  }, [command]);

  useLayoutEffect(() => {
    const output = outputRef.current;
    const content = contentRef.current;
    if (!output || !content) return;

    // Compare with the last rendered bottom. WebKit can deliver a scroll
    // event after the next chunk has already increased the content height.
    let previousBottom = 0;
    const resize = new ResizeObserver(() => {
      const following = previousBottom - output.scrollTop <= 24;
      previousBottom = Math.max(0, output.scrollHeight - output.clientHeight);
      if (following) output.scrollTop = previousBottom;
    });
    resize.observe(output);
    resize.observe(content);
    return () => resize.disconnect();
  }, []);

  function submitCommand() {
    const trimmed = command.trim();
    if (!trimmed) return;
    const output = outputRef.current;
    if (output) output.scrollTop = output.scrollHeight;
    if (trimmed !== 'clear') {
      setHistory(old => (old[0] === trimmed ? old : [trimmed, ...old.slice(0, 49)]));
    }
    setHistoryIndex(-1);
    draftCommandRef.current = '';
    void onRunCommand();
  }

  return (
    <section className="terminal-panel" style={{ height, maxHeight: '46vh' }}>
      <div className="terminal-resize" role="separator" aria-label="调整终端高度"
        aria-orientation="horizontal" tabIndex={0} aria-valuemin={136}
        aria-valuemax={Math.round(window.innerHeight * .46)}
        aria-valuenow={height ?? Math.round(Math.min(330, Math.max(140, window.innerHeight * .28 - 50)))}
        onDoubleClick={() => setHeight(undefined)}
        onKeyDown={event => {
          if (event.key === 'Home') setHeight(undefined);
          if (!['ArrowUp', 'ArrowDown'].includes(event.key)) return;
          event.preventDefault();
          resize(event.currentTarget.parentElement!.clientHeight + (event.key === 'ArrowUp' ? 20 : -20));
        }}
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (event.currentTarget.hasPointerCapture(event.pointerId))
            resize(event.currentTarget.parentElement!.getBoundingClientRect().bottom - event.clientY);
        }}
      />
      <div className="terminal-heading">
        <span>
          <Terminal size={13} /> 终端 · {deviceName}
          {workspace && (
            <code className="terminal-cwd" title={workspace}>
              {workspace}
            </code>
          )}
        </span>
        <div className="terminal-heading-actions">
          <IconButton label="复制终端输出" disabled={!terminal} onClick={() => void onCopyTerminal()}>
            <Copy size={13} />
          </IconButton>
          <IconButton
            label="清空终端"
            disabled={terminalBusy || !terminal}
            onClick={onClearTerminal}
          >
            <Trash2 size={13} />
          </IconButton>
          <IconButton label="关闭终端" onClick={onClose}>
            <X size={14} />
          </IconButton>
        </div>
      </div>
      <pre ref={outputRef}>
        <span ref={contentRef} style={{ display: 'block' }}>{terminal ?? '命令将在当前会话绑定的执行设备上运行。'}</span>
      </pre>
      <form
        onSubmit={e => {
          e.preventDefault();
          submitCommand();
        }}
      >
        <span aria-hidden="true">❯</span>
        <input
          ref={inputRef}
          type="text"
          aria-label="终端命令"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder={workspace ? '输入命令…' : '请先选择项目'}
          value={command}
          onChange={e => {
            if (historyIndex !== -1) setHistoryIndex(-1);
            const native = e.nativeEvent as Partial<InputEvent>;
            const normalized = normalizeTerminalInputEdit(
              command,
              e.target.value,
              typeof native.inputType === 'string' ? native.inputType : '',
              native.isComposing === true,
            );
            if (normalized) {
              pendingCaretRef.current = normalized.caret;
              onCommandChange(normalized.value);
            } else {
              onCommandChange(e.target.value);
            }
          }}
          onKeyDown={e => {
            if (e.nativeEvent.isComposing) return;
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'l') {
              e.preventDefault();
              if (!terminalBusy) onClearTerminal();
              return;
            }
            if (e.key === 'ArrowUp' && history.length > 0) {
              e.preventDefault();
              if (historyIndex === -1) draftCommandRef.current = command;
              const next = Math.min(history.length - 1, historyIndex + 1);
              setHistoryIndex(next);
              onCommandChange(history[next]);
            } else if (e.key === 'ArrowDown' && historyIndex !== -1) {
              e.preventDefault();
              const next = historyIndex - 1;
              setHistoryIndex(next);
              onCommandChange(next === -1 ? draftCommandRef.current : history[next]);
            }
          }}
          disabled={!workspace || terminalBusy || running || projectBusy}
        />
        {terminalBusy && (
          <button
            type="button"
            className="terminal-stop"
            aria-label="停止终端命令"
            onClick={onStopCommand}
          >
            <Square size={12} fill="currentColor" />
            停止
          </button>
        )}
      </form>
    </section>
  );
}
