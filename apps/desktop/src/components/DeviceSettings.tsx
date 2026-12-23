import { FolderOpen, Loader2, Monitor, Radio, ShieldCheck, Trash2 } from 'lucide-react';
import type { SettingsPage } from './Settings';
import Report from './SettingsReport';
import { useState } from 'react';
import type { Config, Json } from '../types';
import { api, choosePath } from '../bridge';

export function usePairing() {
  const [invitation, setInvitation] = useState('');
  const [hostInvite, setHostInvite] = useState('');
  const [hostUrl, setHostUrl] = useState('wss://127.0.0.1:45455');
  const [hostStatus, setHostStatus] = useState<Json | null>(null);

  return {
    invitation,
    setInvitation,
    hostInvite,
    setHostInvite,
    hostUrl,
    setHostUrl,
    hostStatus,
    setHostStatus,
  };
}
interface Props extends SettingsPage {
  pairing: ReturnType<typeof usePairing>;
  saveConfiguration: () => Promise<Config>;
  refreshDevices: () => Promise<void>;
  dirtyDevice?: string;
}
export default function DeviceSettings({
  draft,
  setDraft,
  busy,
  task,
  onError,
  pairing,
  saveConfiguration,
  refreshDevices,
  dirtyDevice,
}: Props) {
  const {
    invitation,
    setInvitation,
    hostInvite,
    setHostInvite,
    hostUrl,
    setHostUrl,
    hostStatus,
    setHostStatus,
  } = pairing;
  async function startHost() {
    await task('host', async () => {
      await saveConfiguration();
      const result = await api('host_start', {
        advertisedUrl: hostUrl,
        workspace: draft.workspace,
      });
      setHostInvite(String(result.invitation));
      setHostStatus(result.status as Json);
    });
  }

  return (
    <>
      <p className="settings-intro">
        为新会话选择默认执行设备和项目。历史会话保留原设备与工作目录，模型连接可独立配置。
      </p>
      <div className="settings-card">
        <label className="field">
          执行设备
          <select
            value={draft.deviceId}
            onChange={e => setDraft(d => ({ ...d, deviceId: e.target.value, workspace: '' }))}
          >
            <option value="local">本机</option>
            {draft.devices.map(d => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.url}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          执行设备上的工作目录
          <div className="input-with-button">
            <input
              placeholder={
                draft.deviceId === 'local'
                  ? '选择本机项目目录'
                  : '例如 C:\\Projects\\app 或 /home/user/project'
              }
              value={draft.workspace}
              onChange={e => setDraft(d => ({ ...d, workspace: e.target.value }))}
            />
            <button
              type="button"
              disabled={draft.deviceId !== 'local'}
              aria-label="选择工作目录"
              onClick={() =>
                void task('folder', async () => {
                  const path = await choosePath(true);
                  if (path) setDraft(d => ({ ...d, workspace: path }));
                })
              }
            >
              <FolderOpen size={16} />
            </button>
          </div>
          <small>远端目录由执行设备解释。运行中的会话固定绑定原设备与目录。</small>
        </label>
        {draft.deviceId !== 'local' && (
          <button
            type="button"
            className="secondary-button"
            disabled={!!busy}
            onClick={() =>
              void task('shared-workspace', async () => {
                const caps = await api('device_capabilities', {
                  deviceId: draft.deviceId,
                });
                setDraft(d => ({
                  ...d,
                  workspace: String(caps.workspace || ''),
                }));
              })
            }
          >
            读取设备共享目录
          </button>
        )}
      </div>

      <div className="settings-card">
        <h3>
          <Monitor size={16} />
          配对远端电脑
        </h3>
        <p className="settings-intro">在另一台设备安装 Harness，进入执行设备模式，复制其一次性配对串。</p>
        <label className="field">
          一次性配对串
          <textarea
            rows={3}
            placeholder="粘贴远端设备生成的配对串…"
            value={invitation}
            onChange={e => setInvitation(e.target.value)}
          />
        </label>
        <button
          type="button"
          className="secondary-button"
          disabled={!!busy || !invitation}
          onClick={() =>
            void task('pair', async () => {
              await api('pair_device', { invitation });
              await refreshDevices();
              setInvitation('');
            })
          }
        >
          {busy === 'pair' ? <Loader2 className="spin" size={14} /> : <ShieldCheck size={14} />}
          校验证书并配对
        </button>
        {draft.devices.map(d => (
          <div className="device-row" key={d.id}>
            <Monitor size={16} />
            <div>
              <strong>{d.name}</strong>
              <small>{d.url}</small>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={`移除 ${d.name}`}
              disabled={!!busy || d.id === dirtyDevice}
              title={d.id === dirtyDevice ? '请先保存当前文件' : '配对关系将立即移除'}
              onClick={() =>
                void task('remove', async () => {
                  await api('remove_device', { deviceId: d.id });
                  await refreshDevices();
                })
              }
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>

      <details className="settings-card">
        <summary>
          <Radio size={16} />
          将本机作为执行设备 · 配对与主控授权
        </summary>
        <p className="settings-intro">
          请先选择本机和要共享的目录，在已登录的图形会话中运行。开启后，已配对主控可以操作所选工作目录、运行命令和使用桌面工具。
        </p>
        <label className="field">
          其他设备可访问的地址
          <input value={hostUrl} onChange={e => setHostUrl(e.target.value)} />
          <small>将 127.0.0.1 改为本机局域网 / VPN 地址，端口 45455。无需公网中继。</small>
        </label>
        <div className="action-row">
          <button
            type="button"
            className="secondary-button"
            disabled={!!busy || !draft.workspace || draft.deviceId !== 'local'}
            onClick={() => void startHost()}
          >
            <Radio size={14} />
            保存设置并生成配对串
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void task('host-status', async () => setHostStatus(await api('host_status')))}
          >
            状态
          </button>
          <button
            type="button"
            className="text-danger"
            onClick={() =>
              void task('host-stop', async () => {
                setHostStatus(await api('host_stop'));
                setHostInvite('');
              })
            }
          >
            停止服务
          </button>
        </div>
        {hostInvite && (
          <div className="invitation">
            <label>五分钟有效 · 仅可使用一次</label>
            <textarea readOnly value={hostInvite} />
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(hostInvite).catch(onError)}
            >
              复制配对串
            </button>
          </div>
        )}
        {hostStatus && (
          <>
            <Report value={hostStatus} />
            <div className="action-row">
              <button
                type="button"
                className="text-danger"
                onClick={() =>
                  void task('cancel-host', async () => {
                    await api('host_cancel_all');
                    setHostStatus(await api('host_status'));
                  })
                }
              >
                停止设备上的全部任务
              </button>
            </div>
            {Array.isArray(hostStatus.pairings) &&
              (hostStatus.pairings as Json[])
                .filter(p => !p.revokedAt)
                .map(pair => (
                  <div className="device-row" key={String(pair.id)}>
                    <Monitor size={14} />
                    <div>
                      <strong>已授权主控</strong>
                      <small>{String(pair.id)}</small>
                    </div>
                    <button
                      type="button"
                      className="text-danger"
                      onClick={() =>
                        void task('revoke-host', async () => {
                          await api('host_revoke', { deviceId: pair.id });
                          setHostStatus(await api('host_status'));
                        })
                      }
                    >
                      撤销并停止
                    </button>
                  </div>
                ))}
          </>
        )}
      </details>
    </>
  );
}
