import { createSignal, insert, jsx } from 'vanilla-signal';

import { createOwnedView } from '../core/view.ts';
import {
  asRenderable,
  type DOMReference,
  type RenderableContent,
  resolveElement,
} from '../utilities/dom.ts';
import { createEventManager } from '../utilities/events.ts';
import { domId } from '../utilities/id.ts';
import { type ConfigSchema, resolveConfig } from '../utilities/config.ts';
import { createLoading } from './loading.ts';

type DropMode = 'hover' | 'click';
type DropPosition =
  | 'auto'
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'left'
  | 'right';

interface DropClassNames {
  root: string;
  container: string;
}

type DropClassNameConfig = Partial<DropClassNames>;

interface DropDelay {
  show?: number;
  hide?: number;
}

type DropContent =
  | RenderableContent<DropInstance>
  | ((
      drop: DropInstance
    ) =>
      | RenderableContent<DropInstance>
      | Promise<RenderableContent<DropInstance>>);

interface DropProps extends Record<string, unknown> {
  name?: string | null;
  mode?: DropMode;
  position?: DropPosition;
  offset?: number;
  content?: DropContent;
  cache?: boolean;
  ttl?: number;
  className?: DropClassNameConfig;
  id?: string | null;
  delay?: number | DropDelay;
  hoverIntent?: boolean;
  keyboard?: boolean;
  role?: 'tooltip';
  onShown?: ((drop: DropInstance) => void | Promise<void>) | null;
  onHidden?: ((drop: DropInstance) => void | Promise<void>) | null;
}

interface ResolvedDropProps extends Record<string, unknown> {
  name: string | null;
  mode: DropMode;
  position: DropPosition;
  offset: number;
  content: DropContent;
  cache: boolean;
  ttl: number;
  className: DropClassNames;
  id: string;
  delay: number | DropDelay;
  hoverIntent: boolean;
  keyboard: boolean;
  role: DropProps['role'] | null;
  onShown: NonNullable<DropProps['onShown']> | null;
  onHidden: NonNullable<DropProps['onHidden']> | null;
}

interface DropTimer {
  show: ReturnType<typeof setTimeout> | null;
  hide: ReturnType<typeof setTimeout> | null;
}

interface DropContentCacheEntry {
  content: RenderableContent<DropInstance>;
  updatedAt: number;
}

export interface DropInstance {
  readonly target: Element | null;
  readonly props: ResolvedDropProps;
  readonly element: HTMLElement | null;
  readonly isVisible: boolean;
  readonly delayShow: number;
  readonly delayHide: number;
  show(useDelay?: boolean): void;
  hide(useDelay?: boolean): void;
  toggle(): void;
  destroy(): void;
}

interface HoverIntentData {
  x: number;
  y: number;
  lastMoveTime: number;
}

const DEFAULT_CLASS_NAMES: DropClassNames = {
  root: 'j-drop',
  container: 'drop-container',
};

const DROP_PROPS_SCHEMA = {
  name: { default: null, types: ['string', 'null'] },
  mode: { default: 'click', type: 'string', enum: ['hover', 'click'] },
  position: {
    default: 'auto',
    type: 'string',
    enum: [
      'auto',
      'top-left',
      'top-center',
      'top-right',
      'bottom-left',
      'bottom-center',
      'bottom-right',
      'left',
      'right',
    ],
  },
  offset: {
    default: 0,
    type: 'number',
    min: 0,
  },
  content: {
    default: '',
    type: 'renderable',
  },
  cache: { default: false, type: 'boolean' },
  ttl: {
    default: 0,
    type: 'number',
    min: 0,
  },
  className: {
    default: DEFAULT_CLASS_NAMES,
    type: 'plainObject',
    merge: 'shallow',
  },
  id: {
    default: null,
    types: ['string', 'null'],
    normalize: (value: unknown) => {
      if (typeof value === 'string') {
        const id = value.trim();
        return id || domId();
      }
      if (value == null) return domId();
      return value;
    },
  },
  delay: { default: 0, types: ['number', 'object'] },
  hoverIntent: { default: true, type: 'boolean' },
  keyboard: { default: false, type: 'boolean' },
  role: { default: null, types: ['string', 'null'], enum: ['tooltip', null] },
  onShown: { default: null, types: ['function', 'null'] },
  onHidden: { default: null, types: ['function', 'null'] },
} satisfies ConfigSchema<DropProps>;

function normalizeProps(input: DropProps): ResolvedDropProps {
  const props = resolveConfig(input, DROP_PROPS_SCHEMA, 'Drop');
  return {
    name: props.name as string | null,
    mode: props.mode as DropMode,
    position: props.position as DropPosition,
    offset: props.offset as number,
    content: props.content as DropContent,
    cache: props.cache as boolean,
    ttl: props.ttl as number,
    className: props.className as DropClassNames,
    id: props.id as string,
    delay: props.delay as number | DropDelay,
    hoverIntent: props.hoverIntent as boolean,
    keyboard: props.keyboard as boolean,
    role: props.role as ResolvedDropProps['role'],
    onShown: props.onShown as ResolvedDropProps['onShown'],
    onHidden: props.onHidden as ResolvedDropProps['onHidden'],
  };
}

function normalizeDelay(delay: number | DropDelay): Required<DropDelay> {
  if (typeof delay === 'number' && delay >= 0) {
    return { show: delay, hide: delay };
  }
  if (typeof delay === 'object' && delay !== null) {
    return {
      show: Number(delay.show) || 0,
      hide: Number(delay.hide) || 0,
    };
  }
  return { show: 0, hide: 0 };
}

function normalizeTtl(ttl: number | undefined): number {
  return typeof ttl === 'number' && ttl > 0 ? ttl : 0;
}

/**
 * 通用浮层组件。
 *
 * 可用于菜单、提示、下拉面板等场景，支持点击或 hover 触发，并自动计算视口内位置。
 */
export function createDrop(
  reference: DOMReference,
  input: DropProps = {}
): DropInstance {
  let target = resolveElement(reference);
  const props = normalizeProps(input);
  const events = createEventManager();
  const delay = normalizeDelay(props.delay);
  const timer: DropTimer = { show: null, hide: null };
  const hoverIntentData: HoverIntentData = { x: 0, y: 0, lastMoveTime: 0 };
  let lastX = 0;
  let lastY = 0;
  let visible = false;
  let destroyed = false;
  let triggerHovered = false;
  let dropHovered = false;
  let triggerFocused = false;
  let ownsDescription = false;
  const descriptionId =
    props.role === 'tooltip' ? `${props.id}-description` : null;
  let drop!: DropInstance;
  let contentCache: DropContentCacheEntry | null = null;
  let pending: Promise<void> | null = null;
  let loadId = 0;
  const [content, setContent] = createSignal<RenderableContent<DropInstance>>(
    typeof props.content === 'function' ? null : props.content
  );
  const [loading, setLoading] = createSignal(false);
  const renderContent = (): RenderableContent<DropInstance> => {
    if (loading()) return createLoading();
    const value = content();
    if (typeof value === 'function') return value(drop);
    return value;
  };
  const { element: root, dispose: disposeView } = createOwnedView(() => {
    const wrapper = jsx('div', {
      className: props.className.container,
      id: descriptionId ?? undefined,
      role: props.role ?? undefined,
      'data-drop-container': props.name || props.id,
      'aria-live': () =>
        typeof props.content === 'function' ? 'polite' : null,
      'aria-busy': () => String(loading()),
      children: () => asRenderable(renderContent()),
    });
    return jsx('div', {
      className: props.className.root,
      id: props.id,
      'data-drop': props.name || domId(),
      'aria-expanded': 'false',
      children: wrapper,
    }) as HTMLElement;
  });

  const cancelTimer = (key: keyof DropTimer): void => {
    if (timer[key]) clearTimeout(timer[key]);
    timer[key] = null;
  };
  const loadContent = async (): Promise<void> => {
    const source = props.content;
    if (typeof source !== 'function') {
      setContent(source);
      return;
    }

    const ttl = normalizeTtl(props.ttl);
    if (
      props.cache &&
      contentCache &&
      (!ttl || Date.now() - contentCache.updatedAt <= ttl)
    ) {
      setContent(contentCache.content);
      return;
    }

    if (pending) return pending;

    const request = ++loadId;
    setLoading(true);
    const task = Promise.resolve()
      .then(() => {
        if (!destroyed && request === loadId) return source(drop);
      })
      .then(
        (result) => {
          if (destroyed || request !== loadId) return;
          if (props.cache) {
            contentCache = {
              content: result,
              updatedAt: Date.now(),
            };
          }
          setContent(result);
        },
        (error: unknown) => {
          if (!destroyed && request === loadId)
            console.error('Drop.content error:', error);
        }
      )
      .finally(() => {
        if (request === loadId && !destroyed) setLoading(false);
        if (pending === task) pending = null;
      });
    pending = task;
    return task;
  };
  const setPosition = (): void => {
    if (!target) return;
    const rect = target.getBoundingClientRect();
    const { offset, position } = props;

    root.style.visibility = 'hidden';
    root.style.display = 'block';
    const dropRect = root.getBoundingClientRect();
    let top = 0;
    let left = 0;
    let pos = position;

    if (pos === 'auto') {
      const spaceBelow = window.innerHeight - rect.bottom;
      pos =
        spaceBelow > dropRect.height + offset ? 'bottom-center' : 'top-center';
    }

    switch (pos) {
      case 'top-left':
        top = rect.top - dropRect.height - offset;
        left = rect.left;
        break;
      case 'top-center':
        top = rect.top - dropRect.height - offset;
        left = rect.left + rect.width / 2 - dropRect.width / 2;
        break;
      case 'top-right':
        top = rect.top - dropRect.height - offset;
        left = rect.right - dropRect.width;
        break;
      case 'bottom-left':
        top = rect.bottom + offset;
        left = rect.left;
        break;
      case 'bottom-center':
        top = rect.bottom + offset;
        left = rect.left + rect.width / 2 - dropRect.width / 2;
        break;
      case 'bottom-right':
        top = rect.bottom + offset;
        left = rect.right - dropRect.width;
        break;
      case 'left':
        top = rect.top + rect.height / 2 - dropRect.height / 2;
        left = rect.left - dropRect.width - offset;
        break;
      case 'right':
        top = rect.top + rect.height / 2 - dropRect.height / 2;
        left = rect.right + offset;
        break;
      default:
        break;
    }

    top = Math.max(8, Math.min(top, window.innerHeight - dropRect.height - 8));
    left = Math.max(8, Math.min(left, window.innerWidth - dropRect.width - 8));

    root.style.top = `${top + window.scrollY}px`;
    root.style.left = `${left + window.scrollX}px`;
    root.style.visibility = '';
    root.style.display = '';
  };
  const syncDescription = (show: boolean): void => {
    if (!target || !descriptionId) return;
    const ids: string[] =
      target.getAttribute('aria-describedby')?.match(/\S+/g) ?? [];
    if (show) {
      if (!ids.includes(descriptionId)) {
        target.setAttribute(
          'aria-describedby',
          [...ids, descriptionId].join(' ')
        );
        ownsDescription = true;
      }
    } else if (ownsDescription) {
      const remaining = ids.filter((id) => id !== descriptionId);
      if (remaining.length)
        target.setAttribute('aria-describedby', remaining.join(' '));
      else target.removeAttribute('aria-describedby');
      ownsDescription = false;
    }
  };
  const applyVisible = (next: boolean): void => {
    if (destroyed || visible === next) return;
    if (next) {
      if (!root.parentNode) insert(document.body, root);
      if (props.keyboard && target) {
        events.on(
          'document:keydown',
          target.ownerDocument,
          'keydown',
          handleEscape
        );
      }
      syncDescription(true);
      setPosition();
      void loadContent().then(() => {
        if (visible && !destroyed) setPosition();
      });
    } else {
      events.off('document:keydown');
      syncDescription(false);
      dropHovered = false;
      loadId += 1;
      pending = null;
      setLoading(false);
      root.style.top = '';
      root.style.left = '';
      root.remove();
    }
    root.setAttribute('aria-expanded', next ? 'true' : 'false');
    visible = next;
    void (next ? props.onShown?.(drop) : props.onHidden?.(drop));
  };
  const docClick = (event: Event): void => {
    if (!(event.target instanceof Node)) return;
    if (!target) return;
    if (!root.contains(event.target) && !target.contains(event.target)) {
      drop.hide();
    }
  };
  const onMouseMove = (event: Event): void => {
    if (!(event instanceof MouseEvent)) return;
    lastX = event.clientX;
    lastY = event.clientY;
    hoverIntentData.lastMoveTime = Date.now();
    hoverIntentData.x = event.clientX;
    hoverIntentData.y = event.clientY;
  };
  const startHoverIntent = (): void => {
    events.on('document:mousemove', document, 'mousemove', onMouseMove);
    cancelTimer('show');
    timer.show = setTimeout(() => {
      timer.show = null;
      const elapsed = Date.now() - hoverIntentData.lastMoveTime;
      const distance =
        Math.abs(hoverIntentData.x - lastX) +
        Math.abs(hoverIntentData.y - lastY);
      if (distance < 5 || elapsed > 100) {
        drop.show(false);
        events.off('document:mousemove');
      } else startHoverIntent();
    }, delay.show);
  };
  const closeAfterLeaving = (): void => {
    if (!triggerHovered && !dropHovered && !triggerFocused) drop.hide();
  };
  const handleEscape = (event: Event): void => {
    if (
      event.defaultPrevented ||
      !('key' in event) ||
      event.key !== 'Escape' ||
      (!visible && timer.show === null)
    )
      return;
    event.preventDefault();
    drop.hide(false);
  };
  const bindEvents = (): void => {
    if (!target) return;
    if (props.keyboard) {
      events.on('target:keydown', target, 'keydown', handleEscape);
    }
    if (props.mode === 'hover') {
      events.on('target:enter', target, 'mouseenter', () => {
        triggerHovered = true;
        if (props.hoverIntent) startHoverIntent();
        else drop.show();
      });
      events.on('target:leave', target, 'mouseleave', (event) => {
        triggerHovered = false;
        const next = (event as MouseEvent).relatedTarget;
        if (next instanceof Node && root.contains(next)) dropHovered = true;
        events.off('document:mousemove');
        closeAfterLeaving();
      });
      events.on('root:enter', root, 'mouseenter', () => {
        dropHovered = true;
        drop.show();
      });
      events.on('root:leave', root, 'mouseleave', (event) => {
        dropHovered = false;
        const next = (event as MouseEvent).relatedTarget;
        if (next instanceof Node && target?.contains(next))
          triggerHovered = true;
        closeAfterLeaving();
      });
      if (props.keyboard) {
        events.on('target:focusin', target, 'focusin', () => {
          triggerFocused = true;
          events.off('document:mousemove');
          drop.show();
        });
        events.on('target:focusout', target, 'focusout', (event) => {
          const next = (event as FocusEvent).relatedTarget;
          if (next instanceof Node && target?.contains(next)) return;
          triggerFocused = false;
          closeAfterLeaving();
        });
      }
    } else {
      events.on('target:click', target, 'click', () => drop.toggle());
      events.on('document:click', document, 'click', docClick);
    }
  };

  drop = {
    get target() {
      return target;
    },
    props,
    get element() {
      return destroyed ? null : root;
    },
    get isVisible() {
      return visible;
    },
    delayShow: delay.show,
    delayHide: delay.hide,
    show(useDelay = true) {
      cancelTimer('hide');
      if (visible || destroyed) return;
      cancelTimer('show');
      if (useDelay && delay.show > 0) {
        timer.show = setTimeout(() => {
          timer.show = null;
          applyVisible(true);
        }, delay.show);
      } else applyVisible(true);
    },
    hide(useDelay = true) {
      cancelTimer('show');
      events.off('document:mousemove');
      if (!visible || destroyed) return;
      if (useDelay && delay.hide > 0) {
        cancelTimer('hide');
        timer.hide = setTimeout(() => applyVisible(false), delay.hide);
      } else applyVisible(false);
    },
    toggle() {
      if (visible) drop.hide();
      else drop.show();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelTimer('show');
      cancelTimer('hide');
      events.clear();
      syncDescription(false);
      loadId += 1;
      pending = null;
      setLoading(false);
      disposeView();
      target = null;
      visible = false;
    },
  };
  bindEvents();
  return drop;
}
