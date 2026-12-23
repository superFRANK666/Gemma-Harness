import FileQuoteDialog from './components/FileQuoteDialog';
import { describeSelection } from './utils/editor';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ChevronRight,
  LockKeyhole,
  ShieldCheck,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRightOpen,
  Monitor,
  PanelRightClose,
  CircleCheck,
  TriangleAlert,
  Loader2,
  X,
} from 'lucide-react';
import { api, desktop, stream } from './bridge';
import { defaultConfig } from './types';
import type { Activity, Config, ImageAttachment, Json, Notice, Notify, Session, Snapshot } from './types';
import { applyAppearance } from './appearance';
import ActivityCard from './components/ActivityCard';
import Composer from './components/Composer';
import FindDialog, { type FindMode } from './components/FindDialog';
import { useInspector } from './utils/useInspector';

import InspectorPanel from './components/InspectorPanel';
import { IconButton } from './components/Mark';
import StatusBar from './components/StatusBar';
import { initialUsage } from './components/PerformancePanel';
import EntryDialog from './components/EntryDialog';
import Settings from './components/Settings';
import Sidebar from './components/Sidebar';
import ShortcutGuide from './components/ShortcutGuide';
import TerminalPanel from './components/TerminalPanel';
import { useAppUpdates } from './components/UpdateControl';
import WelcomeView from './components/WelcomeView';
import {
  applyConversationEvent,
  emptyActivities,
  type Conversation,
  emptyConversation,
} from './utils/conversation';

import { basename, groupReads } from './utils/sessionEvents';
import { useTerminal } from './utils/useTerminal';
import { draftKey, useSessions } from './utils/useSessions';
import { useProjects } from './utils/useProjects';
type RunningTurn = {
  sessionId?: string;
  started: boolean;
  completed: boolean;
  stopRequested: boolean;
};

export default function App() {
  const [startup, setStartup] = useState<'loading' | 'failed' | 'ready'>(desktop ? 'loading' : 'ready');
  const startupRequest = useRef(0);
  const [config, setConfig] = useState<Config>(structuredClone(defaultConfig));
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [settings, selectSettings] = useState<string | null>(null);
  const settingsOpener = useRef<HTMLElement | null>(null);
  const setSettings = useCallback((tab: string | null) => {
    if (tab && document.activeElement instanceof HTMLElement) settingsOpener.current = document.activeElement;
    selectSettings(tab);
  }, []);
  useLayoutEffect(() => {
    if (settings || !settingsOpener.current) return;
    settingsOpener.current.focus({ preventScroll: true });
    settingsOpener.current = null;
  }, [settings]);
  const [toast, setToast] = useState<Notice | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [focusMode, setFocusMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const showSidebar = sidebarOpen && !focusMode;
  const [quotingFile, setQuotingFile] = useState(false);
  const [findMode, setFindMode] = useState<FindMode | 'quote' | null>(null);
  const [pausedSearch, setPausedSearch] = useState<string | null>(null);
  useLayoutEffect(() => {
    if (findMode) setPausedSearch(null);
  }, [findMode]);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [updateInstalling, setUpdateInstalling] = useState(false);
  const shortcut = navigator.platform.toLowerCase().includes('mac') ? '⌘' : 'Ctrl';

  const inputRef = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    if (focusMode) inputRef.current?.focus({ preventScroll: true });
  }, [focusMode]);
  const turns = useRef(new Map<string, RunningTurn>());
  const bindingBusyRef = useRef(false);
  const settingsDirtyRef = useRef(true);
  const recordSettingsDirty = useCallback((dirty: boolean) => {
    settingsDirtyRef.current = dirty;
  }, []);

  const hasActiveWork = useCallback(() => bindingBusyRef.current || turns.current.size > 0, []);

  const configRef = useRef(config);
  configRef.current = config;

  const notify = useCallback<Notify>((value, tone = 'warning') => {
    setToast({ message: value instanceof Error ? value.message : String(value), tone });
  }, []);
  const {
    sessions,
    setSessions,
    sessionDialog,
    setSessionDialog,
    conversations,
    setConversations,
    chatKey,
    chat,
    current,
    workspace,
    deviceId,
    visibleBinding,
    activities,
    runningChats,
    anyRunning,
    history,
    sessionListRevision,
    updateConversation,
    selectConversation,
    startNewChat,
    toggleBookmark,
    openSession,
    manageSession,
    exportSession,
  } = useSessions({ configRef, bindingBusyRef, hasActiveWork, notify, inputRef });
  const { latest } = history;
  const {
    input,
    attachments,
    running,
    status,
    terminal,
    command,
    metrics,
    queueSince,
    queueWaitMs,
    compaction,
  } = chat;
  const modelReadOnly = current?.modelReadOnly ?? chat.modelReadOnly;
  const configRevision = useRef(0);
  function commitConfig(next: Config) {
    const previous = configRef.current;
    configRef.current = next;
    if (!previous.workspace && next.workspace) {
      const source = draftKey(previous);
      const destination = draftKey(next);
      setConversations(state => {
        const unbound = state.chats.get(source);
        if (!unbound || (!unbound.input && !unbound.attachments.length && !unbound.command)) return state;
        const chats = new Map(state.chats);
        chats.delete(source);
        chats.set(destination, { ...(chats.get(destination) ?? emptyConversation), pendingDraft: unbound });
        return { ...state, chats };
      });
    }
    configRevision.current++;
    setConfig(next);
  }
  const { projects, setProjects, projectBusy, projectDialog, setProjectDialog, openProject, manageProject } =
    useProjects({
      config,
      visibleBinding,
      bindingBusyRef,
      hasActiveWork,
      notify,
      onConfig: commitConfig,
      openDefaults: () => setSettings('devices'),
      openDraft: () => selectConversation(''),
    });
  const connection = config.connections.find(
    c => c.id === (current?.connectionId || config.selectedConnectionId),
  );
  const modelId = connection?.model?.trim() || '';
  const usage = chat.usage ?? initialUsage(connection?.contextLength || 8192);
  const inspector = useInspector({
    focusMode,
    workspace,
    deviceId,
    sessionId: current?.id,
    permissions: config.toolPermissions,
    visibleBinding,
    notify,
  });
  const { panelOpen, setPanelOpen, file, fileText, readFile, invalidate } = inspector;
  const { terminalBusy, runCommand, stopCommand, setCommand, copyTerminal, clearTerminal } = useTerminal({
    chatKey,
    sessionId: current?.id,
    command,
    terminal,
    invalidate,
    updateConversation,
    bindingBusyRef,
    hasActiveWork,
    notify,
  });
  const deviceName =
    deviceId === 'local' ? '本机' : config.devices.find(d => d.id === deviceId)?.name || '远端';
  const project = projects?.find(p => p.workspace === workspace && p.deviceId === deviceId);
  const differentProject = !!current && (config.workspace !== workspace || config.deviceId !== deviceId);
  const newHere = useCallback(() => {
    if (differentProject && project) void openProject(project);
    else startNewChat();
  }, [differentProject, project, openProject, startNewChat]);
  const workspaceName =
    project?.name || basename(workspace);

  useLayoutEffect(() => {
    if (!settings) return applyAppearance(config.appearance);
  }, [config.appearance, settings]);

  async function refresh(sessionsOnly = false) {
    if (!desktop) return;
    const revision = ++sessionListRevision.current;
    const initialConfig = configRevision.current;
    const request = sessionsOnly ? null : ++startupRequest.current;
    try {
      const snapshot = await api<Snapshot>('snapshot');
      if (request !== null && request !== startupRequest.current) return;
      if (revision === sessionListRevision.current) setSessions(snapshot.sessions);
      if (!sessionsOnly && initialConfig === configRevision.current) {
        if (!snapshot.config || !Array.isArray(snapshot.config.connections)) throw new Error('配置数据不完整');
        setConfig(snapshot.config);
        setStartup('ready');
        setProjects(snapshot.projects ?? null);
      }
    } catch (error) {
      if (request !== null && request !== startupRequest.current) return;
      if (startup !== 'ready') setStartup('failed');
      else notify(error);
    }
  }

  useEffect(() => {
    void refresh();
    return () => { startupRequest.current++; };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.tone === 'success' ? 3200 : 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (
        startup !== 'ready' || settings ||
        projectDialog ||
        sessionDialog ||
        updateInstalling ||
        event.isComposing ||
        document.querySelector('dialog[open]')
      )
        return;
      if (event.defaultPrevented) return;
      if (event.key === 'Escape' && focusMode) {
        setFocusMode(false);
        return;
      }
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.shiftKey && key === 'e') {
        event.preventDefault();
        if (!event.repeat) setFocusMode(v => !v);
      } else if (key === '/') {
        event.preventDefault();
        setShortcutsOpen(true);
      } else if (event.shiftKey && (key === 'k' || key === 'f')) {
        event.preventDefault();
        setFindMode(key === 'k' ? 'messages' : 'code');
      } else if (key === 'n') {
        event.preventDefault();
        newHere();
      } else if (key === 'k') {
        event.preventDefault();
        setFindMode('titles');
      } else if (key === 'b') {
        event.preventDefault();
        setSidebarOpen(!showSidebar);
        setFocusMode(false);
      } else if (event.key === ',') {
        event.preventDefault();
        setSettings('models');
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [startup, settings, projectDialog, sessionDialog, newHere, updateInstalling, showSidebar, focusMode, setSettings]);

  const checkOperation = useCallback(
    (itemId: string, operationId: string) => {
      void api('remote_operation_status', { sessionId: current?.id, operationId })
        .then(result =>
          updateConversation(chatKey, view =>
            view.activities
              ? {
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
                }
              : view,
          ),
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
          invalidate();
          updateConversation(chatKey, view => ({
            ...view,
            activities: [
              ...(view.activities ?? emptyActivities),
              {
                id: crypto.randomUUID(),
                role: 'status',
                text: `已恢复 ${String(result.path || '')}`,
              },
            ],
          }));
          if (result.historyWarning) notify(result.historyWarning);
        })
        .catch(notify)
        .finally(() => {
          bindingBusyRef.current = false;
          setRestoreBusy(false);
        });
    },
    [chatKey, current?.id, hasActiveWork, notify, updateConversation, invalidate],
  );

  const attachmentEpoch = useRef(0);
  useLayoutEffect(() => {
    attachmentEpoch.current++;
  }, [chatKey, chat.parked, chat.pendingDraft, running]);

  async function addImages(chosenFiles: File[]) {
    const epoch = attachmentEpoch.current;
    if (!chosenFiles.length || chat.pendingDraft) return;
    if (
      attachments.length + chosenFiles.length > 2 ||
      attachments.reduce((n, f) => n + f.size, 0) + chosenFiles.reduce((n, f) => n + f.size, 0) >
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
      if (epoch !== attachmentEpoch.current) return;
      if (!current && (workspace !== configRef.current.workspace || deviceId !== configRef.current.deviceId))
        return;
      updateConversation(chatKey, view => {
        const all = [...view.attachments, ...added];
        if (view.running || all.length > 2 || all.reduce((n, f) => n + f.size, 0) > 8 * 1024 * 1024)
          return view;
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
    if (
      (workspace && modelId && !input.trim() && attachments.length === 0) ||
      running ||
      bindingBusyRef.current ||
      turns.current.has(chatKey)
    )
      return;
    if (!desktop) {
      notify('当前为界面预览。请启动 Gemma Harness 桌面应用来连接模型与执行工具。');
      return;
    }
    if (!workspace) {
      await openProject();
      return;
    }
    if (!connection || !modelId) {
      setSettings('models');

      return;
    }

    if (chat.pendingDraft || (!current && draftKey(configRef.current) !== chatKey)) return;
    const turn: RunningTurn = {
      sessionId: current?.id,
      started: false,
      completed: false,
      stopRequested: false,
    };
    let submitted = false;
    let key = chatKey;
    turns.current.set(key, turn);

    setConversations(state => {
      const previous = state.chats.get(chatKey) ?? emptyConversation;
      const view: Conversation = {
        ...previous,
        activities: previous.activities ?? emptyActivities,
        input: '',
        attachments: [],
        recovery: undefined,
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
        if (
          last?.type === event.type &&
          last.callId === event.callId &&
          last.operationId === event.operationId &&
          last.stream === event.stream
        ) {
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
        event.type === 'tool_completed' &&
        /^(file_(write|apply_patch|delete|restore)|apply_patch|terminal_run)$/.test(String(event.name)) &&
        visibleBinding.current.workspace === workspace &&
        visibleBinding.current.deviceId === deviceId
      ) {
        invalidate();
      }
    }

    try {
      let session = current;
      if (!session) {
        const created = await api<Session>('create_session', {
          workspace,
          deviceId,
          connectionId: connection.id,
          ...(modelReadOnly && { modelReadOnly: true }),
        });
        if (modelReadOnly && created.modelReadOnly !== true) {
          throw new Error('后端未确认只读模式，消息未发送。请更新应用。');
        }
        if (created.workspace !== workspace || created.deviceId !== deviceId || created.connectionId !== connection.id)
          throw new Error('会话目标已变化，消息未发送。请重新核对项目、设备和模型。');
        session =
          created.title === '新会话' && !turn.stopRequested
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
          if (previous.parked) chats.set(chatKey, previous.parked);
          else chats.delete(chatKey);
          chats.set(saved.id, { ...previous, parked: undefined, session: saved });
          return {
            ...state,
            selected: !state.selected && draftKey(configRef.current) === chatKey ? saved.id : state.selected,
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
        ...view,
        activities: [...(view.activities ?? emptyActivities), userMessage],
      }));
      submitted = true;
      await stream(
        session.id,
        input,
        onEvent,
        attachments.map(image => image.dataUrl),
      );
      if (!turn.completed) pending.push({ type: 'turn_completed', status: 'completed' });
    } catch (error) {
      if (!turn.stopRequested && !submitted) notify(error);
      if (!turn.completed) {
        if (!turn.stopRequested)
          pending.push({ type: 'error', message: error instanceof Error ? error.message : String(error) });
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
          recovery: submitted && previous.status === '执行失败' ? { input, attachments } : undefined,
          ...(!submitted && {
            input: previous.input ? [input, previous.input].filter(Boolean).join('\n') : input,
            attachments,
          }),
          running: false,
          queueSince: null,
          activities:
            previous.activities?.map(item => (item.running ? { ...item, running: false } : item)) ?? null,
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

  function beginUpdateInstall(fromSettings: boolean): string | null {
    if (hasActiveWork()) return '请先停止运行中的任务或终端命令，再安装更新。';
    if (file && fileText !== file.text) return '请先保存正在编辑的文件，再安装更新。';
    const unfinished = [...conversations.chats.values()].find(
      view => view.input || view.attachments.length || view.command || view.pendingDraft || view.parked,
    );
    if (unfinished) {
      return `请先处理「${unfinished.session?.title || '新会话'}」中未提交的消息、图片或终端命令。`;
    }
    if (
      projectDialog ||
      sessionDialog ||
      (settings && !fromSettings) ||
      document.querySelector('dialog[open]')
    ) {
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
  const [undo, setUndo] = useState<{ key: string; before: string; after: string } | null>(null);
  function setInput(input: string) {
    setUndo(null);
    updateConversation(chatKey, view => ({ ...view, input }));
  }

  function quoteSelection(snippet: string) {
    const editor = inputRef.current;
    // Insert after any selection. Example prompts and quotes must never replace a draft.
    const anchor = editor?.selectionEnd ?? input.length;
    const left = input.slice(0, anchor),
      right = input.slice(anchor);
    const quoted = left + (left && !left.endsWith('\n\n') ? '\n\n' : '') + snippet + '\n\n';
    setInput(quoted + right);
    setUndo({ key: chatKey, before: input, after: quoted + right });
    requestAnimationFrame(() => {
      if (!editor || editor !== inputRef.current || editor.value !== quoted + right) return;
      editor.focus();
      editor.setSelectionRange(quoted.length, quoted.length);
    });
  }
  function addContext(kind: 'file' | 'quote' | 'selection') {
    if (kind === 'file') return setQuotingFile(true);
    if (kind === 'quote') return setFindMode('quote');
    const editor = inspector.editorRef.current;
    if (!editor || !file) {
      setFocusMode(false);
      setPanelOpen(true);
      inspector.setPanel('files');
      notify('打开项目文件并选中代码后，可引用选区。');
      return;
    }
    const text = describeSelection(file.path, fileText, inspector.dirty, {
      start: editor.selectionStart,
      end: editor.selectionEnd,
    });
    if (!text) {
      notify('请在文件编辑器中选取 1 至 8000 个字符。');
      editor.focus();
      return;
    }
    quoteSelection(text);
  }

  useEffect(() => {
    if (startup !== 'loading') return;
    const timeout = setTimeout(() => {
      startupRequest.current++;
      setStartup('failed');
    }, 15000);
    return () => clearTimeout(timeout);
  }, [startup]);

  if (startup !== 'ready') {
    return <main className="startup" role="status">
      {startup === 'loading' ? <><Loader2 className="spin" />正在读取本机设置…</> :
        <><TriangleAlert />无法读取本机设置，原配置已保留。
          <button className="primary-button" onClick={() => { setStartup('loading'); void refresh(); }}>重新读取</button>
        </>}
    </main>;
  }

  return (
    <div className="app-shell" data-focus={focusMode || undefined} data-mac={shortcut === '⌘' || undefined}>
      <Sidebar
        collapsed={!showSidebar}
        inert={updateInstalling || !!settings || !!projectDialog || !!sessionDialog}
        projects={projects}
        sessions={sessions}
        current={current}
        workspace={workspace}
        workspaceName={workspaceName}
        deviceId={deviceId}
        shortcut={shortcut}
        busy={anyRunning || terminalBusy || projectBusy || restoreBusy}
        runningChats={runningChats}
        onNewChat={newHere}
        newTarget={differentProject && !project ? basename(config.workspace) : workspaceName}
        onDefault={differentProject && project ? startNewChat : undefined}
        onShortcuts={() => setShortcutsOpen(true)}
        onFind={() => setFindMode('titles')}
        onSelectWorkspace={() => void openProject()}
        onOpenProject={project => void openProject(project)}
        onManageProject={(project, action) => setProjectDialog({ project, action })}
        onOpenSession={session => void openSession(session)}
        onManageSession={(session, action) => setSessionDialog({ session, action })}
        onExportSession={session => void exportSession(session)}
        onOpenSettings={tab => setSettings(tab)}
      />

      <main
        className="main-area" data-collapsed={!panelOpen || undefined} data-terminal={terminalOpen && (!focusMode || terminalBusy || !!command) || undefined}
        inert={updateInstalling || !!settings || !!projectDialog || !!sessionDialog || undefined}
      >
        <header className="topbar" data-tauri-drag-region>
          <div className="breadcrumb">
            <IconButton
              label={showSidebar ? '收起侧边栏' : '展开侧边栏'}
              hint={shortcut + ' B'}
              onClick={() => {
                setSidebarOpen(!showSidebar);
                setFocusMode(false);
              }}
            >
              <PanelLeft size={17} />
            </IconButton>
            <span title={workspace || undefined}>{workspace ? workspaceName : '工作台'}</span>
            <ChevronRight size={13} />
            {activities.length
              ? <h1 title={current?.title}>{current?.title || '新会话'}</h1>
              : <strong title={current?.title}>{current?.title || '新会话'}</strong>}
          </div>
          {!desktop && (
            <div className="preview-banner" title="模型与系统工具在桌面应用中连接">
              <Monitor size={14} /> 桌面界面预览 <span>模型与系统工具在桌面应用中连接</span>
            </div>
          )}
          <div className="topbar-actions">
            {inspector.dirty && (!panelOpen || focusMode || inspector.panel !== 'files') &&
              <button className="unsaved-link" title={file?.path} onClick={() => {
                setFocusMode(false); setPanelOpen(true); inspector.setPanel('files');
              }}>● 未保存</button>}
            <span className="binding-note" title={deviceName + ' · ' + workspace + ' · 手动编辑和终端权限独立于模型只读设置'}>
              {deviceName}{current && !modelReadOnly ? ' · 按工具授权' : ''}
            </span>
            {(!current || modelReadOnly) && (
              <button
                type="button"
                className="read-mode"
                aria-label="模型只读"
                aria-pressed={modelReadOnly}
                disabled={!!current || running}
                title={
                  current
                    ? '此会话已锁定为模型只读。手动操作仍可用。'
                    : '仅允许模型检查文件、检索历史和记录任务。首次发送后锁定，手动操作仍可用。'
                }
                onClick={() =>
                  updateConversation(chatKey, view => ({ ...view, modelReadOnly: !view.modelReadOnly }))
                }
              >
                {current ? <LockKeyhole size={13} /> : <ShieldCheck size={14} />}
                模型只读
                {!current && <i aria-hidden="true" />}
              </button>
            )}
            <IconButton
              label={focusMode ? '退出专注模式' : '进入专注模式'}
              hint={shortcut + ' Shift E'}
              active={focusMode}
              onClick={() => setFocusMode(v => !v)}
            >
              {focusMode ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
            </IconButton>
            <IconButton
              label={panelOpen && !focusMode ? '隐藏详情' : '显示详情'}
              onClick={() => {
                setFocusMode(false);
                setPanelOpen(focusMode || !panelOpen);
              }}
              active={panelOpen && !focusMode}
            >
              {panelOpen && !focusMode ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
            </IconButton>
          </div>
        </header>

        <div className="work-area">
          <section className="conversation">
            <div
              className="conversation-scroll"
              ref={history.scrollRef}
              data-follow={history.atBottom || undefined}
              onScroll={history.handleScroll}
            >
              {activities.length === 0 ? (
                <WelcomeView
                  modelReadOnly={modelReadOnly}
                  modelConfigured={Boolean(modelId)}
                  workspace={workspace}
                  workspaceName={workspaceName}
                  deviceId={deviceId}
                  remoteDefault={config.deviceId !== 'local'}
                  sessions={sessions}
                  current={current}
                  onOpenSession={session => void openSession(session)}
                  onOpenModels={() => setSettings('models')}
                  onSelectWorkspace={() => void openProject()}
                  onChoosePrompt={quoteSelection}
                />
              ) : (
                <div className="messages">
                  {history.start > 0 && (
                    <button
                      type="button"
                      className="load-history"
                      aria-label="加载更早记录"
                      onClick={history.earlier}
                    >
                      加载更早记录 · {history.start} 条
                    </button>
                  )}
                  {groupReads(activities.slice(history.start, history.end)).map(group => {
                    const cards = group.map(item => (
                        <ActivityCard
                          item={item}
                          onBookmark={toggleBookmark}
                          onCheckOperation={checkOperation}
                          onRestoreDeleted={restoreDeleted}
                          restoreDisabled={anyRunning || terminalBusy || projectBusy || restoreBusy}
                          key={item.id}
                        />
                    ));
                    return group.length < 3 ? cards : (
                      <details className="read-group" key={group[0].id}>
                        <summary>已完成 {group.length} 次文件读取或检索 · 查看记录</summary>
                        {cards}
                      </details>
                    );
                  })}
                  {history.end !== undefined && (
                    <button
                      type="button"
                      className="load-history"
                      aria-label="加载较新记录"
                      onClick={history.newer}
                    >
                      加载较新记录 · {activities.length - history.end} 条
                    </button>
                  )}
                </div>
              )}
            </div>

            {pausedSearch === chatKey && !findMode && <div className="draft-tools">
              <button onClick={() => setFindMode('code')}>继续上次搜索</button>
              <button onClick={() => setPausedSearch(null)}>清除搜索</button>
            </div>}
            {chat.pendingDraft && <div className="action-strip" role="status">
              带入选择项目前的草稿到 {workspaceName}？
              <button disabled={!!chat.parked && !!(input || attachments.length || command)} onClick={() => updateConversation(chatKey, view => {
                const { pendingDraft, ...active } = view;
                return { ...active, ...pendingDraft, parked: input || attachments.length || command ? active : active.parked };
              })}>带入草稿</button>
              <button onClick={() => updateConversation(chatKey, view => ({ ...view, pendingDraft: undefined }))}>放弃此前草稿</button>
            </div>}
            {current && !connection && !running && <div className="action-strip">
              原模型连接已移除，历史会话保持原绑定。
              {!differentProject && (input || attachments.length > 0) && (
                <button onClick={() => {
                  const destination = draftKey(configRef.current);
                  const existing = conversations.chats.get(destination);
                  if (existing && (existing.input || existing.attachments.length || existing.command || existing.pendingDraft)) {
                    notify('当前项目已有草稿，请先处理后再复制。');
                    return;
                  }
                  if (bindingBusyRef.current) return;
                  selectConversation('', 0, { input, attachments, modelReadOnly });
                }}>复制到本项目新会话</button>
              )}
              <button onClick={() => setSettings('models')}>检查模型连接</button>
            </div>}
            {chat.recovery && !running && <div className="action-strip" role="status">
              发送中断，请先核对工具执行记录
              <button disabled={!!input || !!attachments.length} onClick={() => updateConversation(chatKey, view => ({
                ...view, ...view.recovery, recovery: undefined,
              }))}>恢复为草稿</button>
              <button onClick={() => setSettings('models')}>检查连接</button>
            </div>}
            {undo?.key === chatKey && input === undo.after && <div className="action-strip">
              已插入内容 <button onClick={() => setInput(undo.before)}>撤销插入</button>
            </div>}
            {!current && workspace && !running && !chat.pendingDraft && (input || attachments.length || command || chat.parked) &&
              <div className="draft-tools">
                <button onClick={() => updateConversation(chatKey, view => {
                  const { parked, ...active } = view;
                  return { ...(parked ?? emptyConversation), parked: active.input || active.attachments.length || active.command ? active : undefined };
                })}>{chat.parked ? '切回另一份草稿' : '保留草稿并另起空白'}</button>
              </div>}
            <Composer
              nextAction={!desktop ? '' : !workspace ? '选择项目' : !modelId ? '配置模型' : ''}
              hasFile={!!file}
              key={chatKey}
              pendingDraft={!!chat.pendingDraft}
              inputRef={inputRef}
              input={input}
              attachments={attachments}
              workspace={workspace}
              running={running}
              terminalBusy={terminalBusy}
              projectBusy={projectBusy || restoreBusy || !!chat.pendingDraft}
              status={status}
              queueSince={queueSince}
              chatAtBottom={history.atBottom}
              modelReadOnly={modelReadOnly}
              onInputChange={setInput}
              onAddImages={addImages}
              onRemoveAttachment={index =>
                updateConversation(chatKey, view => ({
                  ...view,
                  attachments: view.attachments.filter((_, i) => i !== index),
                }))
              }
              onContext={addContext}
              onSend={send}
              onStop={stop}
              onJumpLatest={() => latest(activities.length)}
            />
          </section>

          {(panelOpen || file || inspector.diff.data) && (
            <InspectorPanel
              key={JSON.stringify([workspace, deviceId])}
              chatKey={chatKey}
              inspector={inspector}
              deviceName={deviceName}
              workspaceName={workspaceName}
              running={running}
              checkpoint={chat.checkpoint}
              activities={activities}
              onJump={item => history.jump(activities, item)}
              onFind={() => setFindMode('code')}
              onQuote={quoteSelection}
              notify={notify}
              onOpenSettings={tab => setSettings(tab)}
            />
          )}
        </div>

        {terminalOpen && (!focusMode || terminalBusy || !!command) && (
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
            onStopCommand={stopCommand}
            onCopyTerminal={copyTerminal}
            onClearTerminal={clearTerminal}
            onClose={() => setTerminalOpen(false)}
          />
        )}

        <StatusBar
          {...{
            deviceName,
            connection,
            modelId,
            terminalOpen: terminalOpen && (!focusMode || terminalBusy || !!command),
            usage,
            metrics,
            queueSince,
            queueWaitMs,
            status,
            compaction,
          }}
          missingConnection={!!current && !connection}
          onToggleTerminal={() => {
            if (focusMode && !terminalBusy && !command) {
              setFocusMode(false);
              setTerminalOpen(true);
            } else setTerminalOpen(prev => !prev);
          }}
          onSettings={setSettings}
          update={
            desktop && !settings && !projectDialog && !sessionDialog && !findMode && !quotingFile
              ? update
              : undefined
          }
        />
      </main>

      {updateInstalling && (
        <div className="update-lock" role="status" aria-live="polite">
          <Loader2 size={18} className="spin" />
          正在安装更新，应用即将重启…
        </div>
      )}

      {shortcutsOpen && <ShortcutGuide modifier={shortcut} onClose={() => setShortcutsOpen(false)} />}
      {quotingFile && (
        <FileQuoteDialog
          key={chatKey}
          {...{ inspector, workspaceName, deviceName }}
          onClose={() => setQuotingFile(false)}
          onInsert={text => {
            setQuotingFile(false);
            quoteSelection(text);
          }}
        />
      )}
      {(findMode || pausedSearch === chatKey) && (
        <FindDialog
          suspended={!findMode}
          key={JSON.stringify([workspace, deviceId])}
          unsaved={inspector.dirty ? file?.path : undefined}
          onSaveFile={inspector.saveFile}
          onEdit={() => { setPausedSearch(chatKey); setFindMode(null); setFocusMode(false); setPanelOpen(true); inspector.setPanel('files'); }}
          initialMode={findMode === 'quote' ? 'messages' : findMode ?? 'code'}
          onQuote={
            findMode === 'quote'
              ? text => {
                  setFindMode(null);
                  quoteSelection(text);
                }
              : undefined
          }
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
            setFocusMode(false);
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
          session={current}
          onSave={next => {
            commitConfig(next);
            void refresh();
          }}
          onError={notify}
        />
      )}

      {projectDialog && (
        <EntryDialog
          key={`${projectDialog.project.id}:${projectDialog.action}`}
          entry={projectDialog}
          onClose={() => setProjectDialog(null)}
          onConfirm={manageProject}
        />
      )}

      {sessionDialog && (
        <EntryDialog
          key={sessionDialog.session.id}
          entry={sessionDialog}
          onClose={() => setSessionDialog(null)}
          onConfirm={manageSession}
        />
      )}

      {toast && (
        <div role={toast.tone === 'success' ? 'status' : 'alert'} className={'toast ' + toast.tone}>
          {toast.tone === 'success' ? <CircleCheck size={17} /> : <TriangleAlert size={17} />}
          <span>{toast.message}</span>
          <button type="button" aria-label="关闭提示" onClick={() => setToast(null)}>
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
