import { FolderOpen, FolderPlus, Keyboard, Plus, Search, Settings2 } from 'lucide-react';
import type { Project } from '../types';
import { IconButton, Mark } from './Mark';
import { ProjectList } from './Projects';
import SessionList, { type SessionProps } from './SessionList';

interface Props extends SessionProps {
  collapsed: boolean;
  inert: boolean;
  projects: Project[] | null;
  workspace: string;
  workspaceName: string;
  deviceId: string;
  shortcut: string;
  newTarget: string;
  onDefault?: () => void;
  onNewChat: () => void;
  onFind: () => void;
  onShortcuts: () => void;
  onSelectWorkspace: () => void;
  onOpenProject: (project: Project) => void;
  onManageProject: (project: Project, action: 'rename' | 'remove') => void;
  onOpenSettings: (tab: string) => void;
}

export default function Sidebar({
  collapsed,
  inert,
  projects,
  workspace,
  workspaceName,
  deviceId,
  shortcut,
  newTarget, onDefault, onNewChat,
  onFind,
  onShortcuts,
  onSelectWorkspace,
  onOpenProject,
  onManageProject,
  onOpenSettings,
  ...sessions
}: Props) {
  const hasProject = !!(workspace || projects?.length);
  return (
    <aside
      aria-label="项目与会话"
      className={`sidebar ${collapsed ? 'collapsed' : ''}`}
      inert={collapsed || inert || undefined}
      aria-hidden={collapsed || undefined}
    >
      <div className="traffic-space" data-tauri-drag-region />
      <div className="brand" data-tauri-drag-region>
        <Mark small />
        <span>harness</span>
      </div>
      <button type="button" className="new-chat" aria-label="新会话" title={newTarget ? "在 " + newTarget + " 新建会话" : "新会话"} onClick={onNewChat}>
        <Plus size={18} /> 新会话 {newTarget && <span className="target-name">· {newTarget}</span>} <kbd>{shortcut} N</kbd>
      </button>

      {onDefault && <button className="nav-item" onClick={onDefault}>回到默认项目</button>}
      <button type="button" className="nav-item" onClick={onFind} title="搜索会话标题、消息、收藏与项目代码">
        <Search size={16} />
        搜索与收藏<kbd>{shortcut} K</kbd>
      </button>
      {hasProject ? (
        <div className="sidebar-section">
          <span>项目</span>
          <IconButton label="打开项目" onClick={onSelectWorkspace}>
            <Plus size={16} />
          </IconButton>
        </div>
      ) : (
        <button type="button" className="nav-item" onClick={onSelectWorkspace}>
          <FolderPlus size={16} />打开项目
        </button>
      )}
      {projects !== null ? (
        <ProjectList
          projects={projects}
          workspace={workspace}
          deviceId={deviceId}
          disabled={sessions.busy}
          onOpen={onOpenProject}
          onManage={onManageProject}
        />
      ) : (
        workspace && (
          <div className="project-item selected">
            <FolderOpen size={17} />
            <span>{workspaceName}</span>
          </div>
        )
      )}
      {workspace && (
        <div className="workspace-path" title={workspace}>
          {workspace}
        </div>
      )}

      <SessionList {...sessions} />
      <div className="sidebar-bottom">
        <button type="button" className="nav-item settings-nav" onClick={() => onOpenSettings('models')}>
          <Settings2 size={16} /> 设置与连接 <kbd>{shortcut} ,</kbd>
        </button>
        <IconButton label="键盘快捷键" hint={shortcut + ' /'} onClick={onShortcuts}>
          <Keyboard size={17} />
        </IconButton>
      </div>
    </aside>
  );
}
