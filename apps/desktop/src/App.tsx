import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronRight, LockKeyhole, ShieldCheck, Menu, Monitor, PanelRightClose, Unplug, Loader2, HardDrive, ChevronDown, Terminal, X } from 'lucide-react';
import { api, choosePath, desktop, pretty, stream, streamTool } from './bridge';
import { defaultConfig } from './types';
import type { Activity, Config, ImageAttachment, Json, Project, Session, Snapshot } from './types';
import { applyAppearance } from './appearance';
import ActivityCard from './components/ActivityCard';
import Composer from './components/Composer';
import FindDialog, { type FindMode } from './components/FindDialog';
import { DIRECTORY_PAGE_SIZE, locateMatch, readSnapshot, type OpenFileState } from './utils/editor';
import { useHistoryWindow } from './utils/useHistoryWindow';
import InspectorPanel from './components/InspectorPanel';
import { IconButton } from './components/Mark';
import PerformancePanel, { initialUsage } from './components/PerformancePanel';
import { ProjectDialog } from './components/Projects';
import Settings from './components/Settings';
import Sidebar, { SessionDialog, type SessionAction } from './components/Sidebar';
import TerminalPanel from './components/TerminalPanel';
import UpdateControl, { useAppUpdates } from './components/UpdateControl';
import WelcomeView from './components/WelcomeView';
import {
  applyConversationEvent,
  emptyActivities,
  emptyConversation,
  releaseConversationHistory,
} from './utils/conversation';
import type { Conversation } from './utils/conversation';
import {
  boundedTerminal,
  basename,
  parentDir,
  buildActivitiesFromEvents,
  LIVE_TRUNCATION_NOTICE,
  terminalResultNotices,
} from './utils/sessionEvents';

const withoutAppearance = (config: Config) => {
  const copy = { ...config };
  delete copy.appearance;
  return JSON.stringify(copy);
};

type RunningTurn = {
  sessionId?: string;
  started: boolean;
  completed: boolean;
  stopRequested: boolean;
};

export default function App() {
  const [config, setConfig] = useState<Config>(structuredClone(defaultConfig));
  const [sessions, setSessions] = useState<Session[]>([]);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [projectDialog, setProjectDialog] = useState<{
    project: Project;
    action: 'rename' | 'remove';
  } | null>(null);
  const [sessionDialog, setSessionDialog] = useState<{
    session: Session;
    action: SessionAction;
  } | null>(null);
  const [conversations, setConversations] = useState(() => {
    const draft: string = crypto.randomUUID();
    return { selected: draft, draft, chats: new Map<string, Conversation>() };
  });
  const chatKey = conversations.selected;
  const chat = conversations.chats.get(chatKey) ?? emptyConversation;
  const { session: current, input, attachments, running, status, terminal, command } = chat;
  const { metrics, queueSince, queueWaitMs, compaction } = chat;
  const activities = chat.activities ?? emptyActivities;
  const modelReadOnly = current?.modelReadOnly ?? chat.modelReadOnly;
  const runningChats = new Set<string>();
  for (const [key, view] of conversations.chats) {
    if (view.running) runningChats.add(key);
  }
  const anyRunning = runningChats.size > 0;
  const [settings, setSettings] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [panel, setPanel] = useState('files');
  const [panelOpen, setPanelOpen] = useState(true);
  const [currentDir, setCurrentDir] = useState('.');
  const [files, setFiles] = useState<Json | null>(null);
  const [file, setFile] = useState<OpenFileState | null>(null);
  const [fileText, setFileText] = useState('');
  const [diffResult, setDiffResult] = useState<Json | null>(null);
  const [inspection, setInspection] = useState('');
  const [inspecting, setInspecting] = useState(false);
  const [computerKind, setComputerKind] = useState('desktop');
  const [previewImage, setPreviewImage] = useState('');
  const [performanceOpen, setPerformanceOpen] = useState(false);
  const history = useHistoryWindow(activities, chatKey);
  const { latest } = history;
  const [findMode, setFindMode] = useState<FindMode | null>(null);
  const bookmarkWrites = useRef(new Set<number>());
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalBusy, setTerminalBusy] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const [terminalOperation, setTerminalOperation] = useState('');
  const [filter, setFilter] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const shortcut = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl';

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const inspectionRevision = useRef(0);
  const editorRevision = useRef(0);
  const savingRevision = useRef<number | null>(null);
  const [saving, setSaving] = useState(false);
  const turns = useRef(new Map<string, RunningTurn>());
  const bindingBusyRef = useRef(false);
  const navigationRevision = useRef(0);
  const sessionListRevision = useRef(0);
  const settingsDirtyRef = useRef(true);
  const recordSettingsDirty = useCallback((dirty: boolean) => {
    settingsDirtyRef.current = dirty;
  }, []);

  const hasActiveWork = useCallback(() => bindingBusyRef.current || turns.current.size > 0, []);

  const configRef = useRef(config);
  configRef.current = config;

  const connection = config.connections.find(
    c => c.id === (current?.connectionId || config.selectedConnectionId),
  );
  const modelId = connection?.model?.trim() || '';
  const workspace = current?.workspace || config.workspace;
  const deviceId = current?.deviceId || config.deviceId;
  const usage = chat.usage ?? initialUsage(connection?.contextLength || 8192);
  const visibleBinding = useRef({ workspace, deviceId, dirty: false });
  visibleBinding.current = { workspace, deviceId, dirty: !!file && fileText !== file.text };
  const deviceName =
    deviceId === 'local'
      ? '本机'
      : config.devices.find(d => d.id === deviceId)?.name || '远端';
  const workspaceName =
    projects?.find(p => p.workspace === workspace && p.deviceId === deviceId)?.name ||
    basename(workspace);

  useLayoutEffect(() => {
    if (!settings) return applyAppearance(config.appearance);
  }, [config.appearance, settings]);

  const notify = useCallback(
    (error: unknown) => setToast(error instanceof Error ? error.message : String(error)),
    [],
  );

  const updateConversation = useCallback((key: string, update: (view: Conversation) => Conversation) => {
    setConversations(state => {
      const stored = state.chats.get(key);
      if (!stored && key !== state.selected && key !== state.draft) return state;
      const previous = stored ?? emptyConversation;
      const next = update(previous);
      if (previous === next) return state;
      return { ...state, chats: new Map(state.chats).set(key, next) };
    });
  }, []);

  const selectConversation = useCallback((key: string, activityCount = 0, restored?: Partial<Conversation>) => {
    navigationRevision.current += 1;
    latest(activityCount);
    setConversations(state => {
      const chats = new Map(state.chats);
      if (state.selected !== key && state.selected !== state.draft) {
        releaseConversationHistory(chats, state.selected);
      }
      if (restored) chats.set(key, { ...(chats.get(key) ?? emptyConversation), ...restored });
      return { ...state, selected: key, chats };
    });
  }, [latest]);

  useLayoutEffect(() => {
    inspectionRevision.current += 1;
    editorRevision.current += 1;
    savingRevision.current = null;
    setSaving(false);
    setCurrentDir('.');
    setFiles(null);
    setFile(null);
    setFileText('');
    setDiffResult(null);
    setInspection('');
    setPreviewImage('');
    setPanel('files');
    setInspecting(false);
  }, [workspace, deviceId]);

  async function refresh(sessionsOnly = false) {
    if (!desktop) return;
    const revision = ++sessionListRevision.current;
    try {
      const snapshot = await api<Snapshot>('snapshot');
      if (revision === sessionListRevision.current) setSessions(snapshot.sessions);
      if (!sessionsOnly) {
        setConfig(snapshot.config);
        setProjects(snapshot.projects ?? null);
      }
    } catch (error) {
      notify(error);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const startNewChat = useCallback(() => {
    if (bindingBusyRef.current) {
      notify('请先停止当前任务或终端命令，再新建会话');
      return;
    }
    const latestConfig = configRef.current;
    const binding = visibleBinding.current;
    if (binding.dirty && (binding.workspace !== latestConfig.workspace || binding.deviceId !== latestConfig.deviceId)) {
      notify('请先保存编辑内容，再新建会话');
      return;
    }
    selectConversation(conversations.draft);
    inputRef.current?.focus();
  }, [conversations.draft, notify, selectConversation]);

  const toggleSearch = useCallback(() => {
    setSidebarOpen(true);
    setSearchOpen(open => {
      if (open) setFilter('');
      return !open;
    });
  }, []);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (settings || projectDialog || sessionDialog || updateInstalling || event.isComposing || document.querySelector('dialog[open]')) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && (key === 'k' || key === 'f')) {
        event.preventDefault();
        setFindMode(key === 'k' ? 'messages' : 'code');
      } else if (key === 'n') {
        event.preventDefault();
        startNewChat();
      } else if (key === 'k') {
        event.preventDefault();
        toggleSearch();
      } else if (key === 'b') {
        event.preventDefault();
        setSidebarOpen(v => !v);
      } else if (event.key === ',') {
        event.preventDefault();
        setSettings('models');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [settings, projectDialog, sessionDialog, startNewChat, toggleSearch, updateInstalling]);

  function applyProjectSelection(result: { config: Config; projects: Project[] }) {
    setConfig(result.config);
    setProjects(result.projects);
    selectConversation(conversations.draft);
    setFiles(null);
    setDiffResult(null);
  }

  async function selectWorkspace() {
    if (hasActiveWork()) {
      notify('请先停止当前任务或终端命令，再切换项目');
      return;
    }
    if (file && fileText !== file.text) {
      notify('请先保存编辑内容，再切换项目');
      return;
    }
    bindingBusyRef.current = true;
    setProjectBusy(true);
    try {
      let selected: string | null;
      if (configRef.current.deviceId === 'local') selected = await choosePath(true);
      else {
        setSettings('devices');
        return;
      }
      if (selected) {
        const result = await api<{ config: Config; projects: Project[] }>(
          'open_project',
          { workspace: selected, deviceId: 'local' },
        );
        applyProjectSelection(result);
      }
    } catch (error) {
      notify(error);
    } finally {
      bindingBusyRef.current = false;
      setProjectBusy(false);
    }
  }

  async function openProject(project: Project) {
    if (hasActiveWork()) {
      notify('请先停止当前任务或终端命令，再切换项目');
      return;
    }
    if (
      file &&
      fileText !== file.text &&
      (project.workspace !== workspace || project.deviceId !== deviceId)
    ) {
      notify('请先保存编辑内容，再切换项目');
      return;
    }
    bindingBusyRef.current = true;
    setProjectBusy(true);
    try {
      applyProjectSelection(
        await api<{ config: Config; projects: Project[] }>('open_project', {
          projectId: project.id,
        }),
      );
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
    if (action === 'remove' && hasActiveWork()) {
      throw new Error('请先停止当前任务或终端命令，再移除项目');
    }
    if (
      action === 'remove' &&
      project.workspace === workspace &&
      project.deviceId === deviceId &&
      file &&
      fileText !== file.text
    ) {
      throw new Error('请先保存编辑内容，再移除项目');
    }
    const result = await api<{ config: Config; projects: Project[] }>(
      action === 'rename' ? 'rename_project' : 'remove_project',
      { projectId: project.id, ...(action === 'rename' ? { name } : {}) },
    );
    setConfig(result.config);
    setProjects(result.projects);
    if (
      action === 'remove' &&
      project.workspace === workspace &&
      project.deviceId === deviceId
    ) {
      selectConversation(conversations.draft);
      setFiles(null);
      setDiffResult(null);
    }
    notify(
      action === 'rename'
        ? '项目名称已更新'
        : '项目已从列表移除，文件和历史会话已保留',
    );
  }

  const toggleBookmark = useCallback(async (item: Activity) => {
    const { seq } = item;
    if (!seq || bookmarkWrites.current.has(seq)) return;
    bookmarkWrites.current.add(seq);
    const bookmarked = !item.bookmarked;
    try {
      await api('set_message_bookmark', { sessionId: chatKey, seq, bookmarked });
      updateConversation(chatKey, view => !view.activities ? view : ({
        ...view, activities: view.activities.map(entry => entry.seq === seq ? { ...entry, bookmarked } : entry),
      }));
    } catch (error) {
      notify(error);
    } finally {
      bookmarkWrites.current.delete(seq);
    }
  }, [chatKey, notify, updateConversation]);

  async function openSession(session: Session, seq?: number) {
    function reveal(list: Activity[]) {
      if (seq === undefined) return;
      const target = list.find(item => item.seq === seq);
      if (target) history.jump(list, target);
      else notify('暂时无法定位此消息，请重新打开会话后再试。');
    }
    if (chatKey === session.id) {
      navigationRevision.current += 1;
      reveal(activities);
      return;
    }
    if (bindingBusyRef.current) {
      notify('请等待当前操作完成后再切换会话');
      return;
    }
    const revision = ++navigationRevision.current;
    const needsSave = () => {
      const binding = visibleBinding.current;
      return binding.dirty && (session.workspace !== binding.workspace || session.deviceId !== binding.deviceId);
    };
    if (needsSave()) {
      notify('请先保存编辑内容，再切换会话');
      return;
    }
    const cached = conversations.chats.get(session.id);
    if (cached?.activities) {
      selectConversation(session.id, cached.activities.length);
      reveal(cached.activities);
      return;
    }
    try {
      const result = await api<{ session?: Session; events: { kind: string; payload: Json }[] }>(
        'load_session',
        { sessionId: session.id },
      );
      if (revision !== navigationRevision.current || bindingBusyRef.current) return;
      if (needsSave()) {
        notify('请先保存编辑内容，再切换会话');
        return;
      }
      const selected = configRef.current.connections.find(c => c.id === session.connectionId);
      const restored = buildActivitiesFromEvents(result.events, selected?.contextLength || 8192);
      selectConversation(session.id, restored.list.length, {
        session: result.session ?? session,
        activities: restored.list,
        usage: restored.usage,
        metrics: restored.metrics,
        queueWaitMs: restored.waitMs,
        compaction: restored.compaction,
        checkpoint: restored.checkpoint,
      });
      reveal(restored.list);
    } catch (error) {
      if (revision === navigationRevision.current) notify(error);
    }
  }

  async function manageSession(title: string) {
    if (!sessionDialog) return;
    const { session, action } = sessionDialog;
    if (action === 'delete') {
      if (hasActiveWork()) throw new Error('请等待当前操作结束后再删除会话');
      const deletingCurrent = current?.id === session.id;
      if (
        deletingCurrent && file && fileText !== file.text &&
        (workspace !== config.workspace || deviceId !== config.deviceId)
      ) {
        throw new Error('请先保存编辑中的文件，再删除当前会话');
      }
      navigationRevision.current += 1;
      await api('delete_session', { sessionId: session.id });
      sessionListRevision.current += 1;
      setSessions(old => old.filter(s => s.id !== session.id));
      setConversations(state => {
        const chats = new Map(state.chats);
        chats.delete(session.id);
        return { ...state, chats };
      });
      if (deletingCurrent) startNewChat();
      notify('会话已删除');
      return;
    }
    await api('rename_session', { sessionId: session.id, title });
    sessionListRevision.current += 1;
    setSessions(old => old.map(s => (s.id === session.id ? { ...s, title } : s)));
    updateConversation(session.id, view => view.session ? { ...view, session: { ...view.session, title } } : view);
    notify('会话标题已更新');
  }

  async function exportSession(session: Session) {
    try {
      const data = await api<{ session: Session; events: Json[] }>('export_session', {
        sessionId: session.id,
      });
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `harness-session-${session.id.slice(0, 8)}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notify('会话记录已导出');
    } catch (error) {
      notify(error);
    }
  }

  const checkOperation = useCallback(
    (itemId: string, operationId: string) => {
      void api('remote_operation_status', { sessionId: current?.id, operationId })
        .then(result =>
          updateConversation(chatKey, view => view.activities ? {
            ...view,
            activities: view.activities.map(item =>
              item.id === itemId
                ? {
                    ...item,
                    result: {
                      ...result,
                      indeterminate:
                        result.state === 'indeterminate' ||
                        result.state === 'dispatching' ||
                        result.state === 'accepted',
                    },
                  }
                : item,
            ),
          } : view),
        )
        .catch(notify);
    },
    [chatKey, current?.id, notify, updateConversation],
  );

  const restoreDeleted = useCallback(
    (callId: string) => {
      if (!current?.id || hasActiveWork()) return;
      bindingBusyRef.current = true;
      setRestoreBusy(true);
      void api('restore_deleted_file', { sessionId: current.id, callId })
        .then(result => {
          if (result.restored !== true) {
            throw new Error('没有收到恢复成功的结果，请检查文件状态');
          }
          setFiles(null);
          updateConversation(chatKey, view => ({
            ...view,
            activities: [...(view.activities ?? emptyActivities), {
              id: crypto.randomUUID(),
              role: 'status',
              text: `已恢复 ${String(result.path || '')}`,
            }],
          }));
          if (result.historyWarning) notify(result.historyWarning);
        })
        .catch(notify)
        .finally(() => {
          bindingBusyRef.current = false;
          setRestoreBusy(false);
        });
    },
    [chatKey, current?.id, hasActiveWork, notify, updateConversation],
  );

  async function addImages(chosenFiles: File[]) {
    if (!chosenFiles.length) return;
    if (
      attachments.length + chosenFiles.length > 2 ||
      attachments.reduce((n, f) => n + f.size, 0) +
        chosenFiles.reduce((n, f) => n + f.size, 0) >
        8 * 1024 * 1024 ||
      chosenFiles.some(f => !['image/png', 'image/jpeg'].includes(f.type))
    ) {
      notify('最多选择两张 PNG/JPEG 图片，总大小不超过 8 MiB。');
      return;
    }
    try {
      const added = await Promise.all(
        chosenFiles.map(
          item =>
            new Promise<ImageAttachment>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () =>
                typeof reader.result === 'string'
                  ? resolve({ name: item.name, size: item.size, dataUrl: reader.result })
                  : reject(new Error('无法读取图片'));
              reader.onerror = () => reject(new Error('无法读取图片'));
              reader.readAsDataURL(item);
            }),
        ),
      );
      if (!current && (workspace !== configRef.current.workspace || deviceId !== configRef.current.deviceId)) return;
      updateConversation(chatKey, view => {
        const all = [...view.attachments, ...added];
        if (view.running || all.length > 2 || all.reduce((n, f) => n + f.size, 0) > 8 * 1024 * 1024) return view;
        return { ...view, attachments: all };
      });
    } catch (error) {
      notify(error);
    }
  }

  async function interruptTurn(turn: RunningTurn) {
    if (!turn.sessionId) return;
    try {
      await api('interrupt', { sessionId: turn.sessionId });
    } catch (error) {
      turn.stopRequested = false;
      notify(error);
    }
  }

  async function send() {
    if ((!input.trim() && attachments.length === 0) || running || bindingBusyRef.current || turns.current.has(chatKey)) return;
    if (!desktop) {
      notify('当前为界面预览。请启动 Gemma Harness 桌面应用来连接模型与执行工具。');
      return;
    }
    if (!workspace) {
      notify('请先选择项目目录');
      return;
    }
    if (!connection || !modelId) {
      setSettings('models');
      notify('请先选择推理服务中的模型');
      return;
    }

    const turn: RunningTurn = {
      sessionId: current?.id, started: false, completed: false, stopRequested: false,
    };
    let submitted = false;
    let key = chatKey;
    turns.current.set(key, turn);
    const nextDraft = current ? null : crypto.randomUUID();
    setConversations(state => {
      const previous = state.chats.get(chatKey) ?? emptyConversation;
      const view: Conversation = {
        ...previous,
        activities: previous.activities ?? emptyActivities,
        input: '',
        attachments: [],
        running: true,
        status: '正在连接',
        unverifiedTool: false,
        usage: initialUsage(connection.contextLength || 8192),
        metrics: null,
        queueSince: null,
        queueWaitMs: null,
        compaction: { count: 0 },
      };
      return {
        ...state,
        chats: new Map(state.chats).set(chatKey, view),
      };
    });
    latest(activities.length);

    const pending: Json[] = [];
    const receivedDeltaTypes = new Set<string>();
    let answerLength = 0;
    let lastFlushAt = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;
    function flushEvents() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (pending.length === 0) return;
      lastFlushAt = performance.now();
      const events = pending.splice(0);
      updateConversation(key, view => events.reduce(applyConversationEvent, view));
    }

    function onEvent(event: Json) {
      if (settled) return;
      if (event.type === 'error' && event.message && !turn.stopRequested) notify(event.message);
      if (event.type === 'turn_completed') turn.completed = true;
      if (!turn.started) {
        turn.started = true;
        if (turn.stopRequested && !turn.completed) void interruptTurn(turn);
      }
      if (event.type === 'turn_started') return;
      if (event.type === 'context_usage') {
        receivedDeltaTypes.clear();
        answerLength = 0;
      }
      if (event.type === 'text_delta' || event.type === 'reasoning_delta' || event.type === 'tool_output') {
        const text = String(event.text || '');
        if (event.type === 'text_delta') answerLength += text.length;
        const last = pending.at(-1);
        if (last?.type === event.type && last.callId === event.callId && last.operationId === event.operationId && last.stream === event.stream) {
          last.text += text;
        } else {
          pending.push({ ...event, text });
        }
        // Show the first delta immediately. Limit full Markdown parses during long replies.
        const interval = answerLength >= 2048 ? 96 : 32;
        const remaining = lastFlushAt + interval - performance.now();
        if (!receivedDeltaTypes.has(event.type) || remaining <= 0) {
          receivedDeltaTypes.add(event.type);
          flushEvents();
        } else if (timer === null) {
          timer = setTimeout(flushEvents, remaining);
        }
        return;
      }
      pending.push(event);
      flushEvents();
      if (
        event.type === 'tool_completed' && String(event.name).startsWith('file_') &&
        visibleBinding.current.workspace === workspace && visibleBinding.current.deviceId === deviceId
      ) {
        setFiles(null);
        setDiffResult(null);
      }
    }

    try {
      let session = current;
      if (!session) {
        const created = await api<Session>('create_session', {
          workspace, deviceId, connectionId: connection.id, ...(modelReadOnly && { modelReadOnly: true }),
        });
        if (modelReadOnly && created.modelReadOnly !== true) {
          throw new Error('后端未确认只读模式，消息未发送。请更新应用。');
        }
        session = created.title === '新会话' && !turn.stopRequested
          ? { ...created, title: input.trim() ? Array.from(input).slice(0, 30).join('') : '图片消息' }
          : created;
        const saved = session;
        turns.current.delete(chatKey);
        key = saved.id;
        turn.sessionId = saved.id;
        turns.current.set(key, turn);
        setConversations(state => {
          const chats = new Map(state.chats);
          const previous = chats.get(chatKey) ?? emptyConversation;
          chats.delete(chatKey);
          chats.set(saved.id, { ...previous, session: saved });
          return {
            ...state,
            draft: nextDraft && state.draft === chatKey ? nextDraft : state.draft,
            selected: state.selected === chatKey ? saved.id : state.selected,
            chats,
          };
        });
        sessionListRevision.current += 1;
        setSessions(old => [saved, ...old.filter(item => item.id !== saved.id)]);
      }
      if (turn.stopRequested) {
        pending.push({ type: 'turn_completed', status: 'interrupted' });
        return;
      }
      const userMessage: Activity = {
        id: crypto.randomUUID(),
        role: 'user',
        text: input,
        images: attachments.length > 0 ? attachments.map(image => image.name) : undefined,
      };
      updateConversation(key, view => ({
        ...view, activities: [...(view.activities ?? emptyActivities), userMessage],
      }));
      submitted = true;
      await stream(session.id, input, onEvent, attachments.map(image => image.dataUrl));
      if (!turn.completed) pending.push({ type: 'turn_completed', status: 'completed' });
    } catch (error) {
      if (!turn.stopRequested) notify(error);
      if (!turn.completed) {
        if (!turn.stopRequested) pending.push({ type: 'error', message: error instanceof Error ? error.message : String(error) });
        pending.push({ type: 'turn_completed', status: turn.stopRequested ? 'interrupted' : 'failed' });
      }
    } finally {
      settled = true;
      flushEvents();
      turns.current.delete(key);
      const finishedKey = key;
      setConversations(state => {
        const previous = state.chats.get(finishedKey);
        if (!previous) return state;
        const chats = new Map(state.chats);
        chats.set(finishedKey, {
          ...previous,
          ...(!submitted && {
            input: previous.input ? [input, previous.input].filter(Boolean).join('\n') : input,
            attachments,
          }),
          running: false,
          queueSince: null,
          activities: previous.activities?.map(item => item.running ? { ...item, running: false } : item) ?? null,
        });
        return { ...state, chats };
      });
      if (turn.sessionId) void refresh(true);
    }
  }

  async function stop() {
    const turn = turns.current.get(chatKey);
    if (!turn || turn.completed || turn.stopRequested) return;
    turn.stopRequested = true;
    updateConversation(chatKey, view => ({ ...view, status: '正在停止' }));
    if (turn.started) await interruptTurn(turn);
  }

  async function inspect(kind: string, path?: string, offset = 0) {
    const binding = ++inspectionRevision.current;
    const targetPath = path ?? currentDir;
    setPanel(kind);
    setPanelOpen(true);
    if (kind === 'task') {
      setInspecting(false);
      return;
    }
    if (kind === 'files' && !file) editorRevision.current += 1;
    if (!workspace || !desktop) return;
    setInspecting(true);
    try {
      const result = await api('execute_tool', {
        sessionId: current?.id,
        name:
          kind === 'diff'
            ? 'git_diff'
            : kind === 'desktop'
              ? `${computerKind}_observe`
              : 'file_list',
        args: kind === 'files' ? { path: targetPath, depth: 1, offset, limit: DIRECTORY_PAGE_SIZE } : {},
      });
      if (binding !== inspectionRevision.current) return;
      if (kind === 'files') {
        setCurrentDir(targetPath);
        setFiles(result);
      } else if (kind === 'diff') setDiffResult(result);
      else setInspection(pretty(result));
    } catch (error) {
      if (binding === inspectionRevision.current) notify(error);
    } finally {
      if (binding === inspectionRevision.current) setInspecting(false);
    }
  }

  async function capture() {
    const binding = ++inspectionRevision.current;
    setInspecting(true);
    try {
      const result = await api('execute_tool', {
        sessionId: current?.id,
        name: `${computerKind}_screenshot`,
        args: {},
      });
      if (binding !== inspectionRevision.current) return;
      const parts = Array.isArray(result.content) ? (result.content as Json[]) : [];
      const image = parts.find(p => p.type === 'image' && typeof p.data === 'string');
      if (image) setPreviewImage(`data:${String(image.mimeType)};base64,${String(image.data)}`);
      setInspection(
        pretty({
          ...result,
          content: parts.map(p =>
            p.type === 'image' ? { ...p, data: '[图像已展示]' } : p,
          ),
        }),
      );
    } catch (error) {
      if (binding === inspectionRevision.current) notify(error);
    } finally {
      if (binding === inspectionRevision.current) setInspecting(false);
    }
  }

  async function readFile(path: string, jump?: { line: number; query: string }) {
    if (visibleBinding.current.dirty || savingRevision.current !== null) {
      notify('请先保存文件或放弃修改，再打开搜索结果。');
      return;
    }
    const revision = ++editorRevision.current;
    try {
      const snapshot = await readSnapshot(path, current?.id);
      if (revision !== editorRevision.current) return;
      if (visibleBinding.current.dirty || savingRevision.current !== null) {
        notify('当前文件有未保存的修改，已保留编辑内容。');
        return;
      }
      const match = jump ? locateMatch(snapshot.text, jump) : undefined;
      if (jump && !match) notify('目标行已变化，请重新搜索确认位置。');
      if (jump) {
        inspectionRevision.current += 1;
        setInspecting(false);
        const folder = parentDir(path) ?? '.';
        if (currentDir !== folder) {
          setCurrentDir(folder);
          setFiles(null);
        }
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
        sessionId: current?.id,
        name: 'file_write',
        args: { path: file.path, content, expected_sha256: file.hash },
      });
      if (revision !== editorRevision.current) return;
      setDiffResult(null);
      if (typeof result.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(result.sha256)) {
        throw new Error('未收到保存后的版本校验值，请核对磁盘内容。');
      }
      // Advance only the saved baseline. The user may have continued typing.
      setFile({ ...file, text: fileText, hash: result.sha256, match: undefined });
      notify('文件已保存');
    } catch (error) {
      if (revision === editorRevision.current) {
        const message = error instanceof Error ? error.message : String(error);
        notify(`${message}。草稿已保留，可点「对比」核对磁盘版本。`);
      }
    } finally {
      if (savingRevision.current === revision) {
        savingRevision.current = null;
        setSaving(false);
      }
    }
  }

  async function runCommand() {
    if (!command.trim() || hasActiveWork()) return;
    if (command.trim() === 'clear') {
      setCommand('');
      setTerminal('');
      return;
    }
    bindingBusyRef.current = true;
    const operationId = crypto.randomUUID();
    setTerminalOperation(operationId);
    setTerminalBusy(true);
    const cmd = command;
    setCommand('');
    setTerminal(t => (t ?? '') + `\n$ ${cmd}\n`);
    try {
      let truncated = false;
      let streamedOutput = false;
      const result = await streamTool(
        {
          operationId,
          sessionId: current?.id,
          name: 'terminal_run',
          args: { command: cmd, timeout_ms: 600000 },
        },
        event => {
          if (event.type !== 'tool_output') return;
          let text = typeof event.text === 'string' ? event.text : '';
          if (event.truncated === true) {
            text = text.replace(LIVE_TRUNCATION_NOTICE, '');
            if (!truncated) {
              truncated = true;
              streamedOutput = true;
              setTerminal(t => {
                const output = (t ?? '') + text;
                return (
                  output +
                  `${output.endsWith('\n') ? '' : '\n'}[实时输出已截断；输出文件每个流最多保留 16 MiB。]\n`
                );
              });
              return;
            }
          }
          if (text) {
            streamedOutput = true;
            setTerminal(t => (t ?? '') + text);
          }
        },
      );
      let fallback = '';
      if (!streamedOutput) {
        const out = typeof result.stdout === 'string' ? result.stdout : '';
        const err = typeof result.stderr === 'string' ? result.stderr : '';
        fallback = out + err;
      }
      const notices = terminalResultNotices(result, truncated, false);
      if (fallback || notices.length) {
        setTerminal(t => {
          let next = (t ?? '') + fallback;
          if (notices.length) {
            next += `${!next || next.endsWith('\n') ? '' : '\n'}${notices.join('\n')}\n`;
          }
          return next;
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setTerminal(
        t => (t ?? '') + `${!t || t.endsWith('\n') ? '' : '\n'}[终端错误] ${message}\n`,
      );
    } finally {
      bindingBusyRef.current = false;
      setTerminalBusy(false);
      setTerminalOperation('');
    }
  }

  function beginUpdateInstall(fromSettings: boolean): string | null {
    if (hasActiveWork()) return '请先停止运行中的任务或终端命令，再安装更新。';
    if (file && fileText !== file.text) return '请先保存正在编辑的文件，再安装更新。';
    const unfinished = [...conversations.chats.values()].find(view => view.input || view.attachments.length || view.command);
    if (unfinished) {
      return `请先处理「${unfinished.session?.title || '新会话'}」中未提交的消息、图片或终端命令。`;
    }
    if (projectDialog || sessionDialog || (settings && !fromSettings) || document.querySelector('dialog[open]')) {
      return '请先关闭打开的对话框，再安装更新。';
    }
    if (settings && settingsDirtyRef.current) {
      return '请先保存或取消未完成的设置，再安装更新。';
    }
    if (settings && fromSettings) setSettings(null);
    bindingBusyRef.current = true;
    setUpdateInstalling(true);
    return null;
  }

  function endUpdateInstall() {
    bindingBusyRef.current = false;
    setUpdateInstalling(false);
  }

  const update = useAppUpdates(beginUpdateInstall, endUpdateInstall);
  const contextLabel = `${Math.round(usage.context / 1024)}K`;

  function setInput(input: string) {
    updateConversation(chatKey, view => ({ ...view, input }));
  }

  function quoteSelection(snippet: string) {
    updateConversation(chatKey, view => ({
      ...view, input: `${view.input ? view.input + '\n\n' : ''}${snippet}\n\n`,
    }));
    const editor = inputRef.current;
    requestAnimationFrame(() => {
      if (!editor || editor !== inputRef.current) return;
      editor.focus();
      editor.setSelectionRange(editor.value.length, editor.value.length);
      editor.scrollTop = editor.scrollHeight;
    });
  }

  function setCommand(command: string) {
    updateConversation(chatKey, view => ({ ...view, command }));
  }

  function setTerminal(update: string | ((previous: string | null) => string)) {
    updateConversation(chatKey, view => ({
      ...view,
      terminal: boundedTerminal(typeof update === 'string' ? update : update(view.terminal)),
    }));
  }

  return (
    <div className="app-shell">
      <Sidebar
        collapsed={!sidebarOpen}
        inert={updateInstalling || !!sessionDialog}
        projects={projects}
        sessions={sessions}
        current={current}
        workspace={workspace}
        workspaceName={workspaceName}
        deviceId={deviceId}
        deviceName={deviceName}
        shortcut={shortcut}
        filter={filter}
        searchOpen={searchOpen}
        busy={anyRunning || terminalBusy || projectBusy || restoreBusy}
        runningChats={runningChats}
        onNewChat={startNewChat}
        onToggleSearch={toggleSearch}
        onFind={() => setFindMode('messages')}
        onFilterChange={setFilter}
        onSelectWorkspace={() => void selectWorkspace()}
        onOpenProject={project => void openProject(project)}
        onManageProject={(project, action) => setProjectDialog({ project, action })}
        onOpenSession={session => void openSession(session)}
        onManageSession={(session, action) => setSessionDialog({ session, action })}
        onExportSession={session => void exportSession(session)}
        onOpenSettings={tab => setSettings(tab)}
      />

      <main className="main-area" inert={updateInstalling || !!sessionDialog || undefined}>
        <header className="topbar" data-tauri-drag-region>
          <div className="breadcrumb">
            <IconButton
              label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
              active={!sidebarOpen}
              onClick={() => setSidebarOpen(v => !v)}
            >
              <Menu size={16} />
            </IconButton>
            <span title={workspace || undefined}>
              {workspace ? workspaceName : '工作台'}
            </span>
            <ChevronRight size={13} />
            <strong>{current?.title || '新会话'}</strong>
          </div>
          <div className="topbar-actions">
            {(!current || modelReadOnly) && (
              <button
                type="button"
                className="read-mode"
                aria-label="模型只读"
                aria-pressed={modelReadOnly}
                disabled={!!current || running}
                title={current ? '此会话已锁定为模型只读。手动操作仍可用。' : '仅允许模型检查文件、检索历史和记录任务。首次发送后锁定，手动操作仍可用。'}
                onClick={() => updateConversation(chatKey, view => ({ ...view, modelReadOnly: !view.modelReadOnly }))}
              >
                {current ? <LockKeyhole size={13} /> : <ShieldCheck size={14} />}
                模型只读
                {!current && <i aria-hidden="true" />}
              </button>
            )}
            <IconButton
              label={panelOpen ? '隐藏详情' : '显示详情'}
              onClick={() => setPanelOpen(!panelOpen)}
              active={panelOpen}
            >
              <PanelRightClose size={17} />
            </IconButton>
          </div>
        </header>

        {!desktop && (
          <div className="preview-banner">
            <Monitor size={13} /> 桌面界面预览{' '}
            <span>模型与系统工具在桌面应用中连接</span>
          </div>
        )}

        <div className="work-area">
          <section className="conversation">
            <div
              className="conversation-scroll"
              ref={history.scrollRef}
              onScroll={history.handleScroll}
            >
              {activities.length === 0 ? (
                <WelcomeView
                  modelReadOnly={modelReadOnly}
                  modelConfigured={Boolean(modelId)}
                  workspaceConfigured={Boolean(workspace)}
                  onOpenModels={() => setSettings('models')}
                  onSelectWorkspace={() => void selectWorkspace()}
                  onChoosePrompt={prompt => {
                    setInput(prompt);
                    inputRef.current?.focus();
                  }}
                />
              ) : (
                <div className="messages">
                  {history.start > 0 && (
                    <button type="button" className="load-history" aria-label="加载更早记录" onClick={history.earlier}>
                      加载更早记录 · {history.start} 条
                    </button>
                  )}
                  {activities.slice(history.start, history.end).map(item => (
                    <ActivityCard
                      item={item}
                      onBookmark={toggleBookmark}
                      onCheckOperation={checkOperation}
                      onRestoreDeleted={restoreDeleted}
                      restoreDisabled={
                        anyRunning || terminalBusy || projectBusy || restoreBusy
                      }
                      key={item.id}
                    />
                  ))}
                  {history.end !== undefined && (
                    <button type="button" className="load-history" aria-label="加载较新记录" onClick={history.newer}>
                      加载较新记录 · {activities.length - history.end} 条
                    </button>
                  )}
                </div>
              )}
            </div>

            <Composer
              inputRef={inputRef}
              input={input}
              attachments={attachments}
              workspace={workspace}
              running={running}
              terminalBusy={terminalBusy}
              projectBusy={projectBusy || restoreBusy}
              status={status}
              queueSince={queueSince}
              chatAtBottom={history.atBottom}
              modelReadOnly={modelReadOnly}
              onInputChange={setInput}
              onAddImages={addImages}
              onRemoveAttachment={index =>
                updateConversation(chatKey, view => ({
                  ...view, attachments: view.attachments.filter((_, i) => i !== index),
                }))
              }
              onSelectWorkspace={() => void selectWorkspace()}
              onSend={send}
              onStop={stop}
              onJumpLatest={() => latest(activities.length)}
            />
          </section>

          {panelOpen && (
            <InspectorPanel
              chatKey={chatKey}
              sessionId={current?.id}
              onReview={(disk, draft) => {
                editorRevision.current += 1;
                setFile(disk);
                setFileText(draft);
                setDiffResult(null);
                notify(disk.text === draft ? '编辑器已与磁盘同步' : '已采用草稿，尚未保存到磁盘');
              }}
              checkpoint={chat.checkpoint}
              activities={activities}
              onJump={item => history.jump(activities, item)}
              onFind={() => setFindMode('code')}
              onQuote={quoteSelection}
              notify={notify}
              panel={panel}
              workspace={workspace}
              workspaceName={workspaceName}
              currentDir={currentDir}
              files={files}
              file={file}
              fileText={fileText}
              saving={saving}
              diffResult={diffResult}
              inspection={inspection}
              inspecting={inspecting}
              computerKind={computerKind}
              previewImage={previewImage}
              modelId={modelId}
              connection={connection}
              onInspect={inspect}
              onSelectWorkspace={() => void selectWorkspace()}
              onReadFile={readFile}
              onFileTextChange={next => {
                if (file?.match) setFile({ ...file, match: undefined });
                setFileText(next);
              }}
              onSaveFile={saveFile}
              onCloseFile={() => {
                editorRevision.current += 1;
                setFile(null);
                if (!files) void inspect('files', currentDir);
              }}
              onComputerKindChange={kind => {
                inspectionRevision.current += 1;
                setInspecting(false);
                setComputerKind(kind);
                setInspection('');
                setPreviewImage('');
              }}
              onCapture={capture}
              onOpenSettings={tab => setSettings(tab)}
            />
          )}
        </div>

        {terminalOpen && (
          <TerminalPanel
            key={chatKey}
            terminal={terminal}
            command={command}
            deviceName={deviceName}
            workspace={workspace}
            terminalBusy={terminalBusy}
            running={anyRunning}
            projectBusy={projectBusy || restoreBusy}
            onCommandChange={setCommand}
            onRunCommand={runCommand}
            onStopCommand={() =>
              void api('interrupt', { sessionId: terminalOperation }).catch(notify)
            }
            onCopyTerminal={async () => {
              if (!terminal) return;
              try {
                await navigator.clipboard.writeText(terminal);
                notify('已复制终端输出');
              } catch {
                notify('无法访问剪贴板，请选中终端内容手动复制。');
              }
            }}
            onClearTerminal={() => setTerminal('')}
            onClose={() => setTerminalOpen(false)}
          />
        )}

        {performanceOpen && (
          <PerformancePanel
            usage={usage}
            metrics={metrics}
            queueSince={queueSince}
            queueWaitMs={queueWaitMs}
            status={status}
            compaction={compaction}
            onClose={() => setPerformanceOpen(false)}
          />
        )}

        <footer className="statusbar">
          <div>
            <button
              type="button"
              className={terminalOpen ? 'is-active' : ''}
              onClick={() => setTerminalOpen(!terminalOpen)}
            >
              <Terminal size={13} />
              终端
            </button>
            <span className="statusbar-divider" />
            <span>
              <HardDrive size={12} />
              {deviceName}
            </span>
            <span className="statusbar-connection">
              <span className={`status-dot ${modelId ? 'configured' : ''}`} />
              {modelId ? '已配置模型' : '模型未配置'}
            </span>
          </div>
          <div>
            <button
              type="button"
              className="performance-toggle"
              aria-label="推理性能与上下文"
              aria-expanded={performanceOpen}
              onClick={() => setPerformanceOpen(open => !open)}
              title={
                usage.budget
                  ? `输入预算 ${usage.budget.toLocaleString()}；实际加载上下文 ${usage.context.toLocaleString()}`
                  : '查看上下文预算、真实用量与最近请求性能'
              }
            >
              <span className="context-track">
                <i
                  style={{
                    width: `${Math.min(100, (usage.input / (usage.budget || usage.context)) * 100)}%`,
                  }}
                />
              </span>
              {usage.estimated ? '约 ' : ''}
              {usage.input.toLocaleString()} /{' '}
              {usage.budget
                ? `${usage.budget.toLocaleString()} 输入`
                : contextLabel}
              <ChevronDown size={10} />
            </button>
            <span className="statusbar-divider" />
            {desktop && !settings && !projectDialog && !sessionDialog && !findMode && (
              <UpdateControl update={update} />
            )}
            <span>Gemma Harness</span>
          </div>
        </footer>
      </main>

      {updateInstalling && (
        <div className="update-lock" role="status" aria-live="polite">
          <Loader2 size={18} className="spin" />
          正在安装更新，应用即将重启…
        </div>
      )}

      {findMode && (
        <FindDialog
          key={JSON.stringify([workspace, deviceId])}
          initialMode={findMode}
          scope={{ workspace, workspaceName, deviceId, deviceName }}
          sessions={sessions}
          sessionId={current?.id}
          onClose={() => setFindMode(null)}
          onOpenMessage={(session, seq) => {
            setFindMode(null);
            void openSession(session, seq);
          }}
          onOpenFile={(path, match) => {
            setFindMode(null);
            void readFile(path, match);
          }}
        />
      )}

      {settings && (
        <Settings
          initialTab={settings}
          dirtyEditor={file && fileText !== file.text ? { workspace, deviceId, path: file.path } : null}
          config={config}
          update={update}
          onDirtyChange={recordSettingsDirty}
          onClose={() => setSettings(null)}
          onSave={(next, savedAppearanceOnly) => {
            const appearanceOnly =
              savedAppearanceOnly ||
              withoutAppearance(configRef.current) === withoutAppearance(next);
            setConfig(next);
            if (appearanceOnly) {
              void refresh();
              return;
            }
            selectConversation(conversations.draft);
            setFiles(null);
            setDiffResult(null);
            void refresh();
          }}
          onError={notify}
        />
      )}

      {projectDialog && (
        <ProjectDialog
          key={`${projectDialog.project.id}:${projectDialog.action}`}
          project={projectDialog.project}
          action={projectDialog.action}
          onClose={() => setProjectDialog(null)}
          onConfirm={manageProject}
        />
      )}

      {sessionDialog && (
        <SessionDialog
          key={sessionDialog.session.id}
          session={sessionDialog.session}
          action={sessionDialog.action}
          onClose={() => setSessionDialog(null)}
          onConfirm={manageSession}
        />
      )}

      {toast && (
        <div role="alert" className="toast">
          <Unplug size={16} />
          <span>{toast}</span>
          <button
            type="button"
            aria-label="关闭提示"
            onClick={() => setToast('')}
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
