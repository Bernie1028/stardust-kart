type Child = Node | string | null | undefined | false;

interface Props {
  readonly class?: string;
  readonly style?: string;
  readonly data?: Readonly<Record<string, string>>;
  readonly attrs?: Readonly<Record<string, string>>;
  readonly onClick?: () => void;
}

/** 建立 DOM 元素的小工具。文字一律以 textNode 插入，不會解析 HTML。 */
export const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.style) node.style.cssText = props.style;
  Object.entries(props.data ?? {}).forEach(([key, value]) => {
    node.dataset[key] = value;
  });
  Object.entries(props.attrs ?? {}).forEach(([key, value]) => node.setAttribute(key, value));
  if (props.onClick) node.addEventListener('click', props.onClick);
  node.append(...children.filter((c): c is Node | string => Boolean(c)));
  return node;
};

export const button = (label: Child, onClick: () => void, className = 'btn', data: Record<string, string> = {}): HTMLButtonElement =>
  h('button', { class: className, attrs: { type: 'button' }, data: { nav: '', ...data }, onClick }, label);

/** 選單標題列。返回鈕只在觸控時顯示，鍵盤與手把使用返回鍵。 */
export const screenHead = (title: string, onBack: () => void, ...extra: Child[]): HTMLElement =>
  h('header', { class: 'screen-head' }, button('‹ 返回', onBack, 'btn back-btn touch-only'), h('h1', {}, title), ...extra);

export const icon = (src: string, className: string, alt = ''): HTMLImageElement => h('img', { class: className, attrs: { src, alt, draggable: 'false' } });

/** 秒數轉 1:23.456 格式。 */
export const formatTime = (seconds: number): string => {
  if (!Number.isFinite(seconds)) return '--:--.---';
  const ms = Math.round(seconds * 1000);
  const pad = (v: number, n: number): string => String(v).padStart(n, '0');
  return `${Math.floor(ms / 60000)}:${pad(Math.floor(ms / 1000) % 60, 2)}.${pad(ms % 1000, 3)}`;
};
