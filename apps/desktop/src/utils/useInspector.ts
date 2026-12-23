import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { api, desktop, pretty } from '../bridge';
import type { Config, Json, Notify } from '../types';
import { locateMatch, readSnapshot, type OpenFileState } from './editor';
import { parentDir } from './sessionEvents';
import { useDirectory, useToolResult } from './useToolResult';
import type { WorkBinding } from './useSessions';

export type Panel = 'files' | 'task' | 'diff' | 'desktop';
export type ComputerKind = 'desktop' | 'browser';
type Options = WorkBinding & {
  focusMode: boolean;
  sessionId?: string;
  permissions: Config['toolPermissions'];
  visibleBinding: RefObject<WorkBinding & { dirty: boolean }>;
  notify: Notify;
};
export type Inspector = ReturnType<typeof useInspector>;

export function useInspector({
  focusMode,
  workspace,
  deviceId,
  sessionId,
  permissions,
  visibleBinding,
  notify,
}: Options) {
  const scope = JSON.stringify([deviceId, workspace]);
  const [panel, setPanel] = useState<Panel>('files');
  const [preference, setPanelOpen] = useState<boolean | null>(null);
  const [roomy, setRoomy] = useState(() => window.innerWidth >= 1180);
  const panelOpen = preference ?? (!!workspace && roomy);
  const [file, setFile] = useState<OpenFileState | null>(null);
  const [fileText, setFileText] = useState('');
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const editorRevision = useRef(0);
  const savingRevision = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [computerKind, setComputerKind] = useState<ComputerKind>('desktop');
  const enabled = permissions[computerKind];
  const computer = useToolResult<{ image?: string; text: string }>(
    JSON.stringify([scope, computerKind, enabled]),
  );
  const diff = useToolResult<Json>(scope);
  const active = !focusMode && panelOpen && !!workspace && desktop;
  const directory = useDirectory(scope, sessionId, active && panel === 'files' && !file);
  const dirty = !!file && fileText !== file.text;
  visibleBinding.current = { workspace, deviceId, dirty };
  useLayoutEffect(() => {
    editorRevision.current++;
    savingRevision.current = null;
    setSaving(false);
    setFile(null);
    setFileText('');
    setPanel('files');
  }, [scope]);
  useEffect(() => {
    function resize() {
      setRoomy(old => window.innerWidth >= (old ? 1180 : 1220));
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const loadDiff = useCallback(
    () => diff.load(() => api('execute_tool', { sessionId, name: 'git_diff', args: {} })),
    [diff.load, sessionId],
  );
  useEffect(() => {
    if (active && panel === 'diff' && !diff.busy && (diff.stale || (!diff.data && !diff.error)))
      void loadDiff();
  }, [active, panel, diff.data, diff.busy, diff.error, diff.stale, loadDiff]);

  function observe(action: 'observe' | 'screenshot') {
    if (!active || !enabled || panel !== 'desktop') return;
    void computer.load(async () => {
      const result = await api('execute_tool', { sessionId, name: computerKind + '_' + action, args: {} });
      const parts = Array.isArray(result.content) ? (result.content as Json[]) : [];
      const picture = parts.find(p => p.type === 'image' && typeof p.data === 'string');
      const image = picture
        ? 'data:' + String(picture.mimeType || 'image/png') + ';base64,' + String(picture.data)
        : undefined;
      const text = pretty(
        parts.length
          ? { ...result, content: parts.map(p => (p.type === 'image' ? { ...p, data: '[图像已展示]' } : p)) }
          : result,
      );
      return { text, image };
    });
  }

  async function readFile(path: string, jump?: { line: number; query: string }) {
    if (visibleBinding.current.dirty || savingRevision.current !== null) {
      notify('请先保存文件或放弃修改，再打开搜索结果。');
      return;
    }
    const revision = ++editorRevision.current;
    try {
      const snapshot = await readSnapshot(path, sessionId);
      if (revision !== editorRevision.current) return;
      if (visibleBinding.current.dirty || savingRevision.current !== null) {
        notify('当前文件有未保存的修改，已保留编辑内容。');
        return;
      }
      const match = jump ? locateMatch(snapshot.text, jump) : undefined;
      if (jump && !match) notify('目标行已变化，请重新搜索确认位置。');
      if (jump) {
        const folder = parentDir(path) ?? '.';
        directory.reset(folder);
      }
      setPanel('files');
      setPanelOpen(true);
      setFile({ ...snapshot, match });
      setFileText(snapshot.text);
    } catch (error) {
      if (revision === editorRevision.current) notify(error);
    }
  }

  async function saveFile() {
    const revision = editorRevision.current;
    if (!file || file.text === fileText || savingRevision.current === revision) return;
    savingRevision.current = revision;
    setSaving(true);
    try {
      const content = file.crlf ? fileText.replace(/\n/g, '\r\n') : fileText;
      const result = await api('execute_tool', {
        sessionId: sessionId,
        name: 'file_write',
        args: { path: file.path, content, expected_sha256: file.hash },
      });
      if (revision !== editorRevision.current) return;
      directory.invalidate();
      diff.invalidate();
      if (typeof result.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(result.sha256)) {
        throw new Error('未收到保存后的版本校验值，请核对磁盘内容。');
      }
      // Advance only the saved baseline. The user may have continued typing.
      setFile({ ...file, text: fileText, hash: result.sha256, match: undefined });
      notify('文件已保存', 'success');
      return true;
    } catch (error) {
      if (revision === editorRevision.current) {
        const message = error instanceof Error ? error.message : String(error);
        notify(`${message}。草稿已保留，可点「对比磁盘」核对磁盘版本。`);
      }
    } finally {
      if (savingRevision.current === revision) {
        savingRevision.current = null;
        setSaving(false);
      }
    }
  }

  function onFileTextChange(next: string) {
    if (file?.match) setFile({ ...file, match: undefined });
    setFileText(next);
  }
  function onCloseFile() {
    editorRevision.current++;
    setFile(null);
    setFileText('');
  }
  function onReview(disk: OpenFileState, draft: string) {
    editorRevision.current++;
    setFile(disk);
    setFileText(draft);
    diff.invalidate();
    if (disk.text === draft) notify('编辑器已与磁盘同步', 'success');
    else notify('已采用草稿，尚未保存到磁盘');
  }
  const invalidate = useCallback(() => {
    directory.invalidate();
    diff.invalidate();
  }, [directory.invalidate, diff.invalidate]);
  return {
    panel,
    setPanel,
    panelOpen,
    setPanelOpen,
    workspace,
    sessionId,
    directory,
    dirty,
    file,
    fileText,
    saving,
    editorRef,
    readFile,
    saveFile,
    onReview,
    onFileTextChange,
    onCloseFile,
    diff,
    loadDiff,
    computer,
    computerKind,
    setComputerKind,
    enabled,
    observe,
    invalidate,
  };
}
