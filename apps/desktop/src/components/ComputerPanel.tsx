import { ArrowUpRight, Camera, Eye, Monitor, X } from 'lucide-react';
import WorkbenchDialog from './WorkbenchDialog';
import { useState } from 'react';
import type { Inspector } from '../utils/useInspector';
export default function ComputerPanel({
  inspector,
  deviceName,
  onOpenSettings,
}: {
  inspector: Inspector;
  deviceName: string;
  onOpenSettings: (tab: string) => void;
}) {
  const { computer, computerKind, setComputerKind, workspace, enabled, observe } = inspector;
  const previewImage = computer.data?.image;
  const inspection = computer.data?.text;
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const disabled = computer.busy || !workspace || !enabled;
  const kind = computerKind === 'desktop' ? '原生桌面' : '浏览器';
  return (
    <>
      <div className="inspector-heading">
        <span title={workspace}>执行设备 · {deviceName}</span>
      </div>
      <div className="computer-controls">
        <select
          aria-label="电脑控制类型"
          value={computerKind}
          onChange={e => setComputerKind(e.target.value === 'desktop' ? 'desktop' : 'browser')}
        >
          <option value="desktop">原生桌面</option>
          <option value="browser">浏览器</option>
        </select>
        <button type="button" disabled={disabled} onClick={() => observe('observe')}>
          <Eye size={13} /> 观测
        </button>
        <button type="button" disabled={disabled} onClick={() => observe('screenshot')}>
          <Camera size={13} /> 截图
        </button>
      </div>
      {computer.busy && (
        <p className="panel-hint" role="status">
          正在读取{kind}…
        </p>
      )}
      {computer.error && (
        <p className="tool-error" role="alert">
          {computer.error}
        </p>
      )}
      {previewImage && (
        <button
          type="button"
          className="computer-preview-trigger"
          aria-label="放大查看截图"
          onClick={() => setLightboxOpen(true)}
        >
          <img className="computer-preview" src={previewImage} alt="当前执行设备的真实截图" />
        </button>
      )}
      {inspection ? (
        <pre className="inspection-content">{inspection}</pre>
      ) : (
        !computer.busy &&
        !computer.error && (
          <div className="inspector-empty">
            <Monitor size={28} strokeWidth={1.2} />
            <p>{!workspace ? '请先打开项目' : !enabled ? kind + '控制未启用' : '按需查看' + kind}</p>
            {workspace &&
              (enabled ? (
                <small>观测会读取界面信息，截图会获取画面。切换标签不会自动读取。</small>
              ) : (
                <button type="button" onClick={() => onOpenSettings('tools')}>
                  检查工具设置
                  <ArrowUpRight size={13} />
                </button>
              ))}
          </div>
        )
      )}
      {lightboxOpen && previewImage && (
        <WorkbenchDialog
          label="设备截图预览"
          className="image-lightbox"
          onClose={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            className="icon-button"
            aria-label="关闭截图预览"
            onClick={() => setLightboxOpen(false)}
          >
            <X size={16} />
          </button>
          <img src={previewImage} alt="当前执行设备的真实截图放大预览" />
        </WorkbenchDialog>
      )}
    </>
  );
}
