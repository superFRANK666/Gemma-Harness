import {
  Braces,
  Check,
  Cpu,
  Loader2,
  Monitor,
  Palette,
  RefreshCw,
  Settings2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { Config, Connection, Session } from '../types';
import { api, desktop } from '../bridge';
import ModelSettings from './ModelSettings';
import DeviceSettings, { usePairing } from './DeviceSettings';
import ToolSettings, { useExtensionDraft } from './ToolSettings';
export interface SettingsPage {
  draft: Config;
  setDraft: Dispatch<SetStateAction<Config>>;
  busy: string;
  task: (name: string, job: () => Promise<void>) => Promise<void>;
  onError: (error: unknown) => void;
}
import { applyAppearance, normalizeAppearance } from '../appearance';
import AppearanceSettings from './AppearanceSettings';
import { VersionControl, type UpdateController } from './UpdateControl';

interface Props {
  initialTab: string;
  session?: Session | null;
  dirtyEditor: { workspace: string; deviceId: string; path: string } | null;
  config: Config;
  onClose: () => void;
  onSave: (config: Config) => void;
  onError: (error: unknown) => void;
  update: UpdateController;
  onDirtyChange: (dirty: boolean) => void;
}

const tabs = [
  { id: 'models', label: '模型与推理', icon: <Cpu size={17} /> },
  { id: 'devices', label: '执行设备', icon: <Monitor size={17} /> },
  { id: 'tools', label: '工具与扩展', icon: <Braces size={17} /> },
  { id: 'appearance', label: '外观', icon: <Palette size={17} /> },
  { id: 'version', label: '版本与控制', icon: <RefreshCw size={17} /> },
];

export default function Settings({
  initialTab,
  session,
  dirtyEditor,
  config,
  onClose,
  onSave,
  onError,
  update,
  onDirtyChange,
}: Props) {
  const [tab, setTab] = useState(initialTab === 'engine' ? 'models' : initialTab);
  const [draft, setDraft] = useState<Config>(structuredClone(config));
  const [selected, setSelected] = useState(session?.connectionId || config.selectedConnectionId);
  const [pendingRemoval, setPendingRemoval] = useState<Connection | null>(null);
  const [busy, setBusy] = useState('');
  const [discardTarget, setDiscardTarget] = useState('');

  const pairing = usePairing();
  const { invitation, hostInvite, hostUrl } = pairing;
  const extension = useExtensionDraft();
  const { mcpName, mcpCommand, mcpArgs } = extension;

  const content = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    navigation.current?.querySelector<HTMLButtonElement>('[aria-current]')?.focus({ preventScroll: true });
  }, []);
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [tab]);

  const savedConfigRef = useRef(config);
  useLayoutEffect(() => {
    savedConfigRef.current = config;
  }, [config]);

  useLayoutEffect(() => {
    onDirtyChange(
      JSON.stringify(draft) !== JSON.stringify(savedConfigRef.current) ||
        !!busy ||
        !!invitation ||
        !!hostInvite ||
        hostUrl !== 'wss://127.0.0.1:45455' ||
        !!mcpName ||
        !!mcpCommand ||
        mcpArgs !== '[]',
    );
  }, [draft, busy, invitation, hostInvite, hostUrl, mcpName, mcpCommand, mcpArgs, config, onDirtyChange]);

  useEffect(() => () => onDirtyChange(true), [onDirtyChange]);
  useLayoutEffect(() => applyAppearance(draft.appearance), [draft.appearance]);
  useLayoutEffect(
    () => () => {
      applyAppearance(savedConfigRef.current.appearance);
    },
    [],
  );

  const diagnosisOperationRef = useRef<string | null>(null);
  const closedRef = useRef(false);

  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
      const operationId = diagnosisOperationRef.current;
      diagnosisOperationRef.current = null;
      if (operationId) void api('interrupt', { sessionId: operationId }).catch(() => {});
    };
  }, []);

  const closeSettingsRef = useRef<() => void>(() => {});
  function closeSettings() {
    closedRef.current = true;
    const operationId = diagnosisOperationRef.current;
    diagnosisOperationRef.current = null;
    if (operationId) void api('interrupt', { sessionId: operationId }).catch(onError);
    applyAppearance(savedConfigRef.current.appearance);
    onClose();
  }
  closeSettingsRef.current = closeSettings;

  useEffect(() => {
    const onEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && !busy && !pendingRemoval) {
        event.preventDefault();
        closeSettingsRef.current();
      }
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [busy, pendingRemoval]);

  async function task(name: string, job: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    try {
      await job();
    } catch (error) {
      onError(error);
    } finally {
      setBusy('');
    }
  }

  function acceptSaved(saved: Config) {
    savedConfigRef.current = saved;
    onSave(saved);
    if (!closedRef.current) setDraft(saved);
  }

  const destination = JSON.stringify([draft.deviceId, draft.workspace, dirtyEditor?.path]);
  const changesBinding =
    !session &&
    dirtyEditor &&
    (dirtyEditor.workspace !== draft.workspace || dirtyEditor.deviceId !== draft.deviceId);

  async function saveConfiguration() {
    if (changesBinding && discardTarget !== destination) {
      throw new Error('切换工作目录或设备将关闭当前文件。请取消设置并保存文件，或确认放弃修改。');
    }
    const saved = await api<Config>('save_settings', { config: draft });
    acceptSaved(saved);
    return saved;
  }

  async function save() {
    await task('save', async () => {
      const { appearance: _draftAppearance, ...draftSettings } = draft;
      const { appearance: _savedAppearance, ...savedSettings } = savedConfigRef.current;
      const appearanceChanged =
        JSON.stringify(normalizeAppearance(draft.appearance)) !==
        JSON.stringify(normalizeAppearance(savedConfigRef.current.appearance));
      const onlyAppearance =
        JSON.stringify(draftSettings) === JSON.stringify(savedSettings) &&
        (appearanceChanged || tab === 'appearance');
      if (onlyAppearance) {
        const saved = await api<Config>('save_appearance', {
          appearance: normalizeAppearance(draft.appearance),
        });
        acceptSaved(saved);
      } else {
        await saveConfiguration();
      }
      if (!closedRef.current) closeSettings();
    });
  }

  async function refreshDevices() {
    const { config: next } = await api<{ config: Config }>('snapshot');
    const previous = savedConfigRef.current;
    savedConfigRef.current = next;
    onSave(next);
    setDraft(d => {
      const removed = d.deviceId !== 'local' && !next.devices.some(device => device.id === d.deviceId);
      const same = d.deviceId === previous.deviceId && d.workspace === previous.workspace;
      return {
        ...d,
        devices: next.devices,
        ...(removed || same ? { deviceId: next.deviceId, workspace: next.workspace } : {}),
      };
    });
  }
  const page = { draft, setDraft, busy, task, onError };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) closeSettings();
      }}
    >
      <section className="settings-modal" role="dialog" aria-modal="true" aria-label="设置与连接">
        <aside className="settings-sidebar">
          <div className="settings-brand">
            <Settings2 size={18} />
            设置与连接
          </div>
          <nav aria-label="设置栏目" ref={navigation}>
            {tabs.map(t => (
              <button
                type="button"
                aria-current={tab === t.id ? 'page' : undefined}
                key={t.id}
                disabled={!!busy}
                onClick={() => setTab(t.id)}
              >
                {t.icon}
                {t.label}
              </button>
            ))}
          </nav>
          <div className="settings-local">
            <ShieldCheck size={18} />
            <strong>本机凭据保护</strong>
            <span>API 密钥与配对凭据保存在操作系统凭据库。</span>
          </div>
        </aside>

        <div className="settings-main">
          <header>
            <h2>{tabs.find(t => t.id === tab)?.label}</h2>
            <button type="button" className="icon-button" aria-label="关闭设置" onClick={closeSettings}>
              <X size={19} />
            </button>
          </header>

          <div className="settings-content" ref={content}>
            {tab === 'version' && <VersionControl update={update} />}
            {tab === 'appearance' && (
              <AppearanceSettings
                value={normalizeAppearance(draft.appearance)}
                onChange={appearance => setDraft(current => ({ ...current, appearance }))}
              />
            )}

            {session && (tab === 'devices' || tab === 'models') && (
              <p className="settings-session-note">
                {tab === 'devices'
                  ? '当前会话仍在 ' +
                    (config.devices.find(d => d.id === session.deviceId)?.name ||
                      (session.deviceId === 'local' ? '本机' : '远端')) +
                    ' · ' +
                    session.workspace
                  : '当前会话连接 · ' +
                    (config.connections.find(c => c.id === session.connectionId)?.name ||
                      '原连接已移除，请为新会话选择模型')}
              </p>
            )}
            {tab === 'models' && (
              <ModelSettings
                {...page}
                {...{
                  selected,
                  setSelected,
                  pendingRemoval,
                  setPendingRemoval,
                  closedRef,
                  diagnosisOperationRef,
                  acceptSaved,
                  saveConfiguration,
                }}
              />
            )}
            {tab === 'devices' && (
              <DeviceSettings
                {...page}
                {...{ pairing, saveConfiguration, refreshDevices }}
                dirtyDevice={dirtyEditor?.deviceId}
              />
            )}
            {tab === 'tools' && <ToolSettings {...page} saved={config} extension={extension} />}
          </div>

          <footer>
            <span>
              {changesBinding ? (
                <label className="discard-editor" title={dirtyEditor.path}>
                  <input
                    type="checkbox"
                    checked={discardTarget === destination}
                    onChange={e => setDiscardTarget(e.target.checked ? destination : '')}
                  />
                  切换时放弃当前文件的未保存修改
                </label>
              ) : (
                <>
                  <ShieldCheck size={12} />
                  {desktop ? '设置仅保存在本机' : '浏览器预览 · 系统功能需桌面应用'}
                </>
              )}
            </span>
            <button type="button" className="secondary-button" onClick={closeSettings}>
              取消
            </button>
            <button type="button" className="primary-button" disabled={!!busy} onClick={() => void save()}>
              {busy === 'save' ? <Loader2 size={14} className="spin" /> : <Check size={14} />}
              保存设置
            </button>
          </footer>
        </div>
      </section>
    </div>
  );
}
