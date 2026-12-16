import { useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import WorkbenchDialog from './WorkbenchDialog';
import type { Session, Project } from '../types';

type Entry =
  | { session: Session; action: 'rename' | 'delete' }
  | { project: Project; action: 'rename' | 'remove' };
type Props = { entry: Entry; onClose: () => void; onConfirm: (value: string) => Promise<void> };

export default function EntryDialog({ entry, onClose, onConfirm }: Props) {
  const project = 'project' in entry;
  const original = project ? entry.project.name : entry.session.title;
  const [name, setName] = useState(original);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const destructive = entry.action !== 'rename';
  const heading = project
    ? destructive
      ? '移除项目'
      : '重命名项目'
    : destructive
      ? '删除会话'
      : '重命名会话';
  const confirm = destructive ? heading : project ? '保存名称' : '保存标题';
  const label = project ? '项目名称' : '会话标题';
  const blocked = busy || (!destructive && !name.trim());
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  async function submit() {
    if (blocked) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(name.trim());
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <WorkbenchDialog
      label={heading}
      className="project-dialog"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <header>
          <h2>{heading}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={project ? '关闭项目操作' : destructive ? '关闭会话删除确认' : '关闭会话重命名'}
            onClick={onClose}
            disabled={busy}
          >
            <X size={17} />
          </button>
        </header>
        <p className="project-dialog-path">{project ? entry.project.workspace : entry.session.workspace}</p>
        {destructive ? (
          <p className="project-dialog-note">
            {project
              ? '将“' +
                original +
                '”从项目列表移除。本地或远端文件、Git 仓库和历史会话都会保留，之后可以重新添加。'
              : '确定永久删除“' + original + '”吗？此会话的消息和操作记录将一并删除，无法撤销。'}
          </p>
        ) : (
          <>
            <label className="field">
              {label}
              <input
                ref={input}
                value={name}
                maxLength={project ? 100 : 120}
                aria-label={label}
                onChange={e => setName(e.target.value)}
              />
            </label>
            {project && <p className="project-dialog-note">更改列表中的显示名称，文件夹路径保持不变。</p>}
          </>
        )}
        {error && (
          <p className="project-dialog-error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button
            type="button"
            className="secondary-button"
            autoFocus={destructive}
            onClick={onClose}
            disabled={busy}
          >
            取消
          </button>
          <button
            type="submit"
            className={destructive ? 'secondary-button session-delete' : 'primary-button'}
            disabled={blocked}
          >
            {busy ? '正在处理…' : confirm}
          </button>
        </footer>
      </form>
    </WorkbenchDialog>
  );
}
