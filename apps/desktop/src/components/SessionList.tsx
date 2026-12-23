import { useState } from 'react';
import {
  MessageSquare,
  Download,
  Loader2,
  Monitor,
  MoreHorizontal,
  Pencil,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { Session } from '../types';
import type { SessionAction } from '../utils/useSessions';
import { useListMenu } from '../utils/useListMenu';
const PAGE_SIZE = 60;
export interface SessionProps {
  sessions: Session[];
  current: Session | null;
  runningChats: ReadonlySet<string>;
  busy: boolean;
  onOpenSession: (session: Session) => void;
  onManageSession: (session: Session, action: SessionAction) => void;
  onExportSession: (session: Session) => void;
}
export default function SessionList({
  sessions,
  current,
  runningChats,
  busy,
  onOpenSession,
  onManageSession,
  onExportSession,
}: SessionProps) {
  const { menu: sessionMenu, setMenu: setSessionMenu, root: sessionRootRef, navigate } = useListMenu();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const visible = sessions.slice(0, limit);
  if (current && !visible.some(item => item.id === current.id)) visible.unshift(current);
  const titles = new Set<string>();
  const repeated = new Set<string>();
  for (const item of visible) {
    if (titles.has(item.title)) repeated.add(item.title);
    titles.add(item.title);
  }
  return (
    <>
      {sessions.length > 0 && (
        <div className="sidebar-section sessions-heading">
          <span>最近会话</span>
          <span className="sidebar-count" title={'共 ' + sessions.length + ' 条会话'}>{sessions.length}</span>
        </div>
      )}
      <div className="session-list" ref={sessionRootRef}>
        {visible.map(session => (
          <div className="session-row" key={session.id} onKeyDown={event => navigate(event, session.id)}>
            <button
              type="button"
              className={`session-item ${current?.id === session.id ? 'selected' : ''}`}
              aria-label={session.title}
              title={[session.title, session.workspace, session.deviceId, session.updatedAt.slice(0, 10)].join(' · ')}
              aria-current={current?.id === session.id || undefined}
              aria-description={
                runningChats.has(session.id) ? '会话运行中' : session.modelReadOnly ? '模型只读' : undefined
              }
              onClick={() => {
                setSessionMenu(null);
                onOpenSession(session);
              }}
            >
              {runningChats.has(session.id) ? (
                <Loader2 size={12} className="spin" aria-hidden="true" />
              ) : (
                <MessageSquare size={14} aria-hidden="true" />
              )}
              <span>{session.title}
                {(repeated.has(session.title) || session.deviceId !== 'local') &&
                  <small className="session-origin">{session.workspace.split(/[\\/]/).slice(-2).join('/')} · {session.deviceId === 'local' ? '本机' : session.deviceId}</small>}
              </span>
              {session.modelReadOnly && (
                <ShieldCheck size={13} aria-hidden="true" className="session-readonly" />
              )}
              {session.deviceId !== 'local' && <Monitor size={12} aria-hidden="true" />}
            </button>
            <button
              type="button"
              className="session-menu-button icon-button"
              aria-label="会话操作"
              title={`管理会话 ${session.title}`}
              aria-expanded={sessionMenu === session.id}
              aria-haspopup="menu"
              onClick={() => setSessionMenu(curr => (curr === session.id ? null : session.id))}
            >
              <MoreHorizontal size={14} />
            </button>
            {sessionMenu === session.id && (
              <div className="project-menu session-menu" data-menu role="menu" aria-label={`会话操作 ${session.title}`}>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSessionMenu(null);
                    onManageSession(session, 'rename');
                  }}
                >
                  <Pencil size={13} />
                  重命名
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setSessionMenu(null);
                    onExportSession(session);
                  }}
                >
                  <Download size={13} />
                  导出 JSON
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="session-delete"
                  disabled={busy}
                  title={busy ? '请等待当前操作结束后再删除会话' : undefined}
                  onClick={() => {
                    setSessionMenu(null);
                    onManageSession(session, 'delete');
                  }}
                >
                  <Trash2 size={13} />
                  删除
                </button>
              </div>
            )}
          </div>
        ))}
        {sessions.length > limit && (
          <button
            type="button"
            className="nav-item session-more"
            onClick={() => setLimit(count => count + PAGE_SIZE)}
          >
            显示更多会话
          </button>
        )}
      </div>
    </>
  );
}
