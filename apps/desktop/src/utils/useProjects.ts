import { useState, type RefObject } from 'react';
import { api, choosePath } from '../bridge';
import type { Config, Project } from '../types';
import { sameProject, type Navigation, type WorkBinding } from './useSessions';

interface Props extends Navigation {
  config: Config;
  visibleBinding: RefObject<WorkBinding & { dirty: boolean }>;
  onConfig: (config: Config) => void;
  openDefaults: () => void;
  openDraft: () => void;
}
type Selection = { config: Config; projects: Project[] };

export function useProjects({
  config,
  visibleBinding,
  bindingBusyRef,
  hasActiveWork,
  notify,
  onConfig,
  openDefaults,
  openDraft,
}: Props) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);
  const [projectDialog, setProjectDialog] = useState<{
    project: Project;
    action: 'rename' | 'remove';
  } | null>(null);

  function commit(result: Selection) {
    onConfig(result.config);
    setProjects(result.projects);
  }

  // Opening a folder and switching to a recent project share the same binding lock.
  async function openProject(project?: Project) {
    if (hasActiveWork()) return notify('请先停止当前任务或终端命令，再切换项目');
    const binding = visibleBinding.current;
    if (!project && config.deviceId !== 'local') return openDefaults();
    if (binding.dirty && (!project || !sameProject(binding, project)))
      return notify('请先保存编辑内容，再切换项目');
    bindingBusyRef.current = true;
    setProjectBusy(true);
    try {
      const workspace = project?.workspace ?? (await choosePath(true));
      if (!workspace) return;
      const request = project ? { projectId: project.id } : { workspace, deviceId: 'local' };
      commit(await api<Selection>('open_project', request));
      openDraft();
    } catch (error) {
      notify(error);
    } finally {
      bindingBusyRef.current = false;
      setProjectBusy(false);
    }
  }

  async function manageProject(name: string) {
    if (!projectDialog) return;
    const { project, action } = projectDialog;
    const removed = action === 'remove';
    const active = sameProject(project, visibleBinding.current);
    if (removed && hasActiveWork()) throw new Error('请先停止当前任务或终端命令，再移除项目');
    if (removed && active && visibleBinding.current.dirty) throw new Error('请先保存编辑内容，再移除项目');
    const result = await api<Selection>(removed ? 'remove_project' : 'rename_project', {
      projectId: project.id,
      ...(removed ? {} : { name }),
    });
    commit(result);
    if (removed && active) openDraft();
    notify(removed ? '项目已从列表移除，文件和历史会话已保留' : '项目名称已更新', 'success');
  }
  return { projects, setProjects, projectBusy, projectDialog, setProjectDialog, openProject, manageProject };
}
