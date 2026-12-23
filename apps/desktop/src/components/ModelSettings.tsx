import {
  ArrowUpRight,
  Check,
  Cpu,
  Globe2,
  KeyRound,
  Loader2,
  Plus,
  Radio,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { SettingsPage } from './Settings';
import Report from './SettingsReport';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Config, Connection, EngineConfiguration, Json } from '../types';
import { api, choosePath, desktop } from '../bridge';
import LocalModelSettings from './LocalModelSettings';
import InferenceSettings from './InferenceSettings';
const managedConnectionId = 'managed-llama';
const defaultEngine: EngineConfiguration = {
  binaryPath: '',
  modelPath: '',
  projectorPath: '',
  chatTemplatePath: '',
  contextLength: 32768,
  port: 1235,
  gpuLayers: -1,
};

interface Props extends SettingsPage {
  selected: string;
  setSelected: (id: string) => void;
  pendingRemoval: Connection | null;
  setPendingRemoval: (c: Connection | null) => void;
  closedRef: RefObject<boolean>;
  diagnosisOperationRef: RefObject<string | null>;
  acceptSaved: (saved: Config) => void;
  saveModel: () => Promise<Config>;
  saveConfiguration: () => Promise<Config>;
}
export default function ModelSettings({
  selected,
  setSelected,
  pendingRemoval,
  setPendingRemoval,
  closedRef,
  diagnosisOperationRef,
  acceptSaved,
  saveModel, saveConfiguration,
  draft,
  setDraft,
  busy,
  task,
  onError,
}: Props) {
  const [report, setReport] = useState<Json | null>(null);
  const [models, setModels] = useState<Json[]>([]);
  const engine = { ...defaultEngine, ...draft.engineConfig };
  const [engineStatus, setEngineStatus] = useState<Json | null>(desktop ? null : { running: false });
  const [backend, setBackend] = useState(navigator.platform.toLowerCase().includes('mac') ? 'metal' : 'cpu');
  const [engineResult, setEngineResult] = useState<Json | null>(null);
  const connection = draft.connections.find(c => c.id === selected) || draft.connections[0];
  const managed = connection.id === managedConnectionId;
  const engineLocked = engineStatus === null || engineStatus.running === true;

  useEffect(() => {
    if (!desktop || !managed) return;
    let active = true;
    let refreshing = false;
    async function refresh(initial = false) {
      if (refreshing) return;
      refreshing = true;
      try {
        const status = await api('engine_status');
        if (active) setEngineStatus(status);
      } catch (error) {
        if (active) {
          setEngineStatus(null);
          if (initial) onError(error);
        }
      } finally {
        refreshing = false;
      }
    }
    void refresh(true);
    const interval = window.setInterval(() => void refresh(), 3000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [managed, onError]);

  function updateEngine(next: Partial<EngineConfiguration>) {
    setDraft(old => ({
      ...old,
      engineConfig: { ...defaultEngine, ...old.engineConfig, ...next },
    }));
  }

  function selectConnection(id: string) {
    setSelected(id);
    setModels([]);
    setReport(null);
  }

  function addLocalModel() {
    setDraft(old =>
      old.connections.some(c => c.id === managedConnectionId)
        ? old
        : {
            ...old,
            selectedConnectionId: old.connections.find(c => c.id === old.selectedConnectionId)?.model
              ? old.selectedConnectionId : managedConnectionId,
            connections: [
              ...old.connections,
              {
                id: managedConnectionId,
                name: '本地模型',
                baseUrl: `http://127.0.0.1:${engine.port}`,
                protocol: 'chat_completions',
                model: 'gemma-local',
                contextLength: engine.contextLength,
                backend: 'llama_cpp',
                modelFamily: 'auto',
                thinkingMode: 'auto',
              },
            ],
          },
    );
    selectConnection(managedConnectionId);
  }

  function addService() {
    const pending = draft.connections.find(c => c.name === '新服务' && !c.model.trim());
    if (pending) return selectConnection(pending.id);
    const id = crypto.randomUUID();
    setDraft(old => ({
      ...old,
      selectedConnectionId: old.connections.find(c => c.id === old.selectedConnectionId)?.model
        ? old.selectedConnectionId : id,
      connections: [
        ...old.connections,
        {
          id,
          name: '新服务',
          baseUrl: 'http://127.0.0.1:1234',
          protocol: 'chat_completions',
          model: '',
          contextLength: 8192,
        },
      ],
    }));
    selectConnection(id);
  }

  function updateConnection(next: Partial<Connection>) {
    setDraft(old => ({
      ...old,
      connections: old.connections.map(c => (c.id === connection.id ? { ...c, ...next } : c)),
    }));
  }

  function removeConnection() {
    if (!pendingRemoval || busy || (pendingRemoval.id === managedConnectionId && engineLocked)) {
      return;
    }
    const remaining = draft.connections.filter(c => c.id !== pendingRemoval.id);
    if (!remaining.length) return;
    setDraft(old => ({
      ...old,
      connections: remaining,
      selectedConnectionId:
        old.selectedConnectionId === pendingRemoval.id ? remaining[0].id : old.selectedConnectionId,
    }));
    selectConnection(remaining[0].id);
    setPendingRemoval(null);
  }

  async function discover() {
    await task('discover', async () => {
      const result = await api('discover', { connection });
      setReport(result);
      const modelEnvelope = result.models as Json | undefined;
      const nativeEnvelope = result.native as Json | undefined;
      const nativeData = nativeEnvelope?.data as Json | undefined;
      const nativeModels = Array.isArray(nativeData?.models) ? (nativeData.models as Json[]) : [];
      const candidate = Array.isArray(result.models) ? result.models : modelEnvelope?.data || result.data;
      const openAiModels = Array.isArray(candidate) ? (candidate as Json[]) : [];
      const items = openAiModels.map(model => ({
        ...model,
        ...nativeModels.find(
          n =>
            n.key === model.id ||
            (Array.isArray(n.loaded_instances) && n.loaded_instances.some((v: Json) => v.id === model.id)),
        ),
      }));
      for (const native of nativeModels) {
        if (!items.some(m => m.id === native.key || m.key === native.key)) {
          items.push({ ...native, id: native.key });
        }
      }
      setModels(items);
      if (items.length === 1 && !connection.model?.trim()) selectModel(items[0]);
    });
  }

  function selectModel(model: Json) {
    const loaded = Array.isArray(model.loadedInstances)
      ? model.loadedInstances
      : Array.isArray(model.loaded_instances)
        ? model.loaded_instances
        : [];
    const instance = loaded.find((item: Json) => item.id === model.id) || loaded[0];
    const context = instance?.config?.context_length || model.loadedContextLength || model.contextLength;
    updateConnection({
      model: String(instance?.id || model.id || model.key || model.model || ''),
      modelFamily: 'auto',
      thinkingMode: 'auto',
      temperature: null,
      topP: null,
      topK: null,
      minP: null,
      seed: null,
      ...(typeof context === 'number'
        ? {
            contextLength: context,
            ...(connection.maxOutputTokens && connection.maxOutputTokens > context / 2
              ? { maxOutputTokens: null }
              : {}),
          }
        : {}),
    });
  }

  async function pickEnginePath(field: 'binaryPath' | 'modelPath' | 'projectorPath' | 'chatTemplatePath') {
    try {
      const picked = await choosePath(false);
      if (picked) updateEngine({ [field]: picked });
    } catch (error) {
      onError(error);
    }
  }

  return (
    <>
      {' '}
      <fieldset className="model-configuration" disabled={!!busy}>
        <p className="settings-intro">
          默认模型用于新会话。修改已有连接会影响使用它的所有会话。
        </p>

        <div className="model-source-actions">
          <button type="button" onClick={addLocalModel}>
            <Server size={19} />
            <span>
              <strong>加载本地模型</strong>
              <small>选择 GGUF，由 Harness 管理运行</small>
            </span>
            <Plus size={15} />
          </button>
          <button type="button" onClick={addService}>
            <Globe2 size={19} />
            <span>
              <strong>连接已有服务</strong>
              <small>LM Studio 或其他兼容 API</small>
            </span>
            <Plus size={15} />
          </button>
        </div>

        <div className="connection-tabs" aria-label="已添加的模型与服务">
          {draft.connections.map(c => (
            <button
              type="button"
              className={connection.id === c.id ? 'selected' : ''}
              aria-pressed={connection.id === c.id}
              key={c.id}
              onClick={() => selectConnection(c.id)}
            >
              {c.id === managedConnectionId ? <Server size={13} /> : <Globe2 size={13} />}
              {c.name}
              {draft.selectedConnectionId === c.id && <Check size={12} />}
            </button>
          ))}
        </div>

        <div className="settings-card">
          <div className="field-row name-default-row">
            <label>
              名称
              <input
                aria-label="模型或服务名称"
                value={connection.name}
                onChange={e => updateConnection({ name: e.target.value })}
              />
            </label>
            <label className="check-field">
              <input
                type="radio"
                name="default-connection"
                checked={draft.selectedConnectionId === connection.id}
                onChange={() => setDraft(d => ({ ...d, selectedConnectionId: connection.id }))}
              />
              作为默认模型
            </label>
          </div>

          {managed ? (
            <LocalModelSettings
              config={engine}
              backend={backend}
              busy={busy}
              status={engineStatus}
              result={engineResult}
              onChange={updateEngine}
              onBackendChange={setBackend}
              onPath={field => void pickEnginePath(field)}
              onInstall={() =>
                void task('install', async () => {
                  const result = await api('engine_install', { backend });
                  updateEngine({ binaryPath: String(result.binaryPath) });
                  setEngineResult(result);
                })
              }
              onStart={() =>
                void task('start-engine', async () => {
                  await saveConfiguration();
                  if (closedRef.current) return;
                  const result = await api('engine_start', { config: engine });
                  const snapshot = await api<{ config: Config }>('snapshot');
                  acceptSaved(snapshot.config);
                  if (!closedRef.current) {
                    setEngineStatus(result);
                    setEngineResult(result);
                    selectConnection(managedConnectionId);
                  }
                })
              }
              onStop={() =>
                void task('engine-stop', async () => {
                  const result = await api('engine_stop');
                  setEngineStatus(result);
                  setEngineResult(result);
                })
              }
              onInspect={() =>
                void task('inspect-gguf', async () =>
                  setEngineResult(await api('inspect_gguf', { path: engine.modelPath })),
                )
              }
              onLog={() => void task('engine-log', async () => setEngineResult(await api('engine_log')))}
              onRefresh={() =>
                void task('engine-status', async () => setEngineStatus(await api('engine_status')))
              }
            />
          ) : (
            <>
              <div className="field-row">
                <label>
                  接口协议
                  <select
                    value={connection.protocol}
                    onChange={e =>
                      updateConnection({
                        protocol: e.target.value,
                        ...(e.target.value === 'responses' ? { topK: null, minP: null, seed: null } : {}),
                      })
                    }
                  >
                    <option value="lmstudio">LM Studio</option>
                    <option value="chat_completions">Chat Completions</option>
                    <option value="responses">Responses</option>
                  </select>
                </label>
                <label>
                  服务地址
                  <input
                    aria-label="服务地址"
                    placeholder="http://192.168.1.10:1234"
                    value={connection.baseUrl}
                    onChange={e => updateConnection({ baseUrl: e.target.value })}
                  />
                  <small>支持 http(s) 根地址或 /v1。</small>
                </label>
              </div>

              <div className="field-row model-row">
                <label>
                  模型 ID
                  <input
                    aria-label="模型 ID"
                    placeholder="发现模型，或手动填写"
                    value={connection.model}
                    onChange={e =>
                      updateConnection({
                        model: e.target.value,
                        modelFamily: 'auto',
                        thinkingMode: 'auto',
                        temperature: null,
                        topP: null,
                        topK: null,
                        minP: null,
                        seed: null,
                      })
                    }
                  />
                </label>
                <button type="button" className="secondary-button" onClick={() => void discover()}>
                  {busy === 'discover' ? <Loader2 className="spin" size={14} /> : <Radio size={14} />}
                  发现模型
                </button>
              </div>

              {models.length > 0 && (
                <div className="discovered-models">
                  {models.map((model, i) => (
                    <button type="button" key={i} onClick={() => selectModel(model)}>
                      <Cpu size={14} />
                      <span>{String(model.displayName || model.display_name || model.id || model.key)}</span>
                      <ArrowUpRight size={12} />
                    </button>
                  ))}
                </div>
              )}
              <label className="field">
                API 密钥 <span className="optional">可选</span>
                <div className="input-icon">
                  <KeyRound size={15} />
                  <input
                    type="password"
                    autoComplete="off"
                    placeholder="留空则保留已保存的密钥"
                    value={connection.apiKey || ''}
                    onChange={e => updateConnection({ apiKey: e.target.value })}
                  />
                </div>
              </label>

            </>
          )}
        </div>

        <InferenceSettings
          {...{
            connection,
            managed,
            engine,
            engineLocked,
            engineStatus,
            busy,
            updateEngine,
            updateConnection,
          }}
        />
        <div className="profile-notice">
          <Cpu size={19} />
          <div>
            <strong>预设适配目标：Gemma 4 26B A4B · Heretic I1</strong>
            <p>
              这是适配参考，不代表已连接该模型。适配认证关联具体量化、模板和后端版本；诊断会实际测试函数回灌及图像输入。
            </p>
          </div>
        </div>

        <div className="action-row">
          <button
            type="button"
            className="secondary-button"
            title="仅保存当前连接。诊断将测试工具和图片能力。"
            disabled={!!busy || !connection.model?.trim() || (managed && engineStatus?.ready !== true)}
            onClick={() =>
              void task('diagnose', async () => {
                const saved = await saveModel();
                if (closedRef.current) return;
                const savedConnection = saved.connections.find(c => c.id === connection.id);
                if (!savedConnection) throw new Error('保存后的模型连接不存在');
                const operationId = crypto.randomUUID();
                diagnosisOperationRef.current = operationId;
                try {
                  const result = await api('diagnose', {
                    connection: savedConnection,
                    operationId,
                  });
                  if (diagnosisOperationRef.current === operationId && !closedRef.current) {
                    setReport(result);
                  }
                } catch (error) {
                  if (diagnosisOperationRef.current === operationId && !closedRef.current) {
                    throw error;
                  }
                } finally {
                  if (diagnosisOperationRef.current === operationId) {
                    diagnosisOperationRef.current = null;
                  }
                }
              })
            }
          >
            {busy === 'diagnose' ? <Loader2 size={14} className="spin" /> : <ShieldCheck size={15} />}
            保存并运行诊断
          </button>
          {draft.connections.length > 1 && (
            <button
              type="button"
              className="text-danger"
              disabled={managed && engineLocked}
              onClick={() => setPendingRemoval(connection)}
            >
              <Trash2 size={13} />
              移除模型或服务
            </button>
          )}
        </div>

        {report && <Report value={report} />}
      </fieldset>
      {pendingRemoval && (
        <ConnectionRemovalDialog
          connection={pendingRemoval}
          disabled={!!busy || (pendingRemoval.id === managedConnectionId && engineLocked)}
          onCancel={() => setPendingRemoval(null)}
          onConfirm={removeConnection}
        />
      )}
    </>
  );
}
function ConnectionRemovalDialog({
  connection,
  disabled,
  onCancel,
  onConfirm,
}: {
  connection: Connection;
  disabled: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="connection-removal-dialog"
      role="alertdialog"
      aria-labelledby="connection-removal-title"
      aria-describedby="connection-removal-description"
      onCancel={event => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h2 id="connection-removal-title">
        <Trash2 size={18} />
        移除模型或服务？
      </h2>
      <p id="connection-removal-description">
        确定要移除“{connection.name}”吗？保存设置后生效，之后可以重新添加。
      </p>
      <footer>
        <button type="button" className="secondary-button" autoFocus onClick={onCancel}>
          取消
        </button>
        <button
          type="button"
          className="secondary-button confirm-removal"
          disabled={disabled}
          onClick={onConfirm}
        >
          <Trash2 size={14} />
          确认移除
        </button>
      </footer>
    </dialog>
  );
}
