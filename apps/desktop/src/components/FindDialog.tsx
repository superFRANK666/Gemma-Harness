import { describeQuote } from '../utils/editor';
import WorkbenchDialog from './WorkbenchDialog';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileCode2,
  Loader2,
  MessagesSquare,
  MessageSquare,
  ShieldCheck,
  Search,
  X,
  ListFilter,
  Quote,
} from 'lucide-react';
import { api } from '../bridge';
import type { Session } from '../types';
import { basename } from '../utils/sessionEvents';

const tabs = {
  titles: { name: '会话标题', icon: ListFilter },
  messages: { name: '消息', icon: MessagesSquare },
  bookmarks: { name: '收藏', icon: Bookmark },
  code: { name: '项目代码', icon: FileCode2 },
};
export type FindMode = keyof typeof tabs;

type Scope = {
  workspace: string;
  deviceId: string;
  deviceName: string;
  workspaceName: string;
};
type MessageHit = {
  seq: number;
  sessionId: string;
  bookmarked: boolean;
  role: 'assistant' | 'user';
  createdAt: string;
  snippet: { prefix: string; matched: string; suffix: string };
};
type MessagePage = { items: MessageHit[]; nextBeforeSeq: number | null; scanned: number };
type CodeHit = { path: string; line: number; text: string; preview_only?: boolean };
type CodePage = {
  matches: CodeHit[];
  files_searched: number;
  files_skipped: number;
  complete: boolean;
  scan_limit_reached: boolean;
  match_limit_reached: boolean;
  skipped_details?: { path: string; reason: string }[];
};
type OpenMessage = (session: Session, seq?: number) => void;
type OpenFile = (path: string, match: { line: number; query: string }) => void;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Hint({ children, loading = false }: { children: React.ReactNode; loading?: boolean }) {
  return (
    <div role="status" className="find-hint">
      {loading ? <Loader2 size={19} className="spin" /> : <Search size={21} aria-hidden="true" />}
      {children}
    </div>
  );
}

function useMessageFilter() {
  const [query, setQuery] = useState('');
  const [role, setRole] = useState('');
  const [local, setLocal] = useState(false);
  const [cursors, setCursors] = useState<number[]>([]);
  return { query, setQuery, role, setRole, local, setLocal, cursors, setCursors };
}

function Titles({
  filter,
  sessions,
  scope,
  onOpen,
}: {
  filter: ReturnType<typeof useMessageFilter>;
  sessions: Session[];
  scope: Scope;
  onOpen: OpenMessage;
}) {
  const { query, setQuery, local, setLocal } = filter;
  const [limit, setLimit] = useState(60);
  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sessions.filter(
      s =>
        (!local || (s.workspace === scope.workspace && s.deviceId === scope.deviceId)) &&
        s.title.toLowerCase().includes(needle),
    );
  }, [sessions, scope.workspace, scope.deviceId, query, local]);
  return (
    <>
      <div className="find-field">
        <Search size={17} />
        <input
          type="search"
          aria-label="搜索会话标题"
          placeholder="按会话标题查找…"
          value={query}
          maxLength={200}
          onChange={e => {
            setQuery(e.target.value);
            setLimit(60);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits[0]) onOpen(hits[0]);
          }}
        />
      </div>
      <div className="find-options">
        <span role="status">{hits.length} 条会话</span>
        {scope.workspace && (
          <label title={scope.workspace}>
            <input type="checkbox" checked={local} onChange={e => setLocal(e.target.checked)} />
            <span>仅当前项目 · {scope.workspaceName} / {scope.deviceName}</span>
          </label>
        )}
      </div>
      <div className="find-results">
        {!hits.length && <Hint>{sessions.length ? '没有匹配的会话' : '新会话将在发送消息后出现在这里'}</Hint>}
        {hits.slice(0, limit).map(item => (
          <button type="button" className="find-row find-session" key={item.id} onClick={() => onOpen(item)}>
            <i aria-hidden="true">{item.modelReadOnly ? <ShieldCheck size={16} /> : <MessageSquare size={16} />}</i>
            <span className="find-meta">
              <strong title={item.title}>{item.title}</strong>
              <time>{item.updatedAt.slice(0, 10)}</time>
            </span>
            <span className="find-snippet" title={item.workspace}>
              {basename(item.workspace)} · {item.deviceId === 'local' ? '本机' : '远端'}
              {item.modelReadOnly ? ' · 模型只读' : ''}
            </span>
          </button>
        ))}
        {hits.length > limit && (
          <button type="button" className="task-more" onClick={() => setLimit(n => n + 60)}>
            显示更多会话
          </button>
        )}
      </div>
    </>
  );
}

function Library({
  bookmarksOnly,
  sessions,
  scope,
  onOpen,
  filter,
  onQuote,
}: {
  bookmarksOnly: boolean;
  sessions: Session[];
  scope: Scope;
  onOpen: OpenMessage;
  filter: ReturnType<typeof useMessageFilter>;
  onQuote?: (text: string) => void;
}) {
  const { query, setQuery, role, setRole, local, setLocal, cursors, setCursors } = filter;
  const [quoting, setQuoting] = useState(false);
  const pending = useRef<number | null>(null);
  useEffect(
    () => () => {
      pending.current = null;
    },
    [],
  );
  async function choose(session: Session, hit: MessageHit) {
    if (!onQuote) return onOpen(session, hit.seq);
    if (pending.current !== null) return;
    pending.current = hit.seq;
    setQuoting(true);
    try {
      const { text, truncated } = await api<{ text: string; truncated: boolean }>('message_quote', {
        sessionId: session.id,
        seq: hit.seq,
      });
      if (pending.current !== hit.seq) return;
      if (!text) throw new Error('未读取到消息正文');
      onQuote(
        describeQuote(
          '引用「' + session.title + '」 · ' + (hit.role === 'assistant' ? '模型' : '你'),
          text,
          false,
          truncated,
        ),
      );
    } catch (reason) {
      if (pending.current === hit.seq) setError(errorText(reason));
    } finally {
      pending.current = null;
      setQuoting(false);
    }
  }
  const [result, setResult] = useState<MessagePage | null>(null);
  const [error, setError] = useState('');
  const byId = useMemo(() => new Map(sessions.map(s => [s.id, s])), [sessions]);
  const { workspace, deviceId, workspaceName, deviceName } = scope;
  const beforeSeq = cursors.at(-1);
  const ready = !!query.trim() || bookmarksOnly;

  function reset() {
    setResult(null);
    setError('');
    setCursors([]);
  }

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = window.setTimeout(
      () => {
        void api<MessagePage>('search_messages', {
          query,
          bookmarksOnly,
          beforeSeq,
          role: role || undefined,
          project: local ? { workspace, deviceId } : undefined,
        })
          .then(page => {
            if (active) setResult(page);
          })
          .catch(reason => {
            if (active) setError(errorText(reason));
          });
      },
      beforeSeq || !query ? 0 : 220,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [ready, query, role, local, workspace, deviceId, bookmarksOnly, beforeSeq]);

  return (
    <>
      <div className="find-field">
        <Search size={17} />
        <input
          type="search"
          disabled={quoting}
          maxLength={200}
          aria-label="检索消息正文"
          value={query}
          placeholder={bookmarksOnly ? '在收藏中查找…' : '输入消息正文，不区分大小写…'}
          onChange={e => {
            reset();
            setQuery(e.target.value);
          }}
        />
      </div>
      <div className="find-options">
        <select
          aria-label="消息来源"
          value={role}
          onChange={e => {
            reset();
            setRole(e.target.value);
          }}
        >
          <option value="">全部发言</option>
          <option value="user">我的消息</option>
          <option value="assistant">模型回复</option>
        </select>
        {workspace && (
          <label title={workspace}>
            <input
              type="checkbox"
              checked={local}
              onChange={e => {
                reset();
                setLocal(e.target.checked);
              }}
            />
            <span>
              仅当前项目 · {workspaceName} / {deviceName}
            </span>
          </label>
        )}
      </div>
      {!ready ? (
        <Hint>检索本机保存的消息正文，不含推理过程、图片和工具输出。</Hint>
      ) : error ? (
        <Hint>{error}</Hint>
      ) : !result ? (
        <Hint loading>正在检索本机记录…</Hint>
      ) : (
        <>
          <div className="find-results" key={beforeSeq ?? 'first'}>
            {!result.items.length && (
              <Hint>
                {result.nextBeforeSeq
                  ? '本批没有匹配项，可继续查找更早的消息。'
                  : beforeSeq
                    ? '已查到最早的记录，本批没有匹配项。'
                    : bookmarksOnly && !query && !local && !role
                      ? '在消息右上角点击收藏图标，即可在这里查看。'
                      : '没有符合条件的消息'}
              </Hint>
            )}
            {result.items.map(hit => {
              const session = byId.get(hit.sessionId);
              return (
                <button
                  type="button"
                  key={hit.seq}
                  className="find-row"
                  disabled={!session || quoting}
                  onClick={() => session && void choose(session, hit)}
                >
                  <span className="find-meta">
                    {onQuote && <Quote size={12} />}
                    {hit.bookmarked && <Bookmark size={12} fill="currentColor" aria-label="已收藏" />}
                    <strong>{session?.title ?? '会话不可用'}</strong>
                    <span>{hit.role === 'assistant' ? '模型' : '你'}</span>
                    {session && (
                      <span title={session.workspace}>
                        {basename(session.workspace)} · {session.deviceId === 'local' ? '本机' : '远端'}
                      </span>
                    )}
                    <time>{hit.createdAt.slice(0, 10)}</time>
                  </span>
                  <span className="find-snippet">
                    {hit.snippet.prefix}
                    <mark>{hit.snippet.matched}</mark>
                    {hit.snippet.suffix}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="find-footer">
            <span role="status">
              第 {cursors.length + 1} 批 · {result.items.length} 条匹配
            </span>
            {!!cursors.length && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setCursors(cursors.slice(0, -1));
                }}
              >
                <ChevronLeft size={13} /> 上一批
              </button>
            )}
            {result.nextBeforeSeq !== null && (
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setCursors([...cursors, result.nextBeforeSeq!]);
                }}
              >
                继续查找 <ChevronRight size={13} />
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

function useCodeFilter() {
  const [query, setQuery] = useState('');
  const [glob, setGlob] = useState('');
  const [result, setResult] = useState<CodePage | null>(null);
  return { query, setQuery, glob, setGlob, result, setResult };
}
function CodeSearch({
  sessionId,
  scope,
  onOpen,
  filter,
}: {
  filter: ReturnType<typeof useCodeFilter>;
  sessionId?: string;
  scope: Scope;
  onOpen: OpenFile;
}) {
  const { query, setQuery, glob, setGlob, result, setResult } = filter;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const active = useRef<string | null>(null);
  const { workspace, workspaceName, deviceName } = scope;

  function cancel() {
    const operation = active.current;
    active.current = null;
    if (operation) void api('interrupt', { sessionId: operation }).catch(() => {});
  }
  useEffect(() => cancel, []);

  function reset() {
    cancel();
    setBusy(false);
    setError('');
    setCopied('');
    setResult(null);
  }

  async function search() {
    if (!workspace || !query.trim() || active.current) return;
    reset();
    const operationId = crypto.randomUUID();
    active.current = operationId;
    setBusy(true);
    try {
      const response = await api<CodePage>('execute_tool', {
        sessionId,
        operationId,
        name: 'file_search',
        args: { path: '.', query, glob: glob.trim() || undefined, limit: 100 },
      });
      if (active.current !== operationId) return;
      if (
        !Array.isArray(response?.matches) ||
        response.matches.length > 100 ||
        !response.matches.every(
          hit =>
            hit &&
            typeof hit.path === 'string' &&
            typeof hit.text === 'string' &&
            Number.isSafeInteger(hit.line) &&
            hit.line > 0,
        ) ||
        typeof response.complete !== 'boolean' ||
        !Number.isSafeInteger(response.files_searched) ||
        (response.skipped_details != null &&
          (!Array.isArray(response.skipped_details) ||
            !response.skipped_details.every(
              item =>
                item &&
                typeof item.reason === 'string' &&
                (item.path == null || typeof item.path === 'string'),
            )))
      ) {
        throw new Error('未收到有效搜索结果，请检查执行设备连接。');
      }
      setResult(response);
    } catch (reason) {
      if (active.current === operationId) setError(errorText(reason));
    } finally {
      if (active.current === operationId) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  async function copyLocation(location: string) {
    try {
      await navigator.clipboard.writeText(location);
      setCopied(location);
    } catch {
      setCopied('无法写入剪贴板');
    }
  }

  return (
    <>
      <form
        onSubmit={e => {
          e.preventDefault();
          void search();
        }}
      >
        <div className="find-field">
          <Search size={17} />
          <input
            type="search"
            maxLength={120}
            aria-label="项目代码关键词"
            value={query}
            placeholder="按原文查找，区分大小写…"
            onChange={e => {
              reset();
              setQuery(e.target.value);
            }}
          />
          {busy ? (
            <button
              key="cancel"
              type="button"
              onClick={e => {
                e.preventDefault();
                reset();
              }}
            >
              取消搜索
            </button>
          ) : (
            <button type="submit" disabled={!workspace || !query.trim()}>
              查找 <ArrowRight size={14} />
            </button>
          )}
        </div>
        <div className="find-options">
          <span title={workspace}>{workspace ? `${workspaceName} / ${deviceName}` : '未选择项目'}</span>
          <input
            value={glob}
            maxLength={180}
            aria-label="文件匹配模式"
            placeholder="文件筛选，例如 **/*.ts"
            onChange={e => {
              reset();
              setGlob(e.target.value);
            }}
          />
        </div>
      </form>
      {!workspace ? (
        <Hint>请先在工作台选择项目目录。</Hint>
      ) : busy ? (
        <Hint loading>正在搜索项目文件…</Hint>
      ) : error ? (
        <Hint>{error}</Hint>
      ) : !result ? (
        <Hint>按回车搜索磁盘上的文件。打开结果后，可将选区引用到草稿。</Hint>
      ) : (
        <>
          <div className="find-results">
            {!result.complete && (
              <details className="find-incomplete">
                <summary>
                  检索不完整{result.match_limit_reached && ' · 已达匹配上限'}
                  {result.scan_limit_reached && ' · 已达扫描上限'}
                  {!!result.files_skipped && ` · 跳过 ${result.files_skipped} 个文件`}
                </summary>
                <p>请缩小文件范围，或核对未能完整搜索的文件。</p>
                {result.skipped_details?.map((item, index) => (
                  <div key={index}>
                    {item.path} · {item.reason}
                  </div>
                ))}
              </details>
            )}
            {!result.matches.length && (
              <Hint>{result.complete ? '在搜索范围内没有匹配行' : '在已检索的内容中未找到匹配行'}</Hint>
            )}
            {result.matches.map(hit => {
              const location = `${hit.path}:${hit.line}`;
              const index = hit.text.indexOf(query);
              return (
                <div className="find-code-row" key={location}>
                  <button
                    type="button"
                    className="find-row"
                    onClick={() =>
                      hit.preview_only
                        ? void copyLocation(location)
                        : onOpen(hit.path, { line: hit.line, query })
                    }
                  >
                    <span className="find-meta">
                      <FileCode2 size={13} />
                      <strong title={location}>{location}</strong>
                      {hit.preview_only && <span>大文件 · 点击复制位置</span>}
                    </span>
                    <code className="find-snippet">
                      {index < 0 ? (
                        hit.text
                      ) : (
                        <>
                          {hit.text.slice(0, index)}
                          <mark>{query}</mark>
                          {hit.text.slice(index + query.length)}
                        </>
                      )}
                    </code>
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    title="复制位置"
                    aria-label={`复制位置 ${location}`}
                    onClick={() => void copyLocation(location)}
                  >
                    <Copy size={13} />
                  </button>
                </div>
              );
            })}
          </div>
          <div className="find-footer" role="status">
            <span>
              已检索 {result.files_searched} 个文件 · {result.matches.length} 行匹配
            </span>
            {copied && <span>{copied === '无法写入剪贴板' ? copied : '已复制位置'}</span>}
          </div>
        </>
      )}
      {workspace && (
        <p className="find-scope">
          忽略 .git、node_modules、target、.venv、dist 和符号链接，最多显示 100 行。
        </p>
      )}
    </>
  );
}

function navigateResults(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  const root = event.currentTarget;
  const search = root.querySelector<HTMLInputElement>('input[type=search]:enabled');
  const from = event.target;
  if (!search || (from !== search && !(from instanceof HTMLButtonElement && from.matches('.find-row')))) return;
  const rows = Array.from(root.querySelectorAll<HTMLButtonElement>('.find-row:enabled'));
  if (!rows.length) return;
  const items = [search, ...rows];
  const direction = event.key === 'ArrowDown' ? 1 : -1;
  const current = items.findIndex(item => item === from);
  const next = (current + direction + items.length) % items.length;
  event.preventDefault();
  items[next].focus({ preventScroll: true });
  items[next].scrollIntoView({ block: 'nearest' });
}

export default function FindDialog({
  suspended,
  initialMode,
  unsaved, onSaveFile, onEdit,
  scope,
  sessions,
  sessionId,
  onOpenFile,
  onOpenMessage,
  onClose,
  onQuote,
}: {
  suspended: boolean;
  initialMode: FindMode;
  unsaved?: string;
  onSaveFile: () => Promise<boolean | undefined>;
  onEdit: () => void;
  onQuote?: (text: string) => void;
  scope: Scope;
  sessions: Session[];
  sessionId?: string;
  onOpenFile: OpenFile;
  onOpenMessage: OpenMessage;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState(initialMode);
  const [pending, setPending] = useState<{ go: () => void; target: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  function guard(target: string, go: () => void, blocked = !!unsaved) {
    if (!blocked) return go();
    setSaveFailed(false);
    setPending({ target, go });
  }
  const openMessage: OpenMessage = (session, seq) => guard(session.title, () => onOpenMessage(session, seq),
    !!unsaved && (scope.workspace !== session.workspace || scope.deviceId !== session.deviceId));
  useEffect(() => {
    if (saving && !unsaved && pending) pending.go();
  }, [saving, unsaved, pending]);
  const filters = {
    titles: useMessageFilter(),
    messages: useMessageFilter(),
    bookmarks: useMessageFilter(),
    code: useCodeFilter(),
  };
  const modes: FindMode[] = onQuote ? ['messages', 'bookmarks'] : (Object.keys(tabs) as FindMode[]);
  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLInputElement>('input[type=search]')?.focus();
  }, [mode, suspended]);
  if (suspended) return null;
  return (
    <WorkbenchDialog
      label={onQuote ? '引用历史消息' : '搜索与收藏'}
      className="find-dialog"
      onClose={pending ? () => setPending(null) : onClose}
    >
      {pending && <div className="search-block" role="alert">
        <strong>{unsaved} 有未保存的修改</strong>
        <p>保存后打开「{pending.target}」</p>
        {saveFailed && <p>未能保存，请返回编辑器检查磁盘版本。搜索和草稿已保留。</p>}
        <button autoFocus disabled={saving} onClick={async () => {
          setSaving(true);
          const success = await onSaveFile();
          if (!success) { setSaving(false); setSaveFailed(true); }
        }}>保存后继续</button>
        <button disabled={saving} onClick={() => { setPending(null); onEdit(); }}>返回编辑</button>
        <button disabled={saving} onClick={() => setPending(null)}>取消跳转</button>
      </div>}
      <div
        inert={!!pending}
        ref={ref}
        className="find-inner"
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.defaultPrevented) return;
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else navigateResults(e);
        }}
      >
        <div className="find-tabs" role="group" aria-label="查找范围">
          {modes.map(key => {
            const { name, icon: Icon } = tabs[key];
            return (
              <button type="button" aria-pressed={key === mode} key={key} onClick={() => setMode(key)}>
                <Icon size={15} />
                {name}
              </button>
            );
          })}
          <button type="button" className="icon-button" aria-label="关闭搜索" onClick={onClose}>
            <X size={17} />
          </button>
        </div>
        {onQuote && (
          <p className="quote-hint">点击一条结果，将正文插入当前草稿。长消息最多引用前 8000 个字符。</p>
        )}
        {mode === 'titles' ? (
          <Titles filter={filters.titles} scope={scope} sessions={sessions} onOpen={openMessage} />
        ) : mode === 'code' ? (
          <CodeSearch sessionId={sessionId} scope={scope} onOpen={(path, match) => guard(path, () => onOpenFile(path, match))} filter={filters.code} />
        ) : (
          <Library
            key={mode}
            bookmarksOnly={mode === 'bookmarks'}
            scope={scope}
            sessions={sessions}
            onOpen={openMessage}
            filter={filters[mode]}
            onQuote={onQuote}
          />
        )}
        <div className="find-keys" aria-hidden="true">
          <kbd>↑</kbd><kbd>↓</kbd>选择
          <kbd>Enter</kbd>{onQuote ? '引用' : '确认'}
          <kbd>Esc</kbd>关闭
        </div>
      </div>
    </WorkbenchDialog>
  );
}
