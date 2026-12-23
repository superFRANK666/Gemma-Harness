import { Keyboard, X } from 'lucide-react';
import WorkbenchDialog from './WorkbenchDialog';
import { IconButton } from './Mark';

const groups = [
  {
    title: '工作台',
    shortcuts: [
      ['新会话', 'Mod N'],
      ['显示或收起侧边栏', 'Mod B'],
      ['切换专注模式', 'Mod Shift E'],
      ['设置与连接', 'Mod ,'],
      ['键盘快捷键', 'Mod /'],
    ],
  },
  {
    title: '搜索与收藏',
    shortcuts: [
      ['查找会话', 'Mod K'],
      ['检索消息', 'Mod Shift K'],
      ['搜索项目代码', 'Mod Shift F'],
    ],
  },
  {
    title: '对话与编辑',
    shortcuts: [
      ['发送消息', 'Enter'],
      ['输入框换行', 'Shift Enter'],
      ['保存编辑中的文件', 'Mod S'],
      ['在编辑器中跳转到行', 'Mod G'],
      ['清空终端输出', 'Mod L'],
    ],
  },
];

export default function ShortcutGuide({ modifier, onClose }: { modifier: string; onClose: () => void }) {
  return (
    <WorkbenchDialog label="键盘快捷键" className="shortcut-dialog" onClose={onClose}>
      <div>
        <header>
          <Keyboard size={20} />
          <h2>键盘快捷键</h2>
          <IconButton label="关闭快捷键" onClick={onClose}><X size={17} /></IconButton>
        </header>
        {groups.map(({ title, shortcuts }) => (
          <section key={title}>
            <h3>{title}</h3>
            <dl>
              {shortcuts.map(([name, keys]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    {keys.split(' ').map(key => <kbd key={key}>{key === 'Mod' ? modifier : key}</kbd>)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </WorkbenchDialog>
  );
}
