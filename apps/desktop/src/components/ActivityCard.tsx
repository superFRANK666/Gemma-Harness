import { isValidElement, lazy, memo, Suspense, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Bookmark, Braces, Check, ChevronDown, Circle, Copy, FileCode2, Image as ImageIcon,
  Loader2, Search, Terminal, UserRound, WrapText, X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { pretty } from '../bridge';
import type { Activity, Json } from '../types';
import { prettyArgs, terminalCommand, toolState, terminalResultNotices, toolTarget } from '../utils/sessionEvents';
import { Mark } from './Mark';

const Syntax = lazy(() =>
  import('./Syntax').catch(() => ({ default: ({ code }: { code: string; language: string }) => code })),
);

function CopyButton({ code = false, text }: { code?: boolean; text: string }) {
  const [result, setResult] = useState<'done' | 'failed' | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult('done');
    } catch {
      setResult('failed');
    }
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setResult(null), 1700);
  }

  const Icon = result === 'done' ? Check : result === 'failed' ? X : Copy;
  return (
    <button
      type="button"
      className={code ? 'code-copy-button' : 'message-copy-button'}
      aria-label={code ? '复制代码' : '复制消息内容'}
      data-copy={result ?? undefined}
      onClick={copy}
    >
      <Icon size={14} />
      <span aria-live="polite">{result === 'done' ? '已复制' : result === 'failed' ? '复制失败' : '复制'}</span>
    </button>
  );
}

const CodeText = memo(function CodeText({ language, code, live }: { language: string; code: string; live: boolean }) {
  const element = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);
  const eligible = !live && !!language && code.length <= 12_000 && !code.split('\n').some(line => line.length > 1500);
  useEffect(() => {
    if (!eligible || seen || !element.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setSeen(true);
      }
    }, { rootMargin: '100px' });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [eligible, seen]);
  return (
    <code ref={element}>
      {eligible && seen
        ? <Suspense fallback={code}><Syntax language={language} code={code} /></Suspense>
        : code}
    </code>
  );
});

function MarkdownPre({ children, live = false }: { children?: ReactNode; live?: boolean }) {
  const [wrapped, setWrapped] = useState(false);
  const element = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children : null;
  const text = element?.props.children;
  if (typeof text !== 'string') return <pre>{children}</pre>;
  const lang = element?.props.className?.match(/language-([\w+#-]+)/)?.[1] ?? '';
  return (
    <div className="code-block">
      <div className="code-block-header">
        <FileCode2 size={14} />
        <span>{lang || 'code'}</span>
        <button
          type="button"
          aria-label="代码自动换行"
          aria-pressed={wrapped}
          title={wrapped ? '取消自动换行' : '自动换行'}
          onClick={() => setWrapped(value => !value)}
        >
          <WrapText size={15} />
        </button>
        <CopyButton code text={text.replace(/\n$/, '')} />
      </div>
      <pre className={wrapped ? 'wrapped' : undefined}>
        <CodeText language={lang.toLowerCase()} code={text} live={live} />
      </pre>
    </div>
  );
}

const markdownComponents = {
  pre: MarkdownPre,
  table: ({ children }: { children?: ReactNode }) => (
    <div className="table-scroll"><table>{children}</table></div>
  ),
  a: ({ href, children }: { href?: string; children?: ReactNode }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};
const streamingComponents = {
  ...markdownComponents,
  pre: ({ children }: { children?: ReactNode }) => <MarkdownPre live>{children}</MarkdownPre>,
};

const MessageMarkdown = memo(function MessageMarkdown({ text, live }: { text: string; live: boolean }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} components={live ? streamingComponents : markdownComponents}>
      {text}
    </ReactMarkdown>
  );
});

/** Completed messages retain their object identity while the live tail changes. */
const ActivityCard = memo(function ActivityCard({
  item,
  onBookmark,
  onCheckOperation,
  onRestoreDeleted,
  restoreDisabled,
}: {
  item: Activity;
  onBookmark: (item: Activity) => void;
  onCheckOperation: (itemId: string, operationId: string) => void;
  onRestoreDeleted: (callId: string) => void;
  restoreDisabled: boolean;
}) {
  const [expanded, setExpanded] = useState(false);

  if (item.role === 'tool') {
    const result = item.result as Json | undefined;
    const deleted = item.name === 'file_delete' && result?.deleted === true;
    const state = toolState(item);
    const command = item.name === 'terminal_run' ? terminalCommand(item.args) : '';
    const target = command || toolTarget(item);
    const ToolIcon = command ? Terminal : item.name === 'file_search' ? Search : target ? FileCode2 : Braces;
    const notices = item.name === 'terminal_run' && result
      ? terminalResultNotices(result, false) : [];
    return (
      <details
        data-activity-id={item.id}
        className={`tool-card ${item.running ? 'running' : ''} tone-${state.tone}`}
        onToggle={event => setExpanded(event.currentTarget.open)}
      >
        <summary>
          {item.running ? <Loader2 className="spin" size={15} /> : <ToolIcon size={15} />}
          <strong title={item.name}>{item.name}</strong>
          <span>{item.deviceId === 'local' ? '本机' : '远端'}</span>
          {target && <code className="tool-command-preview" title={target}>{target}</code>}
          <small className={`tool-state-badge tone-${state.tone}`}>{state.label}</small>
          <ChevronDown size={13} />
        </summary>
        {expanded && (
          <>
            {item.args && <pre>{prettyArgs(item.args)}</pre>}
            {notices.length > 0 && <p className="tool-output-notice">{notices.join('\n')}</p>}
            {item.text && <pre className="tool-live-output">{item.text}</pre>}
            {item.result !== undefined && (
              <pre className="tool-result">{pretty(item.result)}</pre>
            )}
            {deleted && (
              <button
                type="button"
                className="operation-check"
                disabled={restoreDisabled}
                onClick={() => onRestoreDeleted(item.callId ?? item.id)}
              >
                恢复删除的文件
              </button>
            )}
            {result?.indeterminate === true &&
              (typeof result.operationId === 'string' && item.deviceId && item.deviceId !== 'local' && !item.name?.startsWith('mcp_') ? (
                <button
                  type="button"
                  className="operation-check"
                  onClick={() => onCheckOperation(item.id, String(result.operationId))}
                >
                  查询远端执行状态
                </button>
              ) : (
                <p className="uncertain-operation">
                  动作可能已发生；请重新观察实际状态后继续。
                </p>
              ))}
          </>
        )}
      </details>
    );
  }

  if (item.role === 'status') {
    return (
      <div className="activity-note">
        <Circle size={6} />
        <span>{item.text}</span>
      </div>
    );
  }

  return (
    <article data-activity-id={item.id} tabIndex={-1} className={`message ${item.role}`}>
      <div className="message-avatar" aria-hidden="true">
        {item.role === 'assistant' ? <Mark small /> : <UserRound size={16} />}
      </div>
      <div className="message-body">
        <div className="message-label">
          <h2>{item.role === 'assistant' ? 'Gemma' : '你'}</h2>
          {item.running && <span className="message-generating">正在生成</span>}
          {!item.running && item.text && <CopyButton text={item.text} />}
          {!item.running && item.seq !== undefined && item.text.trim() && (
            <button
              type="button"
              className="message-bookmark"
              aria-pressed={Boolean(item.bookmarked)}
              aria-label={item.bookmarked ? '取消收藏' : '收藏消息'}
              title={item.bookmarked ? '取消收藏' : '收藏消息'}
              onClick={() => onBookmark(item)}
            >
              <Bookmark size={13} fill={item.bookmarked ? 'currentColor' : 'none'} />
            </button>
          )}
        </div>
        {item.reasoning && (
          <details className="reasoning">
            <summary>思考过程</summary>
            <pre>{item.reasoning}</pre>
          </details>
        )}
        {item.images && item.images.length > 0 && (
          <div className="message-images">
            {item.images.map((label, index) => (
              <span key={`${label}-${index}`} className="message-image-pill">
                <ImageIcon size={12} />
                {label}
              </span>
            ))}
          </div>
        )}
        {item.text && <MessageMarkdown text={item.text} live={!!item.running} />}
        {item.running && !item.text && (
          <span className="typing" role="status" aria-label="正在输入">
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
    </article>
  );
});

export default ActivityCard;
