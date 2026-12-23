import { Check, Monitor, Moon, RotateCcw, Sun } from 'lucide-react';
import type { AppearanceConfig } from '../types';
import { DEFAULT_APPEARANCE } from '../appearance';

const themes = [
  { id: 'light', label: '浅色', icon: Sun },
  { id: 'dark', label: '深色', icon: Moon },
  { id: 'system', label: '跟随系统', icon: Monitor },
] as const;

const accents = [
  { id: 'sage', label: '鼠尾草绿' },
  { id: 'blue', label: '海蓝' },
  { id: 'violet', label: '紫罗兰' },
  { id: 'amber', label: '琥珀' },
] as const;

function ThemePreview({ theme }: { theme: AppearanceConfig['theme'] }) {
  const modes = theme === 'system' ? ['light', 'dark'] : [theme];
  return (
    <span className="theme-thumbnail" aria-hidden="true">
      {modes.map(mode => (
        <span className={'theme-sample ' + mode} key={mode}>
          <span className="sample-sidebar"><i /><i /><i /><i /></span>
          <span className="sample-chat"><i /><i /><i /><i /></span>
        </span>
      ))}
    </span>
  );
}

function sizes(min: number) {
  return Array.from({ length: 19 - min }, (_, i) => (
    <option key={min + i} value={min + i}>{min + i} px</option>
  ));
}

export default function AppearanceSettings({ value, onChange }: {
  value: AppearanceConfig;
  onChange: (value: AppearanceConfig) => void;
}) {
  function update(next: Partial<AppearanceConfig>) {
    onChange({ ...value, ...next });
  }
  return (
    <div className="appearance-settings">
      <div className="appearance-intro">
        <p className="settings-intro">更改会即时预览。保存后在本机生效，取消会恢复原来的外观。</p>
        <button className="appearance-reset" type="button" onClick={() => onChange({ ...DEFAULT_APPEARANCE })}>
          <RotateCcw size={14} />恢复默认外观
        </button>
      </div>
      <fieldset className="appearance-section">
        <legend>主题</legend>
        <div className="theme-options">
          {themes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={value.theme === id}
              onClick={() => update({ theme: id })}
            >
              <ThemePreview theme={id} />
              <span><Icon size={16} />{label}{value.theme === id && <Check size={15} />}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset className="appearance-section">
        <legend>强调色</legend>
        <div className="accent-options">
          {accents.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={value.accent === id} onClick={() => update({ accent: id })}>
              <i className={'accent-swatch ' + id}>{value.accent === id && <Check size={14} />}</i>
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="appearance-section">
        <h3>字体与字号</h3>
        <div className="font-settings">
          <div>
            <div className="field-row">
              <label>
                界面字体
                <select aria-label="界面字体" value={value.fontFamily}
                  onChange={e => update({ fontFamily: e.target.value as AppearanceConfig['fontFamily'] })}>
                  <option value="system">系统默认</option>
                  <option value="sans">无衬线</option>
                  <option value="serif">衬线</option>
                </select>
              </label>
              <label>
                界面字号
                <select aria-label="界面字号" value={value.fontSize}
                  onChange={e => update({ fontSize: Number(e.target.value) })}>
                  {sizes(11)}
                </select>
              </label>
            </div>
            <div className="field-row">
              <label>
                代码字体
                <select aria-label="代码字体" value={value.codeFontFamily}
                  onChange={e => update({ codeFontFamily: e.target.value as AppearanceConfig['codeFontFamily'] })}>
                  <option value="system">系统等宽</option>
                  <option value="mono">经典等宽</option>
                </select>
              </label>
              <label>
                代码字号
                <select aria-label="代码字号" value={value.codeFontSize}
                  onChange={e => update({ codeFontSize: Number(e.target.value) })}>
                  {sizes(10)}
                </select>
              </label>
            </div>
          </div>
          <section className="appearance-preview" aria-label="外观预览">
            <div><span className="status-dot configured" />阅读预览</div>
            <p>本地工作台 <span>Gemma Harness</span></p>
            <pre><code><span>const</span> reply = <em>"你好，Gemma"</em>{'\n'}console.log(reply)</code></pre>
          </section>
        </div>
        <p className="appearance-hint">仅使用本机字体。代码字体同时用于代码块、文件编辑器和终端。</p>
      </div>
      <div className="motion-setting">
        <div>
          <strong>减少动态效果</strong>
          <p className="appearance-hint" id="motion-hint">关闭界面动效。系统已开启减少动态效果时，始终遵循系统设置。</p>
        </div>
        <button
          className={'toggle' + (value.reduceMotion ? ' on' : '')}
          type="button"
          role="switch"
          aria-checked={!!value.reduceMotion}
          aria-label="减少动态效果"
          aria-describedby="motion-hint"
          onClick={() => update({ reduceMotion: !value.reduceMotion })}
        >
          <i />
        </button>
      </div>
    </div>
  );
}
