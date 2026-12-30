/**
 * assistant-bubble-layer.js — 「扩展」页签「助手回复气泡」模块的装饰层。
 *
 * 做什么：壁纸在台时，给助手回复的 markdown 根垫一层半透明气泡（宽度随内容收缩），
 * 让亮色壁纸上的正文有可读底。开关与参数来自 lib/settings-schema.js 的 assistantBubble* 键；
 * 本文件只读 selection、只写 body 属性 / 一组 CSS 变量 / 一个 <style> 节点、以及回合气泡的
 * data-* 行标记，**零 ctx**。
 *
 * 为什么原选择器只到 markdown 根：
 *   · 宿主 assistant-step 的 markdown 根没有盒子层级可挂（中间三层 display: contents），
 *     补节点会改变排布；纯 CSS 只改绘制，关掉即逐字节还原；
 *   · 失败方向必须是「没有底」，不是「错位」—— 选择器不命中时页面与现在完全一致。
 *
 * 回合气泡（Completed in 行 + 工具/思考过程组）：
 *   DSH 的回复行（[data-chat-flow-kind=assistant-step]）、过程控制行
 *   （[data-chat-flow-kind=turn-process]）和过程组（[data-chat-group-key]）是流里的并列
 *   兄弟行，没有共同祖先。只把原选择器扩到过程行会得到三块独立背景；所以这里只给同一
 *   可见回合的行加 data-we-assistant-bubble-* 标记，把**整回合**的背景画在第一行的
 *   ::before 上（行高从第一行顶到最后一行底）：
 *     · 只有回合里同时出现「过程行 / 回合控制行」和「回复行」才进入回合模式；只有回复、
 *       没有任何过程控制 / 过程组的回合仍走原来的 fit-content 窄气泡，不改变既有观感；
 *     · 旧 markdown 气泡在回合模式下把底色 / 边框 / 阴影摘掉（只保留内边距），由
 *       ::before 统一画一份，避免双底；
 *     · 行高由 MutationObserver + ResizeObserver（窗口 resize 兜底）驱动，设置变化由
 *       sync 触发；关闭 / 卸载时标记、样式与观察器一起摘除。
 *
 * 选择器取自实测：
 *   · 中间必须写 > * > * > * > 绕三层 display: contents，否则够不到 markdown 根；
 *   · 属性值不加引号（与 extraGlassSelectors 白名单同口径，也便于守卫钉形状）；
 *   · 用 div[class*=markdown] 抗构建哈希；几何靠 fit-content + align-self: flex-start。
 *
 * 参数（只在开关打开时写；关闭时逐个 remove）：
 *   --we-assistant-bubble-base            自定义背景色（未自定义时不写 ⇒ 回退玻璃 / 宿主表面色）
 *   --we-assistant-bubble-opacity         背景不透明度（%）
 *   --we-assistant-bubble-radius          四角圆角（px；左下角单独用 tail）
 *   --we-assistant-bubble-tail-radius     左下角圆角（px）
 *   --we-assistant-bubble-pad-x / -pad-y  内边距
 *   --we-assistant-bubble-max-width       最大宽度（0 = 不写 ⇒ CSS 回退到内容列）
 *   --we-assistant-bubble-border          边框（关 = none）
 *   --we-assistant-bubble-shadow          阴影（关 = none）
 *   --we-assistant-bubble-filter          背景雾化（0 = 不写 ⇒ none，不建合成层）
 *   --we-assistant-bubble-height           回合气泡的高度（写在锚点行上；关闭时清掉）
 */

/** 本层注入的 <style> 的归属标记（与玻璃 / 主样式同一约定）。 */
const ASSISTANT_BUBBLE_TAG = 'dsh-wallpaper-engine/assistant-bubble';
/** 门控属性：没有它时整条规则不匹配（关闭 = 逐字节还原）。 */
const ASSISTANT_BUBBLE_ATTR = 'data-we-assistant-bubble';
/** 回合气泡的行标记：行 / 锚点 / 回复行 / 首尾内边距。 */
const ASSISTANT_BUBBLE_ROW_ATTR = 'data-we-assistant-bubble-row';
const ASSISTANT_BUBBLE_ANCHOR_ATTR = 'data-we-assistant-bubble-anchor';
const ASSISTANT_BUBBLE_ANSWER_ATTR = 'data-we-assistant-bubble-answer';
const ASSISTANT_BUBBLE_TOP_ATTR = 'data-we-assistant-bubble-top';
const ASSISTANT_BUBBLE_BOTTOM_ATTR = 'data-we-assistant-bubble-bottom';
/** 回合气泡的高度变量（写在锚点行上；值来自 getBoundingClientRect 的纵向差）。 */
const ASSISTANT_BUBBLE_HEIGHT_VAR = '--we-assistant-bubble-height';
const ASSISTANT_BUBBLE_MARK_ATTRS = [
  ASSISTANT_BUBBLE_ROW_ATTR, ASSISTANT_BUBBLE_ANCHOR_ATTR, ASSISTANT_BUBBLE_ANSWER_ATTR,
  ASSISTANT_BUBBLE_TOP_ATTR, ASSISTANT_BUBBLE_BOTTOM_ATTR,
];
const ASSISTANT_BUBBLE_MARK_SELECTOR = ASSISTANT_BUBBLE_MARK_ATTRS.map((name) => '[' + name + ']').join(',');
/** 本层写在 body 上的全部变量（关闭 / 卸载时逐个清掉）。 */
const ASSISTANT_BUBBLE_VARS = [
  '--we-assistant-bubble-base', '--we-assistant-bubble-opacity',
  '--we-assistant-bubble-radius', '--we-assistant-bubble-tail-radius',
  '--we-assistant-bubble-pad-x', '--we-assistant-bubble-pad-y',
  '--we-assistant-bubble-max-width', '--we-assistant-bubble-border',
  '--we-assistant-bubble-shadow', '--we-assistant-bubble-filter',
];

/** 气泡默认最大宽度（0 = 不写变量时回退到这里；与旧规则保持同一个值）。 */
const ASSISTANT_BUBBLE_MAX_WIDTH = 'var(--we-assistant-bubble-max-width, min(100%, calc(var(--dsh-chat-content-width, 680px) - 32px)))';
/** 气泡的绘制声明：旧 markdown 气泡与回合 ::before 共用，改一处两处同步。 */
const ASSISTANT_BUBBLE_PAINT = [
  '  border-radius: var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-radius, 18px) var(--we-assistant-bubble-tail-radius, 7px);',
  '  background: color-mix(in srgb, var(--we-assistant-bubble-base, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) var(--we-assistant-bubble-opacity, 58%), transparent);',
  '  border: var(--we-assistant-bubble-border, 1px solid color-mix(in srgb, var(--we-assistant-bubble-base, var(--we-panel-color, var(--dsw-alias-bg-layer-2, #ffffff))) 45%, rgba(255, 255, 255, .28)));',
  '  box-shadow: var(--we-assistant-bubble-shadow, 0 6px 20px rgba(0, 0, 0, .22), inset 0 1px 0 rgba(255, 255, 255, .06));',
  '  backdrop-filter: var(--we-assistant-bubble-filter, none);',
  '  -webkit-backdrop-filter: var(--we-assistant-bubble-filter, none);',
].join('\n');

/** 气泡规则。为什么把「有壁纸」也写进门控：没有壁纸时宿主本来就是实底，再加一层底只会改变观感。 */
const ASSISTANT_BUBBLE_CSS = [
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [data-chat-flow-kind=assistant-step] > * > * > * > div[class*=markdown] {',
  '  box-sizing: border-box;',
  '  width: fit-content;',
  '  max-width: ' + ASSISTANT_BUBBLE_MAX_WIDTH + ';',
  '  align-self: flex-start;',
  '  padding: var(--we-assistant-bubble-pad-y, 14px) var(--we-assistant-bubble-pad-x, 18px);',
  ASSISTANT_BUBBLE_PAINT,
  '}',
  // 回合气泡：行的宽度与内边距。回复行自己已有 markdown 的 padding，不再加行内边距。
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_ROW_ATTR + '] {',
  '  box-sizing: border-box;',
  '  width: 100%;',
  '  max-width: ' + ASSISTANT_BUBBLE_MAX_WIDTH + ';',
  '  align-self: flex-start;',
  '}',
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_ROW_ATTR + ']:not([data-chat-flow-kind=assistant-step]) {',
  '  padding-left: var(--we-assistant-bubble-pad-x, 18px);',
  '  padding-right: var(--we-assistant-bubble-pad-x, 18px);',
  '}',
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_TOP_ATTR + '] {',
  '  padding-top: var(--we-assistant-bubble-pad-y, 14px);',
  '}',
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_BOTTOM_ATTR + '] {',
  '  padding-bottom: var(--we-assistant-bubble-pad-y, 14px);',
  '}',
  // 负 z-index 的粘性上下文放在聊天流上（不是首行）：首行只要 position:relative
  // 当包含块；放在它自己身上的 isolation 会把 backdrop-filter 的取样范围困在这一行，
  // 雾化就摸不到壁纸了。
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [data-chat-flow]:has([' + ASSISTANT_BUBBLE_ANCHOR_ATTR + ']) {',
  '  isolation: isolate;',
  '}',
  // 整回合的底：第一行作为锚点，::before 向下覆盖到最后一行的底部。
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_ANCHOR_ATTR + '] {',
  '  position: relative;',
  '}',
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [' + ASSISTANT_BUBBLE_ANCHOR_ATTR + ']::before {',
  '  content: "";',
  '  position: absolute;',
  '  top: 0;',
  '  left: 0;',
  '  width: 100%;',
  '  height: var(' + ASSISTANT_BUBBLE_HEIGHT_VAR + ', 100%);',
  '  z-index: -1;',
  '  pointer-events: none;',
  '  box-sizing: border-box;',
  ASSISTANT_BUBBLE_PAINT,
  '}',
  // 回合模式下旧 markdown 只留布局和内边距，底 / 边 / 阴影由整回合的 ::before 画。
  'body[data-we-wallpaper][' + ASSISTANT_BUBBLE_ATTR + '] [data-chat-flow-kind=assistant-step][' + ASSISTANT_BUBBLE_ANSWER_ATTR + '] > * > * > * > div[class*=markdown] {',
  '  background: transparent;',
  '  border: none;',
  '  box-shadow: none;',
  '  backdrop-filter: none;',
  '  -webkit-backdrop-filter: none;',
  '}',
].join('\n');

/** 当前文档里本层那个 <style>（没有就 null）。 */
function assistantBubbleStyleNode(doc) {
  try { return doc.querySelector('style[data-plugin-css="' + ASSISTANT_BUBBLE_TAG + '"]'); } catch { return null; }
}

/** 确保 <style> 在（幂等）。 */
function ensureAssistantBubbleStyle(doc) {
  let node = assistantBubbleStyleNode(doc);
  if (node) return node;
  try {
    node = doc.createElement('style');
    node.setAttribute('data-plugin-css', ASSISTANT_BUBBLE_TAG);
    node.textContent = ASSISTANT_BUBBLE_CSS;
    (doc.head || doc.documentElement).appendChild(node);
    return node;
  } catch { return null; }
}

/** 读一个设置值（TDZ / 异常一律当没设）。 */
function assistantBubbleRead(key) {
  try { return typeof selection !== 'undefined' && selection ? selection[key] : undefined; } catch { return undefined; }
}

/** 钳一个数字（坏值用默认）。 */
function assistantBubbleNum(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** 清掉本层写在 body 上的全部变量。 */
function clearAssistantBubbleVars(body) {
  try { for (const name of ASSISTANT_BUBBLE_VARS) body.style.removeProperty(name); } catch { /* ignore */ }
}

/** 读一个行属性（宿主 / 测试 DOM 可能缺 API）。 */
function assistantBubbleAttribute(node, name) {
  try { return node.getAttribute(name); } catch { return null; }
}

/** 给一行打上我们的标记（值固定为空串，选择器只判存在）。 */
function assistantBubbleMark(node, name) {
  try {
    if (node.getAttribute(name) === null) node.setAttribute(name, '');
  } catch { /* ignore */ }
}

/** 宿主聊天流的顶层行：最外层 [data-chat-flow] 下、最近 [data-chat-flow] 是自己的行。 */
function assistantBubbleMainFlows() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return [];
  let all;
  try { all = document.querySelectorAll('[data-chat-flow]'); } catch { return []; }
  const flows = [];
  for (let i = 0; i < all.length; i += 1) {
    const flow = all[i];
    let nested = false;
    try {
      const parent = flow.parentElement;
      nested = !!(parent && typeof parent.closest === 'function' && parent.closest('[data-chat-flow]'));
    } catch { nested = false; }
    if (!nested) flows.push(flow);
  }
  return flows;
}

/** 这一行当前看得见吗（隐藏 / 空行 / 零尺寸一律跳到下一行）。 */
function assistantBubbleRowVisible(row) {
  try {
    if (row.hasAttribute('hidden') || row.hasAttribute('data-chat-empty')
      || row.hasAttribute('data-turn-process-hidden')) return false;
    if (typeof row.getBoundingClientRect === 'function') {
      const rect = row.getBoundingClientRect();
      if (rect && rect.height === 0) return false;
    }
  } catch { /* ignore */ }
  return true;
}

/** 这一行属于回复 / 过程 / 回合控制（不是用户消息、不是回合尾）。 */
function assistantBubbleRowRelevant(row) {
  const kind = assistantBubbleAttribute(row, 'data-chat-flow-kind');
  if (kind === 'assistant-step' || kind === 'turn-process' || kind === 'tool-call') return true;
  return assistantBubbleAttribute(row, 'data-chat-group-key') !== null
    || assistantBubbleAttribute(row, 'data-step-process') !== null;
}

/** 一组连续行够不够成一个回合气泡（必须既有回复又有过程）。 */
function assistantBubbleOfRun(run) {
  let hasAssistant = false;
  let hasProcess = false;
  for (let i = 0; i < run.length; i += 1) {
    const row = run[i];
    const kind = assistantBubbleAttribute(row, 'data-chat-flow-kind');
    if (kind === 'assistant-step') hasAssistant = true;
    if (kind === 'turn-process' || kind === 'tool-call'
      || assistantBubbleAttribute(row, 'data-chat-group-key') !== null
      || assistantBubbleAttribute(row, 'data-step-process') !== null) hasProcess = true;
  }
  return hasAssistant && hasProcess
    ? { first: run[0], last: run[run.length - 1], rows: run }
    : null;
}

/** 清掉之前写下的所有回合标记与高度变量（先清后写，保证旧的锚点不会留双底）。 */
function assistantBubbleClearMarks() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  let nodes;
  try { nodes = document.querySelectorAll(ASSISTANT_BUBBLE_MARK_SELECTOR); } catch { return; }
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    try {
      for (let j = 0; j < ASSISTANT_BUBBLE_MARK_ATTRS.length; j += 1) node.removeAttribute(ASSISTANT_BUBBLE_MARK_ATTRS[j]);
      if (node.style && typeof node.style.removeProperty === 'function') node.style.removeProperty(ASSISTANT_BUBBLE_HEIGHT_VAR);
    } catch { /* ignore */ }
  }
}

/** 给一个回合气泡打上行标记；内边距只加在非回复行的首尾（回复行自带 markdown padding）。 */
function assistantBubbleMarkBubble(bubble) {
  for (let i = 0; i < bubble.rows.length; i += 1) {
    const row = bubble.rows[i];
    assistantBubbleMark(row, ASSISTANT_BUBBLE_ROW_ATTR);
    if (assistantBubbleAttribute(row, 'data-chat-flow-kind') === 'assistant-step') {
      assistantBubbleMark(row, ASSISTANT_BUBBLE_ANSWER_ATTR);
    }
  }
  assistantBubbleMark(bubble.first, ASSISTANT_BUBBLE_ANCHOR_ATTR);
  if (assistantBubbleAttribute(bubble.first, 'data-chat-flow-kind') !== 'assistant-step') {
    assistantBubbleMark(bubble.first, ASSISTANT_BUBBLE_TOP_ATTR);
  }
  if (assistantBubbleAttribute(bubble.last, 'data-chat-flow-kind') !== 'assistant-step') {
    assistantBubbleMark(bubble.last, ASSISTANT_BUBBLE_BOTTOM_ATTR);
  }
}

/** 让 ResizeObserver 只观察当前的主聊天流；会话切换后旧流立刻解绑。 */
function assistantBubbleObserveFlows(flows) {
  if (!assistantBubbleResizeObserver || typeof assistantBubbleResizeObserver.observe !== 'function') return;
  const next = new Set(flows);
  for (const flow of assistantBubbleObservedFlows) {
    if (!next.has(flow)) {
      try { assistantBubbleResizeObserver.unobserve(flow); } catch { /* ignore */ }
    }
  }
  for (const flow of next) {
    if (!assistantBubbleObservedFlows.has(flow)) {
      try { assistantBubbleResizeObserver.observe(flow); } catch { /* ignore */ }
    }
  }
  assistantBubbleObservedFlows = next;
}

/** 重建所有回合气泡的标记与高度（幂等；只有开关 + 壁纸同时成立才写标记）。 */
function assistantBubbleUpdate() {
  if (typeof document === 'undefined' || !document.body) return;
  const body = document.body;
  const enabled = assistantBubbleRead('assistantBubbleEnabled') === true;
  if (!enabled || !body.hasAttribute('data-we-wallpaper')) {
    assistantBubbleClearMarks();
    return;
  }
  const flows = assistantBubbleMainFlows();
  assistantBubbleObserveFlows(flows);
  if (!flows.length) { assistantBubbleClearMarks(); return; }
  const bubbles = [];
  for (let fi = 0; fi < flows.length; fi += 1) {
    const flow = flows[fi];
    if (!flow || typeof flow.querySelectorAll !== 'function') continue;
    let rows;
    try { rows = flow.querySelectorAll('[data-chat-flow-key]'); } catch { continue; }
    let run = [];
    let runTurn = null;
    const flush = () => {
      if (!run.length) return;
      const bubble = assistantBubbleOfRun(run);
      if (bubble) bubbles.push(bubble);
      run = [];
      runTurn = null;
    };
    for (let ri = 0; ri < rows.length; ri += 1) {
      const row = rows[ri];
      let nearest = null;
      try { nearest = row.closest('[data-chat-flow]'); } catch { nearest = null; }
      if (nearest !== flow) continue;
      if (!row.hasAttribute('data-chat-turn')) continue;
      if (!assistantBubbleRowVisible(row)) continue;
      if (!assistantBubbleRowRelevant(row)) { flush(); continue; }
      const turn = assistantBubbleAttribute(row, 'data-chat-turn');
      if (run.length && turn !== runTurn) flush();
      if (!run.length) runTurn = turn;
      run.push(row);
    }
    flush();
  }
  assistantBubbleClearMarks();
  for (let i = 0; i < bubbles.length; i += 1) assistantBubbleMarkBubble(bubbles[i]);
  for (let i = 0; i < bubbles.length; i += 1) {
    const first = bubbles[i].first;
    const last = bubbles[i].last;
    if (!first || !last) continue;
    if (typeof first.getBoundingClientRect !== 'function' || typeof last.getBoundingClientRect !== 'function') continue;
    try {
      const top = first.getBoundingClientRect().top;
      const bottom = last.getBoundingClientRect().bottom;
      const height = bottom - top;
      if (Number.isFinite(height) && height > 0 && first.style && typeof first.style.setProperty === 'function') {
        first.style.setProperty(ASSISTANT_BUBBLE_HEIGHT_VAR, height + 'px');
      }
    } catch { /* ignore */ }
  }
}

/* ── 观察器：聊天 DOM / 展开折叠 / 尺寸变化 → 合并到一帧后重算 ─────────────── */

let assistantBubbleObserver = null;
let assistantBubbleResizeObserver = null;
let assistantBubbleObservedFlows = new Set();
let assistantBubbleFrame = 0;
let assistantBubbleTimer = 0;
let assistantBubbleWindowBound = false;

/** 合并到一帧再重算；没有 rAF 时退回 setTimeout（真实浏览器两边都有）。 */
function assistantBubbleSchedule() {
  if (assistantBubbleFrame || assistantBubbleTimer) return;
  if (typeof requestAnimationFrame === 'function') {
    assistantBubbleFrame = requestAnimationFrame(() => {
      assistantBubbleFrame = 0;
      assistantBubbleUpdate();
    });
    return;
  }
  if (typeof setTimeout === 'function') {
    assistantBubbleTimer = setTimeout(() => {
      assistantBubbleTimer = 0;
      assistantBubbleUpdate();
    }, 0);
  }
}

/** 观察宿主聊天流与 body 门控属性（我们的标记属性不在过滤器里，不会自激）。 */
const ASSISTANT_BUBBLE_WATCH_ATTRS = [
  'data-we-wallpaper', 'data-chat-flow', 'data-chat-flow-key', 'data-chat-flow-kind',
  'data-chat-turn', 'data-chat-group-part', 'data-chat-group-key', 'data-chat-empty',
  'data-step-process', 'data-turn-process-hidden', 'data-open', 'aria-expanded',
  'hidden', 'class',
];

/** 开启时挂观察器；关闭时由 stop 一起摘掉。 */
function assistantBubbleStartObserver() {
  if (typeof document === 'undefined' || !document.body) return;
  if (!assistantBubbleObserver && typeof MutationObserver === 'function' && document.documentElement) {
    try {
      assistantBubbleObserver = new MutationObserver(assistantBubbleSchedule);
      assistantBubbleObserver.observe(document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ASSISTANT_BUBBLE_WATCH_ATTRS,
      });
    } catch { assistantBubbleObserver = null; }
  }
  if (!assistantBubbleResizeObserver && typeof ResizeObserver === 'function') {
    try { assistantBubbleResizeObserver = new ResizeObserver(assistantBubbleSchedule); } catch { assistantBubbleResizeObserver = null; }
  }
  if (!assistantBubbleWindowBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    try {
      window.addEventListener('resize', assistantBubbleSchedule);
      assistantBubbleWindowBound = true;
    } catch { assistantBubbleWindowBound = false; }
  }
  if (assistantBubbleObserver || assistantBubbleResizeObserver) assistantBubbleSchedule();
}

/** 摘观察器、取消已排的重算并清掉行标记（关闭 / 卸载共用）。 */
function assistantBubbleStop() {
  if (assistantBubbleObserver) {
    try { assistantBubbleObserver.disconnect(); } catch { /* ignore */ }
    assistantBubbleObserver = null;
  }
  if (assistantBubbleResizeObserver) {
    try { assistantBubbleResizeObserver.disconnect(); } catch { /* ignore */ }
    assistantBubbleResizeObserver = null;
  }
  assistantBubbleObservedFlows = new Set();
  if (assistantBubbleWindowBound) {
    try {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('resize', assistantBubbleSchedule);
      }
    } catch { /* ignore */ }
    assistantBubbleWindowBound = false;
  }
  if (assistantBubbleFrame) {
    try { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(assistantBubbleFrame); } catch { /* ignore */ }
    assistantBubbleFrame = 0;
  }
  if (assistantBubbleTimer) {
    try { if (typeof clearTimeout === 'function') clearTimeout(assistantBubbleTimer); } catch { /* ignore */ }
    assistantBubbleTimer = 0;
  }
  assistantBubbleClearMarks();
}

/** 幂等同步：开关 / 任一参数变了一次，这里把属性、变量与 <style> 一起对齐。 */
function syncAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  const doc = document;
  const body = doc.body;
  const enabled = assistantBubbleRead('assistantBubbleEnabled') === true;
  if (!enabled) {
    assistantBubbleStop();
    try { body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
    clearAssistantBubbleVars(body);
    const node = assistantBubbleStyleNode(doc);
    if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
    return;
  }
  ensureAssistantBubbleStyle(doc);
  try { body.setAttribute(ASSISTANT_BUBBLE_ATTR, 'on'); } catch { /* ignore */ }
  const style = body.style;
  const opacity = Math.round(assistantBubbleNum(assistantBubbleRead('assistantBubbleOpacity'), 58, 0, 100));
  const radius = assistantBubbleNum(assistantBubbleRead('assistantBubbleRadius'), 18, 0, 40);
  const tail = assistantBubbleNum(assistantBubbleRead('assistantBubbleTailRadius'), 7, 0, 40);
  const padY = assistantBubbleNum(assistantBubbleRead('assistantBubblePadY'), 14, 0, 40);
  const padX = assistantBubbleNum(assistantBubbleRead('assistantBubblePadX'), 18, 0, 60);
  const maxW = assistantBubbleNum(assistantBubbleRead('assistantBubbleMaxWidth'), 0, 0, 1200);
  const blur = assistantBubbleNum(assistantBubbleRead('assistantBubbleBlur'), 0, 0, 60);
  try {
    style.setProperty('--we-assistant-bubble-opacity', opacity + '%');
    style.setProperty('--we-assistant-bubble-radius', radius + 'px');
    style.setProperty('--we-assistant-bubble-tail-radius', tail + 'px');
    style.setProperty('--we-assistant-bubble-pad-y', padY + 'px');
    style.setProperty('--we-assistant-bubble-pad-x', padX + 'px');
    if (maxW > 0) style.setProperty('--we-assistant-bubble-max-width', maxW + 'px');
    else style.removeProperty('--we-assistant-bubble-max-width');
    if (assistantBubbleRead('assistantBubbleCustomColor') === true) {
      const color = String(assistantBubbleRead('assistantBubbleColor') || '');
      if (/^#[0-9a-f]{6}$/i.test(color)) style.setProperty('--we-assistant-bubble-base', color);
      else style.removeProperty('--we-assistant-bubble-base');
    } else style.removeProperty('--we-assistant-bubble-base');
    if (assistantBubbleRead('assistantBubbleBorder') === false) style.setProperty('--we-assistant-bubble-border', 'none');
    else style.removeProperty('--we-assistant-bubble-border');
    if (assistantBubbleRead('assistantBubbleShadow') === false) style.setProperty('--we-assistant-bubble-shadow', 'none');
    else style.removeProperty('--we-assistant-bubble-shadow');
    if (blur > 0) style.setProperty('--we-assistant-bubble-filter', 'blur(' + Math.round(blur) + 'px) saturate(1.5)');
    else style.removeProperty('--we-assistant-bubble-filter');
  } catch { /* ignore */ }
  assistantBubbleStartObserver();
}

/** 卸载：与关闭同一条清理路径。 */
function disposeAssistantBubbleLayer() {
  if (typeof document === 'undefined' || !document.body) return;
  assistantBubbleStop();
  const doc = document;
  try { doc.body.removeAttribute(ASSISTANT_BUBBLE_ATTR); } catch { /* ignore */ }
  clearAssistantBubbleVars(doc.body);
  const node = assistantBubbleStyleNode(doc);
  if (node && node.parentNode) { try { node.parentNode.removeChild(node); } catch { /* ignore */ } }
}

export { syncAssistantBubbleLayer, disposeAssistantBubbleLayer };
