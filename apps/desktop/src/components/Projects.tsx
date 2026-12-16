import { useListMenu } from '../utils/useListMenu';
import { FolderOpen, Monitor, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import type { Project } from '../types';
import '../projects.css';

export function ProjectList({
  projects,
  workspace,
  deviceId,
  disabled,
  onOpen,
  onManage,
}: {
  projects: Project[];
  workspace: string;
  deviceId: string;
  disabled: boolean;
  onOpen: (project: Project) => void;
  onManage: (project: Project, action: 'rename' | 'remove') => void;
}) {
  const { menu, setMenu, root } = useListMenu();
  return (
    <div className="project-list" ref={root} aria-label="项目列表">
      {projects.map(project => (
        <div className="project-row" key={project.id}>
          <button
            className={`project-item ${workspace === project.workspace && deviceId === project.deviceId ? 'selected' : ''}`}
            disabled={disabled}
            title={project.workspace}
            onClick={() => {
              setMenu(null);
              onOpen(project);
            }}
          >
            <FolderOpen size={16} />
            <span>{project.name}</span>
            {project.deviceId !== 'local' && <Monitor size={12} />}
          </button>
          <button
            className="project-menu-button icon-button"
            aria-label={`管理项目 ${project.name}`}
            aria-expanded={menu === project.id}
            aria-haspopup="menu"
            onClick={() => setMenu(current => (current === project.id ? null : project.id))}
          >
            <MoreHorizontal size={15} />
          </button>
          {menu === project.id && (
            <div className="project-menu" role="menu" aria-label={`项目操作 ${project.name}`}>
              <button
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  onManage(project, 'rename');
                }}
              >
                <Pencil size={13} />
                重命名
              </button>
              <button
                role="menuitem"
                disabled={disabled}
                onClick={() => {
                  setMenu(null);
                  onManage(project, 'remove');
                }}
              >
                <Trash2 size={13} />
                移除项目
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
