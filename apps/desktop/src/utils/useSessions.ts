import { useCallback, useState, useRef, type RefObject } from 'react';
import { api } from '../bridge';
import type { Activity, Config, Json, Session, Notify } from '../types';
import { useHistoryWindow } from './useHistoryWindow';
import { buildActivitiesFromEvents } from './sessionEvents';
import {
  emptyConversation,
  emptyActivities,
  releaseConversationHistory,
  type Conversation,
} from './conversation';

export type SessionAction = 'rename' | 'delete';
export type WorkBinding = Pick<Config, 'workspace' | 'deviceId'>;
export const sameProject = (a: WorkBinding, b: WorkBinding) =>
  a.workspace === b.workspace && a.deviceId === b.deviceId;
export const draftKey = ({ workspace, deviceId }: WorkBinding) =>
  JSON.stringify(['draft', deviceId, workspace]);

export interface Navigation {
  bindingBusyRef: RefObject<boolean>;
  hasActiveWork: () => boolean;
  notify: Notify;
}

export function useSessions({
  configRef,
  bindingBusyRef,
  hasActiveWork,
  notify,
  inputRef,
}: Navigation & {
  configRef: RefObject<Config>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [sessionDialog, setSessionDialog] = useState<{
    session: Session;
    action: SessionAction;
  } | null>(null);
  const [conversations, setConversations] = useState(() => {
    return { selected: '', chats: new Map<string, Conversation>() };
  });
  const chatKey = conversations.selected || draftKey(configRef.current);
  const chat = conversations.chats.get(chatKey) ?? emptyConversation;

  const current = chat.session;
  const config = configRef.current;
  const workspace = current?.workspace || config.workspace;
  const deviceId = current?.deviceId || config.deviceId;
  const visibleBinding = useRef({ workspace, deviceId, dirty: false });
  const activities = chat.activities ?? emptyActivities;
  const runningChats = new Set<string>();
  for (const [key, view] of conversations.chats) {
    if (view.running) runningChats.add(key);
  }
  const anyRunning = runningChats.size > 0;

  const history = useHistoryWindow(activities, chatKey);
  const { latest } = history;
  const navigationRevision = useRef(0);
  const sessionListRevision = useRef(0);
  const bookmarkWrites = useRef(new Set<number>());
  const updateConversation = useCallback((key: string, update: (view: Conversation) => Conversation) => {
    setConversations(state => {
      const stored = state.chats.get(key);
      if (!stored && key !== (state.selected || draftKey(configRef.current))) return state;
      const previous = stored ?? emptyConversation;
      const next = update(previous);
      if (previous === next) return state;
      return { ...state, chats: new Map(state.chats).set(key, next) };
    });
  }, []);

  const selectConversation = useCallback(
    (key: string, activityCount = 0, restored?: Partial<Conversation>) => {
      navigationRevision.current += 1;
      latest(activityCount);
      setConversations(state => {
        const chats = new Map(state.chats);
        if (state.selected && state.selected !== key) {
          releaseConversationHistory(chats, state.selected);
        }
        if (restored) chats.set(key, { ...(chats.get(key) ?? emptyConversation), ...restored });
        return { ...state, selected: key, chats };
      });
    },
    [latest],
  );

  const startNewChat = useCallback(() => {
    if (bindingBusyRef.current) {
      notify('请先停止当前任务或终端命令，再新建会话');
      return;
    }
    const latestConfig = configRef.current;
    const binding = visibleBinding.current;
    if (binding.dirty && !sameProject(binding, latestConfig)) {
      notify('请先保存编辑内容，再新建会话');
      return;
    }
    selectConversation('');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [notify, selectConversation]);

  const toggleBookmark = useCallback(
    async (item: Activity) => {
      const { seq } = item;
      if (!seq || bookmarkWrites.current.has(seq)) return;
      bookmarkWrites.current.add(seq);
      const bookmarked = !item.bookmarked;
      try {
        await api('set_message_bookmark', { sessionId: chatKey, seq, bookmarked });
        updateConversation(chatKey, view =>
          !view.activities
            ? view
            : {
                ...view,
                activities: view.activities.map(entry =>
                  entry.seq === seq ? { ...entry, bookmarked } : entry,
                ),
              },
        );
      } catch (error) {
        notify(error);
      } finally {
        bookmarkWrites.current.delete(seq);
      }
    },
    [chatKey, notify, updateConversation],
  );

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
      return binding.dirty && !sameProject(binding, session);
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
        deletingCurrent &&
        visibleBinding.current.dirty &&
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
      notify('会话已删除', 'success');
      return;
    }
    await api('rename_session', { sessionId: session.id, title });
    sessionListRevision.current += 1;
    setSessions(old => old.map(s => (s.id === session.id ? { ...s, title } : s)));
    updateConversation(session.id, view =>
      view.session ? { ...view, session: { ...view.session, title } } : view,
    );
    notify('会话标题已更新', 'success');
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
      notify('会话记录已导出', 'success');
    } catch (error) {
      notify(error);
    }
  }

  return {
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
  };
}
