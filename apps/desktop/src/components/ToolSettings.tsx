import { ArrowDownToLine, Braces, Globe2, Loader2, Monitor, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import type { SettingsPage } from './Settings';
import Report from './SettingsReport';
import { useState } from 'react';
import type { Config, Json } from '../types';
import { api } from '../bridge';
export function useExtensionDraft() {
  const [mcpName, setMcpName] = useState('');
  const [mcpCommand, setMcpCommand] = useState('');
  const [mcpArgs, setMcpArgs] = useState('[]');

  return { mcpName, setMcpName, mcpCommand, setMcpCommand, mcpArgs, setMcpArgs };
}
export default function ToolSettings({
  draft,
  setDraft,
  busy,
  task,
  onError,
  saved,
  extension,
}: SettingsPage & { saved: Config; extension: ReturnType<typeof useExtensionDraft> }) {
  const { mcpName, setMcpName, mcpCommand, setMcpCommand, mcpArgs, setMcpArgs } = extension;
  const [report, setReport] = useState<Json | null>(null);
  const changed = draft.deviceId !== saved.deviceId || draft.workspace !== saved.workspace;
  return (
    <>
      <p className="settings-intro">
        编程工具在选定设备执行。桌面操作还需要操作系统授权；启用功能并不表示权限或模型视觉已经通过验收。
      </p>
      <div className="settings-card">
        {(
          [
            {
              id: 'terminal',
              icon: <Braces size={19} />,
              title: '终端与命令',
              detail: '从工作目录启动系统 Shell，保存输出与退出状态。',
            },
            {
              id: 'browser',
              icon: <Globe2 size={19} />,
              title: '浏览器控制',
              detail: 'Playwright 独立浏览器，通过当前元素引用观察与操作。',
            },
            {
              id: 'desktop',
              icon: <Monitor size={19} />,
              title: '原生桌面控制',
              detail: '无障碍树、截图与键鼠；仅向当前选定设备发送动作。',
            },
          ] as const
        ).map(t => (
          <div className="permission-row" key={t.id}>
            <span>{t.icon}</span>
            <div>
              <strong>{t.title}</strong>
              <p>{t.detail}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={draft.toolPermissions[t.id]}
              aria-label={t.title}
              className={`toggle ${draft.toolPermissions[t.id] ? 'on' : ''}`}
              onClick={() =>
                setDraft(d => ({
                  ...d,
                  toolPermissions: {
                    ...d.toolPermissions,
                    [t.id]: !d.toolPermissions[t.id],
                  },
                }))
              }
            >
              <i />
            </button>
          </div>
        ))}
        <div className="action-row">
          <button
            type="button"
            className="secondary-button"
            disabled={!!busy || changed || !saved.workspace}
            onClick={() =>
              void task('capabilities', async () => {
                setReport(await api('capabilities'));
              })
            }
          >
            <ShieldCheck size={14} />
            检查设备能力
          </button>
          <button
            type="button"
            className="secondary-button"
            disabled={!!busy || changed || !saved.workspace || draft.deviceId !== 'local'}
            onClick={() =>
              void task('browser-install', async () => {
                setReport(await api('browser_setup'));
              })
            }
          >
            {busy === 'browser-install' ? (
              <Loader2 className="spin" size={14} />
            ) : (
              <ArrowDownToLine size={14} />
            )}
            安装浏览器组件
          </button>
        </div>
        <small className="setup-hint">
          {changed
            ? '设备或目录已修改，请先保存后再检查或安装。'
            : !saved.workspace
              ? '请先打开项目。'
              : '检查使用已保存的设备与权限，不会保存本页修改。安装会下载 Chromium，远端需在设备本机安装。'}
        </small>
        {report && <Report value={report} />}
      </div>

      <details className="settings-card">
        <summary>
          <Braces size={16} />
          MCP 扩展 · stdio　{draft.mcpServers.length} 个服务
        </summary>
        <p className="settings-intro">
          MCP 服务按需发现；无法转换的工具会单独标记，不影响其他工具和普通对话。
        </p>
        {draft.mcpServers.map(server => (
          <div className="device-row" key={server.id}>
            <Braces size={16} />
            <div>
              <strong>{server.name}</strong>
              <small>
                {server.command} {server.args.join(' ')}
              </small>
            </div>
            <button
              type="button"
              className={`toggle ${server.enabled ? 'on' : ''}`}
              role="switch"
              aria-label={server.name}
              aria-checked={server.enabled}
              onClick={() =>
                setDraft(d => ({
                  ...d,
                  mcpServers: d.mcpServers.map(s => (s.id === server.id ? { ...s, enabled: !s.enabled } : s)),
                }))
              }
            >
              <i />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`删除 ${server.name}`}
              onClick={() =>
                setDraft(d => ({
                  ...d,
                  mcpServers: d.mcpServers.filter(s => s.id !== server.id),
                }))
              }
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
        <div className="field-row">
          <label>
            名称
            <input value={mcpName} onChange={e => setMcpName(e.target.value)} placeholder="例如 项目知识库" />
          </label>
          <label>
            可执行文件
            <input
              value={mcpCommand}
              onChange={e => setMcpCommand(e.target.value)}
              placeholder="可执行文件绝对路径"
            />
          </label>
        </div>
        <label className="field">
          参数 · JSON 数组
          <input value={mcpArgs} onChange={e => setMcpArgs(e.target.value)} placeholder={'["server.js"]'} />
        </label>
        <button
          type="button"
          className="secondary-button"
          disabled={!mcpName || !mcpCommand}
          onClick={() => {
            try {
              const args: unknown = JSON.parse(mcpArgs);
              if (!Array.isArray(args) || args.some(x => typeof x !== 'string')) {
                throw new Error('参数必须是字符串数组');
              }
              setDraft(d => ({
                ...d,
                mcpServers: [
                  ...d.mcpServers,
                  {
                    id: crypto.randomUUID(),
                    name: mcpName,
                    command: mcpCommand,
                    args,
                    enabled: true,
                  },
                ],
              }));
              setMcpName('');
              setMcpCommand('');
              setMcpArgs('[]');
            } catch (error) {
              onError(error);
            }
          }}
        >
          <Plus size={14} />
          添加扩展
        </button>
      </details>
    </>
  );
}
