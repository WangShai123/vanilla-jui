import {
  createEffect,
  createSignal,
  flushSync,
  jsx,
  untrack,
} from 'vanilla-signal';

import {
  type FunctionalComponent,
  defineComponent,
} from '../core/Component.ts';
import { createLoading } from '../primitives/loading.ts';
import { asRenderable, type RenderableContent } from '../utilities/dom.ts';
import { domId } from '../utilities/id.ts';
import { createBackdrop } from '../core/backdrop.ts';
import { createPortal } from '../core/portal.ts';
import { createMotionGroup, createTransition } from '../core/motion.ts';
import { createPresence } from '../core/presence.ts';
import { createOverlayLayer } from '../core/overlay.ts';
import { type ConfigSchema, resolveConfig } from '../utilities/config.ts';
import { validateParam } from '../utilities/types.ts';

export type OffcanvasDirection = 'top' | 'right' | 'bottom' | 'left';
export type OffcanvasAnimate = string;

export interface OffcanvasClassNames {
  root: string;
  overlay: string;
  content: string;
}

export type OffcanvasClassNameConfig = Partial<OffcanvasClassNames>;

export type OffcanvasContent =
  | RenderableContent<Offcanvas>
  | ((offcanvas: Offcanvas) => Promise<RenderableContent<Offcanvas>>);

export interface OffcanvasProps extends Record<string, unknown> {
  ariaLabel?: string;
  ariaLabelledBy?: string;
  content?: OffcanvasContent;
  overlay?: boolean;
  filter?: boolean;
  bodyOverflow?: boolean;
  cache?: boolean;
  ttl?: number;
  direction?: OffcanvasDirection;
  animate?: OffcanvasAnimate;
  bgClose?: boolean;
  escClose?: boolean;
  id?: string | null;
  className?: OffcanvasClassNameConfig;
  onShow?: ((offcanvas: Offcanvas) => void | Promise<void>) | null;
  onShown?: ((offcanvas: Offcanvas) => void | Promise<void>) | null;
  onHide?: ((offcanvas: Offcanvas) => void | Promise<void>) | null;
  onHidden?: ((offcanvas: Offcanvas) => void | Promise<void>) | null;
}

interface ResolvedOffcanvasProps extends Record<string, unknown> {
  ariaLabel: string;
  ariaLabelledBy: string;
  content: OffcanvasContent;
  overlay: boolean;
  filter: boolean;
  bodyOverflow: boolean;
  cache: boolean;
  ttl: number;
  direction: OffcanvasDirection;
  animate: OffcanvasAnimate;
  bgClose: boolean;
  escClose: boolean;
  id: string;
  className: OffcanvasClassNames;
  onShow: NonNullable<OffcanvasProps['onShow']> | null;
  onShown: NonNullable<OffcanvasProps['onShown']> | null;
  onHide: NonNullable<OffcanvasProps['onHide']> | null;
  onHidden: NonNullable<OffcanvasProps['onHidden']> | null;
}

interface OffcanvasState extends Record<string, unknown> {
  content: OffcanvasContent;
  visible: boolean;
  loading: boolean;
}

interface ResolvedOffcanvasContent {
  value: RenderableContent<Offcanvas>;
}

interface OffcanvasCache {
  content: RenderableContent<Offcanvas>;
  hasContent: boolean;
  updatedAt: number;
}

interface OffcanvasRuntimeExtras {
  cache: OffcanvasCache;
  contentLoadId: number;
}

const DEFAULT_CLASS_NAMES: OffcanvasClassNames = {
  root: 'j-offcanvas',
  overlay: '',
  content: 'offcanvas-panel',
};

const OFFCANVAS_HIDDEN_TRANSFORM: Record<OffcanvasDirection, string> = {
  top: 'translateY(-100%)',
  right: 'translateX(100%)',
  bottom: 'translateY(100%)',
  left: 'translateX(-100%)',
};

function panelPosition(direction: OffcanvasDirection) {
  const vertical = direction === 'top' || direction === 'bottom';
  return {
    position: 'fixed',
    boxSizing: 'border-box',
    ...(vertical
      ? {
          [direction]: '0',
          left: '0',
          right: '0',
          height: 'var(--offcanvas-height, 200px)',
          maxHeight: '100%',
        }
      : {
          [direction]: '0',
          top: '0',
          bottom: '0',
          width: 'var(--offcanvas-width, 300px)',
          maxWidth: '100%',
        }),
  };
}

const OFFCANVAS_PROPS_SCHEMA = {
  ariaLabel: { default: 'Offcanvas', type: 'string' },
  ariaLabelledBy: { default: '', type: 'string' },
  content: {
    default: '',
    type: 'renderable',
  },
  overlay: { default: true, type: 'boolean' },
  filter: { default: true, type: 'boolean' },
  bodyOverflow: { default: true, type: 'boolean' },
  cache: { default: false, type: 'boolean' },
  ttl: { default: 0, type: 'number' },
  direction: {
    default: 'left',
    type: 'string',
    enum: ['top', 'right', 'bottom', 'left'],
  },
  animate: {
    default: 'slide',
    type: 'string',
  },
  bgClose: { default: true, type: 'boolean' },
  escClose: { default: true, type: 'boolean' },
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
  className: {
    default: DEFAULT_CLASS_NAMES,
    type: 'plainObject',
    merge: 'shallow',
  },
  onShow: { default: null, types: ['function', 'null'] },
  onShown: { default: null, types: ['function', 'null'] },
  onHide: { default: null, types: ['function', 'null'] },
  onHidden: { default: null, types: ['function', 'null'] },
} satisfies ConfigSchema<OffcanvasProps>;

const OFFCANVAS_STATE_SCHEMA = {
  content: OFFCANVAS_PROPS_SCHEMA.content,
  visible: { type: 'boolean' },
  loading: { type: 'boolean' },
};

function normalizeTtl(ttl: number): number {
  return ttl > 0 ? ttl : 0;
}

function normalizeProps(input: OffcanvasProps): ResolvedOffcanvasProps {
  const props = resolveConfig(input, OFFCANVAS_PROPS_SCHEMA, 'Offcanvas');
  return {
    ariaLabel: (props.ariaLabel as string).trim() || 'Offcanvas',
    ariaLabelledBy: (props.ariaLabelledBy as string).trim(),
    content: props.content as OffcanvasContent,
    overlay: props.overlay as boolean,
    filter: props.filter as boolean,
    bodyOverflow: props.bodyOverflow as boolean,
    cache: props.cache as boolean,
    ttl: props.ttl as number,
    direction: props.direction as OffcanvasDirection,
    animate: props.animate as OffcanvasAnimate,
    bgClose: props.bgClose as boolean,
    escClose: props.escClose as boolean,
    id: props.id as string,
    className: props.className as OffcanvasClassNames,
    onShow: props.onShow as ResolvedOffcanvasProps['onShow'],
    onShown: props.onShown as ResolvedOffcanvasProps['onShown'],
    onHide: props.onHide as ResolvedOffcanvasProps['onHide'],
    onHidden: props.onHidden as ResolvedOffcanvasProps['onHidden'],
  };
}

interface OffcanvasActions {
  show(): Promise<void>;
  hide(): Promise<void>;
}

export type Offcanvas = FunctionalComponent<
  ResolvedOffcanvasProps,
  OffcanvasState,
  HTMLElement,
  OffcanvasActions
>;

function validateStatePatch(patch: Partial<OffcanvasState>): void {
  validateParam('state', patch, { type: 'plainObject' }, 'Offcanvas.setState');
  for (const key of Object.keys(patch)) {
    if (!Object.hasOwn(OFFCANVAS_STATE_SCHEMA, key)) {
      throw new Error(
        `Offcanvas.setState: "${key}" is not a supported state key.`
      );
    }
    const stateKey = key as keyof typeof OFFCANVAS_STATE_SCHEMA;
    validateParam(
      key,
      patch[key as keyof OffcanvasState],
      OFFCANVAS_STATE_SCHEMA[stateKey],
      'Offcanvas.setState'
    );
  }
}

const instantiateOffcanvas = defineComponent<
  OffcanvasProps,
  ResolvedOffcanvasProps,
  OffcanvasState,
  HTMLElement,
  OffcanvasActions
>({
  name: 'Offcanvas',
  resolveProps: normalizeProps,
  state: (props) => ({
    content: props.content,
    visible: false,
    loading: false,
  }),
  setup(context) {
    const { props, state } = context;
    const [resolvedContent, setResolvedContent] =
      createSignal<ResolvedOffcanvasContent>({
        value: typeof props.content === 'function' ? null : props.content,
      });
    const runtime: OffcanvasRuntimeExtras = {
      cache: { content: null, hasContent: false, updatedAt: 0 },
      contentLoadId: 0,
    };
    const instance = () => context.component;
    let visibilityId = 0;
    let visibilityTask = Promise.resolve();
    const motionOptions = { duration: 300, easing: 'ease' };
    const layer = createOverlayLayer({
      panel: () => context.element,
      surface: () => context.element,
      backdrop: () => backdrop?.element ?? null,
      modal: props.overlay,
      lockScroll: props.bodyOverflow,
      dismiss(reason) {
        if (!state.visible) return false;
        if (reason === 'escape-key' ? !props.escClose : !props.bgClose)
          return false;
        void instance().hide().catch(reportVisibilityError);
        return true;
      },
    });
    const backdrop = props.overlay
      ? createBackdrop({
          className: props.className.overlay || undefined,
          blur: props.filter ? '2px' : undefined,
          visible: () => state.visible,
          onPress: (event) => layer.backdrop(event),
          enter: motionOptions,
          leave: motionOptions,
        })
      : null;
    const portal = createPortal(() => context.element, {
      before: () => backdrop?.element ?? null,
    });

    const hiddenPanel = {
      transform: OFFCANVAS_HIDDEN_TRANSFORM[props.direction],
    };
    const visiblePanel = { transform: 'translate(0, 0)' };
    const panelMotion = createTransition(() => instance().element, {
      enter: { keyframes: [hiddenPanel, visiblePanel] },
      leave: { keyframes: [visiblePanel, hiddenPanel] },
      options: motionOptions,
    });
    const motion = createMotionGroup(
      ...(props.animate === 'slide' ? [panelMotion] : []),
      ...(backdrop ? [backdrop.motion] : [])
    );

    const presence = createPresence({
      elements: () => [backdrop?.element, instance().element],
      mount: () => {
        portal.mount((target) => instance().mount(target));
      },
      activate: () => {
        layer.open();
      },
      deactivate: () => {
        layer.leave();
      },
      motion,
      unmount: () => {
        instance().unmount();
      },
    });
    context.own(() => {
      presence.cancel();
      portal.unmount();
      layer.close();
    });

    const clearCache = (): void => {
      runtime.cache = { content: null, hasContent: false, updatedAt: 0 };
    };

    const isCacheValid = (): boolean => {
      if (!props.cache || !runtime.cache.hasContent) return false;
      const ttl = normalizeTtl(props.ttl);
      return !ttl || Date.now() - runtime.cache.updatedAt <= ttl;
    };
    const renderResolvedContent = (): RenderableContent<Offcanvas> => {
      const content = resolvedContent().value;
      return typeof content === 'function' ? content(instance()) : content;
    };

    const loadContent = async (): Promise<void> => {
      const content = state.content;
      if (typeof content !== 'function') {
        runtime.contentLoadId += 1;
        flushSync(() => {
          setResolvedContent({ value: content });
          state.loading = false;
        });
        return;
      }
      if (isCacheValid()) {
        runtime.contentLoadId += 1;
        flushSync(() => {
          setResolvedContent({ value: runtime.cache.content });
          state.loading = false;
        });
        return;
      }

      const loadId = ++runtime.contentLoadId;
      flushSync(() => {
        state.loading = true;
        setResolvedContent({ value: null });
      });
      try {
        const result = await Promise.resolve(content(instance()));
        if (instance().runtime.destroyed || loadId !== runtime.contentLoadId)
          return;
        if (props.cache) {
          runtime.cache = {
            content: result,
            hasContent: true,
            updatedAt: Date.now(),
          };
        }
        flushSync(() => {
          setResolvedContent({ value: result });
        });
      } catch (error) {
        if (!context.runtime.destroyed && loadId === runtime.contentLoadId)
          throw error;
      } finally {
        if (!instance().runtime.destroyed && loadId === runtime.contentLoadId) {
          flushSync(() => {
            state.loading = false;
          });
        }
      }
    };

    function reportVisibilityError(error: unknown): void {
      console.error('Offcanvas visibility error:', error);
    }

    const notify = async (hook: ResolvedOffcanvasProps['onShown']) => {
      await hook?.(instance());
    };

    const syncVisibility = async (
      visible: boolean,
      id: number
    ): Promise<void> => {
      const showing =
        presence.phase === 'entering' || presence.phase === 'visible';
      if (visible === showing) return;
      const current = () =>
        id === visibilityId &&
        !context.runtime.destroyed &&
        state.visible === visible;
      try {
        const hook = visible ? props.onShow : props.onHide;
        const pending = hook?.(instance());
        if (pending) await pending;
      } catch (error) {
        if (!current()) return;
        state.visible = showing;
        throw error;
      }
      if (!current()) return;

      if (visible) {
        if (presence.phase === 'visible') return;
        const entering = presence.enter().then((completed) => {
          if (completed && current()) {
            void notify(props.onShown).catch(reportVisibilityError);
          }
        });
        await Promise.all([entering, loadContent()]);
        return;
      }

      runtime.contentLoadId += 1;
      flushSync(() => {
        state.loading = false;
      });
      if ((await presence.leave()) && current()) {
        void notify(props.onHidden).catch(reportVisibilityError);
      }
    };

    const setVisible = async (visible: boolean): Promise<void> => {
      if (!context.runtime.built) {
        throw new Error(
          `Offcanvas.${visible ? 'show' : 'hide'}: call build() first.`
        );
      }
      instance().setState('visible', visible);
      await visibilityTask;
    };

    const actions: OffcanvasActions = {
      show: () => setVisible(true),
      hide: () => setVisible(false),
    };

    return {
      actions,
      validateStatePatch,
      view() {
        backdrop?.build();

        createEffect(() => {
          const content = state.content;
          validateParam(
            'content',
            content,
            OFFCANVAS_STATE_SCHEMA.content,
            'Offcanvas.state'
          );
          clearCache();
          if (typeof content === 'function') {
            setResolvedContent({ value: null });
            if (
              untrack(
                () =>
                  state.visible &&
                  (presence.phase === 'entering' ||
                    presence.phase === 'visible')
              )
            ) {
              void loadContent().catch((error) =>
                console.error('Offcanvas.content error:', error)
              );
            }
          } else {
            runtime.contentLoadId += 1;
            setResolvedContent({ value: content });
            state.loading = false;
          }
        });

        createEffect(() => {
          const visible = state.visible;
          untrack(() => {
            visibilityTask = syncVisibility(visible, ++visibilityId);
            void visibilityTask.catch(reportVisibilityError);
          });
        });

        return jsx('div', {
          className: props.className.root,
          style: panelPosition(props.direction),
          id: props.id,
          role: 'dialog',
          'aria-label': props.ariaLabelledBy ? undefined : props.ariaLabel,
          'aria-labelledby': props.ariaLabelledBy || undefined,
          tabIndex: -1,
          'aria-modal': props.overlay ? 'true' : 'false',
          'aria-expanded': () => String(state.visible),
          'data-mount': () => (state.visible ? 'true' : 'false'),
          'data-offcanvas': 'root',
          'data-direction': props.direction,
          'data-animate': props.animate,
          onClick: (event: Event) => {
            if (!(event.target instanceof Element)) return;
            const action = event.target.closest<HTMLElement>('[data-action]');
            if (
              action?.dataset.action === 'close' ||
              action?.dataset.action === 'cancel'
            ) {
              void instance().hide().catch(reportVisibilityError);
            }
          },
          children: jsx('div', {
            className: props.className.content,
            style: { position: 'relative', height: '100%', overflowY: 'auto' },
            'data-offcanvas-panel': props.id,
            'data-offcanvas-content': props.id,
            children: () =>
              asRenderable(
                state.loading ? createLoading() : renderResolvedContent()
              ),
          }),
        }) as HTMLElement;
      },
      onUnmount() {
        portal.unmount();
        layer.close();
        if (!state.visible) return;
        visibilityId += 1;
        presence.cancel();
        state.visible = false;
        state.loading = false;
        runtime.contentLoadId += 1;
      },
      onDestroy() {
        visibilityId += 1;
        runtime.contentLoadId += 1;
      },
    };
  },
});

export function createOffcanvas(input: OffcanvasProps = {}): Offcanvas {
  return instantiateOffcanvas(input);
}
