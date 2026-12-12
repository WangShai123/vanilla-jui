import {
  createEffect,
  createSignal,
  flushSync,
  jsx,
  untrack,
} from 'vanilla-signal';
import { translate } from '../utilities/locale.ts';
import {
  type FunctionalComponent,
  defineComponent,
} from '../core/Component.ts';
import { icon } from '../primitives/icons.ts';
import { createLoading } from '../primitives/loading.ts';
import {
  asRenderable,
  joinClasses,
  type RenderableContent,
} from '../utilities/dom.ts';
import { domId } from '../utilities/id.ts';
import { createBackdrop } from '../core/backdrop.ts';
import { createPortal } from '../core/portal.ts';
import { popupLayoutStyle } from '../core/popup-layout.ts';
import {
  createMotionGroup,
  createTransition,
  type TransitionTarget,
} from '../core/motion.ts';
import { createPresence } from '../core/presence.ts';
import { createOverlayLayer } from '../core/overlay.ts';
import {
  type ConfigRule,
  type ConfigSchema,
  resolveConfig,
} from '../utilities/config.ts';
import { validateParam } from '../utilities/types.ts';

type ModalTextInput = Partial<ModalText> & Record<string, unknown>;
type ModalContentResult = RenderableContent<Modal>;
type ModalContent =
  | ModalContentResult
  | ((modal: Modal) => ModalContentResult | Promise<ModalContentResult>);
interface ResolvedModalContent {
  value: ModalContentResult;
}

export interface ModalClassNames {
  layout: string;
  modal: string;
  header: string;
  body: string;
  footer: string;
  title: string;
  closeBtn: string;
  cancelBtn: string;
  confirmBtn: string;
  button: string;
}

export type ModalClassNameConfig = Partial<ModalClassNames>;

export interface ModalText {
  title: string;
  confirm: string;
  cancel: string;
}

type ModalStyle = string | Partial<CSSStyleDeclaration> | null;

const MODAL_ENTER = { duration: 200, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' };
const MODAL_LEAVE = { duration: 150, easing: 'cubic-bezier(0.4, 0, 1, 1)' };

export interface ModalProps extends Record<string, unknown> {
  content?: ModalContent;
  cache?: boolean;
  ttl?: number;
  position?: string;
  showCancel?: boolean;
  showClose?: boolean;
  fullscreen?: boolean;
  text?: ModalTextInput;
  onShow?: ((modal: Modal) => void | Promise<void>) | null;
  onShown?: ((modal: Modal) => void | Promise<void>) | null;
  onHide?: ((modal: Modal) => void | Promise<void>) | null;
  onHidden?: ((modal: Modal) => void | Promise<void>) | null;
  onConfirm?: ((modal: Modal) => void | Promise<void>) | null;
  onCancel?: ((modal: Modal) => void | Promise<void>) | null;
  header?: boolean;
  footer?: boolean;
  style?: ModalStyle;
  id?: string | null;
  escClose?: boolean;
  bgClose?: boolean;
  className?: ModalClassNameConfig;
}

interface ResolvedModalProps extends Record<string, unknown> {
  content: ModalContent;
  cache: boolean;
  ttl: number;
  position: string;
  showCancel: boolean;
  showClose: boolean;
  fullscreen: boolean;
  style: ModalStyle;
  text: ModalText;
  onShow: NonNullable<ModalProps['onShow']> | null;
  onShown: NonNullable<ModalProps['onShown']> | null;
  onHide: NonNullable<ModalProps['onHide']> | null;
  onHidden: NonNullable<ModalProps['onHidden']> | null;
  onConfirm: NonNullable<ModalProps['onConfirm']> | null;
  onCancel: NonNullable<ModalProps['onCancel']> | null;
  header: boolean;
  footer: boolean;
  id: string;
  escClose: boolean;
  bgClose: boolean;
  className: ModalClassNames;
}

interface ModalState extends Record<string, unknown> {
  content: ModalContent;
  loading: boolean;
  processing: boolean;
  visible: boolean;
}

interface ModalCache {
  initial: ResolvedModalProps;
  content: ModalContentResult;
  contentSource: ModalContent | null;
  hasContent: boolean;
  updatedAt: number;
}

type ModalStatePatch = Partial<ModalState>;

const DEFAULT_CLASS_NAMES: ModalClassNames = {
  layout: '',
  modal: 'j-modal',
  header: 'modal-header',
  body: 'modal-body',
  footer: 'modal-footer',
  title: 'modal-title',
  button: 'j-btn',
  closeBtn: 'is-icon is-sm is-ghost',
  cancelBtn: 'is-ghost',
  confirmBtn: 'is-solid',
};

function createDefaultText(): ModalText {
  return {
    title: translate('Tip'),
    confirm: translate('Confirm'),
    cancel: translate('Cancel'),
  };
}

function cloneProps(props: ResolvedModalProps): ResolvedModalProps {
  return {
    ...props,
    text: { ...props.text },
    className: { ...props.className },
  };
}

function createModalState(props: ResolvedModalProps): ModalState {
  return {
    content: props.content,
    loading: false,
    processing: false,
    visible: false,
  };
}

function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return !!value && typeof (value as PromiseLike<T>).then === 'function';
}

function normalizeTtl(ttl: number): number {
  return Number.isFinite(ttl) ? Math.max(0, ttl) : 0;
}

const MODAL_CONTENT_RULE = {
  type: 'renderable',
};

const MODAL_TEXT_RULE = {
  defaultFactory: createDefaultText,
  type: 'plainObject',
  merge: 'shallow',
  schema: {
    title: 'string',
    confirm: 'string',
    cancel: 'string',
  },
} satisfies ConfigRule<ModalProps>;

const MODAL_CLASS_NAMES_SCHEMA = {
  layout: 'string',
  modal: 'string',
  header: 'string',
  body: 'string',
  footer: 'string',
  title: 'string',
  closeBtn: 'string',
  cancelBtn: 'string',
  confirmBtn: 'string',
  button: 'string',
} satisfies ConfigSchema;

const MODAL_PROPS_SCHEMA = {
  content: { default: '', ...MODAL_CONTENT_RULE },
  cache: { default: false, type: 'boolean' },
  ttl: { default: 0, type: 'number' },
  position: { default: 'center', type: 'string' },
  showCancel: { default: true, type: 'boolean' },
  showClose: { default: true, type: 'boolean' },
  fullscreen: { default: false, type: 'boolean' },
  style: { default: null, types: ['string', 'plainObject', 'null'] },
  text: MODAL_TEXT_RULE,
  onShow: { default: null, types: ['function', 'null'] },
  onShown: { default: null, types: ['function', 'null'] },
  onHide: { default: null, types: ['function', 'null'] },
  onHidden: { default: null, types: ['function', 'null'] },
  onConfirm: { default: null, types: ['function', 'null'] },
  onCancel: { default: null, types: ['function', 'null'] },
  header: { default: true, type: 'boolean' },
  footer: { default: true, type: 'boolean' },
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
  escClose: { default: false, type: 'boolean' },
  bgClose: { default: false, type: 'boolean' },
  className: {
    default: DEFAULT_CLASS_NAMES,
    type: 'plainObject',
    merge: 'shallow',
    schema: MODAL_CLASS_NAMES_SCHEMA,
  },
} satisfies ConfigSchema<ModalProps>;

const MODAL_STATE_SCHEMA = {
  content: MODAL_PROPS_SCHEMA.content,
  loading: { default: false, type: 'boolean' },
  processing: { default: false, type: 'boolean' },
  visible: { default: false, type: 'boolean' },
};

const MODAL_UPDATE_RULE = {
  type: 'plainObject',
};

function normalizeProps(input: ModalProps): ResolvedModalProps {
  const props = resolveConfig(input, MODAL_PROPS_SCHEMA, 'Modal');
  return {
    content: props.content as ModalContent,
    cache: props.cache as boolean,
    ttl: normalizeTtl(props.ttl as number),
    position: props.position as string,
    showCancel: props.showCancel as boolean,
    showClose: props.showClose as boolean,
    fullscreen: props.fullscreen as boolean,
    text: props.text as ModalText,
    onShow: props.onShow as ResolvedModalProps['onShow'],
    onShown: props.onShown as ResolvedModalProps['onShown'],
    onHide: props.onHide as ResolvedModalProps['onHide'],
    onHidden: props.onHidden as ResolvedModalProps['onHidden'],
    onConfirm: props.onConfirm as ResolvedModalProps['onConfirm'],
    onCancel: props.onCancel as ResolvedModalProps['onCancel'],
    header: props.header as boolean,
    footer: props.footer as boolean,
    id: props.id as string,
    escClose: props.escClose as boolean,
    bgClose: props.bgClose as boolean,
    className: props.className as ModalClassNames,
    style: props.style as ModalStyle,
  };
}

interface ModalActions {
  show(): Modal;
  hide(): Modal;
  reset(): Modal;
}

export type Modal = FunctionalComponent<
  ResolvedModalProps,
  ModalState,
  HTMLElement,
  ModalActions
>;

function createModalTransition(
  target: TransitionTarget,
  hidden: Keyframe,
  visible: Keyframe
) {
  const keyframes =
    (from: Keyframe, to: Keyframe) =>
    (element: Element, interrupted: boolean): Keyframe[] => {
      if (!interrupted) return [from, to];
      const style =
        element.ownerDocument.defaultView?.getComputedStyle(element);
      return [
        {
          opacity: style?.opacity || from.opacity,
          ...(from.transform && {
            transform: style?.transform || from.transform,
          }),
        },
        to,
      ];
    };
  return createTransition(target, {
    enter: {
      keyframes: keyframes(hidden, visible),
      options: MODAL_ENTER,
    },
    leave: {
      keyframes: keyframes(visible, hidden),
      options: MODAL_LEAVE,
    },
  });
}

const instantiateModal = defineComponent<
  ModalProps,
  ResolvedModalProps,
  ModalState,
  HTMLElement,
  ModalActions
>({
  name: 'Modal',
  resolveProps: normalizeProps,
  state: createModalState,
  setup(context) {
    const { props, state } = context;
    const cache: ModalCache = {
      initial: cloneProps(props),
      content: null,
      contentSource: null,
      hasContent: false,
      updatedAt: 0,
    };
    const events = new Map<string, () => void>();
    const [motionVisible, setMotionVisible] = createSignal(false);
    const [resolvedContent, setResolvedContent] =
      createSignal<ResolvedModalContent>({ value: null });
    const instance = () => context.component;
    let dialog: HTMLElement | null = null;
    let loadingElement: HTMLDivElement | null = null;
    let contentLoadId = 0;
    let actionId = 0;

    const isBusy = (): boolean => state.processing;
    const isContentCacheValid = (source: ModalContent): boolean => {
      if (!props.cache || !cache.hasContent || cache.contentSource !== source) {
        return false;
      }
      const ttl = normalizeTtl(props.ttl);
      return !ttl || Date.now() - cache.updatedAt <= ttl;
    };
    const setContentCache = (
      source: ModalContent,
      content: ModalContentResult
    ): void => {
      if (!props.cache) return;
      cache.content = content;
      cache.contentSource = source;
      cache.hasContent = true;
      cache.updatedAt = Date.now();
    };
    const clearContentCache = (): void => {
      cache.content = null;
      cache.contentSource = null;
      cache.hasContent = false;
      cache.updatedAt = 0;
    };
    const clearEvents = (): void => {
      for (const dispose of events.values()) dispose();
      events.clear();
    };
    const listen = (
      key: string,
      target: EventTarget,
      type: string,
      listener: EventListener
    ): void => {
      events.get(key)?.();
      target.addEventListener(type, listener);
      events.set(key, () => target.removeEventListener(type, listener));
    };
    const layer = createOverlayLayer({
      panel: () => dialog,
      surface: () => context.element,
      backdrop: () => backdrop.element,
      modal: true,
      lockScroll: true,
      dismiss(reason) {
        if (!state.visible || isBusy()) return false;
        if (reason === 'escape-key' ? !props.escClose : !props.bgClose)
          return false;
        instance().hide();
        return true;
      },
    });
    const backdrop = createBackdrop({
      blur: '4px',
      visible: motionVisible,
      onPress: (event) => layer.backdrop(event),
      enter: MODAL_ENTER,
      leave: MODAL_LEAVE,
    });
    const portal = createPortal(() => context.element, {
      before: () => backdrop.element,
    });
    const motion = createMotionGroup(
      backdrop.motion,
      createModalTransition(
        () => dialog,
        { opacity: 0, transform: 'translateY(8px) scale(0.98)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      )
    );
    const presence = createPresence({
      elements: () => [backdrop.element, instance().element],
      mount: () => {
        portal.mount((target) => instance().mount(target));
      },
      activate() {
        setMotionVisible(true);
        layer.open();
      },
      deactivate() {
        setMotionVisible(false);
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
    const syncLoadingElement = (): void => {
      const busy = state.loading || state.processing;
      if (busy) {
        if (!loadingElement) loadingElement = createLoading();
        if (dialog && loadingElement.parentElement !== dialog) {
          dialog.append(loadingElement);
        }
        return;
      }
      loadingElement?.remove();
      loadingElement = null;
    };
    const setProcessing = (value: boolean): void => {
      if (state.processing === value) return;
      flushSync(() => {
        state.processing = value;
      });
    };
    const finishProcessing = (): void => {
      if (state.visible && presence.phase !== 'leaving') {
        setProcessing(false);
      }
    };
    const loadContent = (source: ModalContent = state.content): void => {
      if (isContentCacheValid(source)) {
        contentLoadId += 1;
        flushSync(() => {
          setResolvedContent({ value: cache.content });
          state.loading = false;
        });
        return;
      }

      const loadId = ++contentLoadId;
      if (typeof source !== 'function') {
        clearContentCache();
        flushSync(() => {
          setResolvedContent({ value: source });
          state.loading = false;
        });
        return;
      }

      let result: ModalContentResult | Promise<ModalContentResult>;
      try {
        result = source(instance());
      } catch (error) {
        console.error('Modal.content error:', error);
        flushSync(() => {
          setResolvedContent({ value: null });
          state.loading = false;
        });
        return;
      }
      if (!isPromiseLike<ModalContentResult>(result)) {
        setContentCache(source, result);
        flushSync(() => {
          setResolvedContent({ value: result });
          state.loading = false;
        });
        return;
      }

      flushSync(() => {
        state.loading = true;
        setResolvedContent({ value: null });
      });
      void Promise.resolve(result)
        .then((content) => {
          if (instance().runtime.destroyed || loadId !== contentLoadId) return;
          setContentCache(source, content);
          flushSync(() => {
            setResolvedContent({ value: content });
          });
        })
        .catch((error) => {
          if (instance().runtime.destroyed || loadId !== contentLoadId) return;
          console.error('Modal.content error:', error);
          flushSync(() => {
            setResolvedContent({ value: null });
          });
        })
        .finally(() => {
          if (!instance().runtime.destroyed && loadId === contentLoadId) {
            flushSync(() => {
              state.loading = false;
            });
          }
        });
    };
    const handleConfirm = (): void => {
      if (isBusy()) return;
      const id = ++actionId;
      let result: void | Promise<void> | undefined;
      try {
        result = props.onConfirm?.(instance());
      } catch (error) {
        console.error('Modal.onConfirm error:', error);
        return;
      }
      if (!isPromiseLike<void>(result) || id !== actionId) return;
      setProcessing(true);
      void Promise.resolve(result)
        .catch((error) => {
          if (id === actionId) console.error('Modal.onConfirm error:', error);
        })
        .finally(() => {
          if (id === actionId) finishProcessing();
        });
    };
    const handleCancel = (): void => {
      if (isBusy()) return;
      const id = ++actionId;
      let result: void | Promise<void> | undefined;
      try {
        result = props.onCancel?.(instance());
      } catch (error) {
        console.error('Modal.onCancel error:', error);
        return;
      }
      if (id !== actionId) return;
      if (!isPromiseLike<void>(result)) {
        instance().hide();
        return;
      }
      setProcessing(true);
      void Promise.resolve(result)
        .then(() => {
          if (id !== actionId) return;
          instance().hide();
        })
        .catch((error) => {
          if (id === actionId) console.error('Modal.onCancel error:', error);
        })
        .finally(() => {
          if (id === actionId) {
            finishProcessing();
          }
        });
    };
    const bindVisibleEvents = (): void => {
      if (!dialog) return;
      clearEvents();
      listen('dialog', dialog, 'click', (event) => {
        const target = event.target instanceof Element ? event.target : null;
        const action =
          target?.closest<HTMLElement>('[data-action]')?.dataset.action;
        if (action === 'cancel' || action === 'close') handleCancel();
        else if (action === 'confirm') handleConfirm();
      });
    };
    const notify = (
      name: 'onShow' | 'onShown' | 'onHide' | 'onHidden'
    ): void => {
      const report = (error: unknown): void => {
        console.error(`Modal.${name} error:`, error);
      };
      try {
        void Promise.resolve(props[name]?.(instance())).catch(report);
      } catch (error) {
        report(error);
      }
    };
    const showFromState = (): void => {
      if (presence.phase === 'visible' || presence.phase === 'entering') return;
      if (!instance().element) {
        throw new Error('Modal.show: build() must be called before show().');
      }
      if (presence.phase === 'leaving') setProcessing(false);
      notify('onShow');
      if (!state.visible || context.runtime.destroyed) return;
      const entering = presence.enter();
      bindVisibleEvents();
      void entering
        .then((completed) => {
          if (completed && !context.runtime.destroyed) notify('onShown');
        })
        .catch((error) => console.error('Modal enter error:', error));
    };
    const hideFromState = (): void => {
      if (presence.phase === 'hidden' || presence.phase === 'leaving') return;
      actionId += 1;
      notify('onHide');
      if (state.visible || context.runtime.destroyed) return;
      clearEvents();
      contentLoadId += 1;
      const clearClosedState = (): void => {
        if (!state.visible && !context.runtime.destroyed) {
          flushSync(() => {
            state.loading = false;
            state.processing = false;
            if (!props.cache) setResolvedContent({ value: null });
          });
          notify('onHidden');
        }
      };
      void presence
        .leave()
        .then((completed) => {
          if (completed) clearClosedState();
        })
        .catch((error) => {
          console.error('Modal leave error:', error);
          clearClosedState();
        });
    };

    return {
      actions: {
        show() {
          if (!instance().runtime.built) {
            throw new Error(
              'Modal.show: build() must be called before show().'
            );
          }
          instance().setState('visible', true);
          return instance();
        },
        hide() {
          flushSync(() => {
            state.visible = false;
          });
          return instance();
        },
        reset() {
          actionId += 1;
          contentLoadId += 1;
          const unchanged = state.content === cache.initial.content;
          clearContentCache();
          if (!state.visible) setResolvedContent({ value: null });
          instance().setState({
            content: cache.initial.content,
            loading: false,
            processing: false,
          });
          if (state.visible && unchanged) loadContent();
          return instance();
        },
      },
      normalizeStatePatch(patch: ModalStatePatch) {
        return {
          ...patch,
        };
      },
      validateStatePatch(patch: ModalStatePatch) {
        validateParam('state', patch, MODAL_UPDATE_RULE, 'Modal.setState');
        for (const key of Object.keys(patch)) {
          if (!Object.hasOwn(MODAL_STATE_SCHEMA, key)) {
            throw new Error(
              `Modal.setState: "${key}" is not a supported state key.`
            );
          }
          validateParam(
            key,
            patch[key as keyof ModalStatePatch],
            MODAL_STATE_SCHEMA[key as keyof typeof MODAL_STATE_SCHEMA],
            'Modal.setState'
          );
        }
      },
      view: () => {
        backdrop.build();
        dialog = jsx('div', {
          className: joinClasses(
            props.className.modal,
            props.fullscreen ? 'is-fullscreen' : ''
          ),
          id: props.id,
          role: 'document',
          tabIndex: -1,
          'data-modal-dialog': props.id,
          style: {
            position: 'relative',
            pointerEvents: 'auto',
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            ...(props.fullscreen
              ? { width: '100%', height: '100%' }
              : {
                  minWidth: 'min(320px, 100%)',
                  maxWidth: 'min(512px, 100%)',
                  maxHeight: 'min(90dvh, 100%)',
                }),
          },
          'data-mount': () => (motionVisible() ? 'true' : 'false'),
          'aria-busy': () => (state.loading ? 'true' : 'false'),
          children: [
            props.header
              ? jsx('div', {
                  className: props.className.header,
                  'data-modal-header': '',
                  children: [
                    jsx('div', {
                      className: props.className.title,
                      id: `${props.id}_title`,
                      'aria-label': props.text.title || 'Modal',
                      children: props.text.title,
                    }),
                    props.showClose
                      ? jsx('button', {
                          type: 'button',
                          className: joinClasses(
                            props.className.button,
                            props.className.closeBtn
                          ),
                          'data-action': 'close',
                          'aria-label': translate('Close'),
                          disabled: () => isBusy() || state.loading,
                          children: icon('close'),
                        })
                      : null,
                  ],
                })
              : null,
            jsx('div', {
              className: props.className.body,
              'data-modal-body': '',
              style: { flex: '1', position: 'relative', overflowY: 'auto' },
              children: () => {
                return asRenderable(resolvedContent().value);
              },
            }),
            props.footer
              ? jsx('div', {
                  className: props.className.footer,
                  'data-modal-footer': '',
                  children: () =>
                    state.loading
                      ? null
                      : [
                          props.showCancel
                            ? jsx('button', {
                                type: 'button',
                                className: joinClasses(
                                  props.className.button,
                                  props.className.cancelBtn
                                ),
                                'data-action': 'cancel',
                                disabled: isBusy,
                                children: props.text.cancel,
                              })
                            : null,
                          jsx('button', {
                            type: 'button',
                            className: joinClasses(
                              props.className.button,
                              props.className.confirmBtn
                            ),
                            'data-action': 'confirm',
                            disabled: isBusy,
                            children: props.text.confirm,
                          }),
                        ],
                })
              : null,
          ],
        }) as HTMLElement;
        if (typeof props.style === 'string') {
          dialog.style.cssText += props.style;
        } else if (props.style) {
          Object.assign(dialog.style, props.style);
        }
        const root = jsx('div', {
          className: props.className.layout || undefined,
          'data-portal': '',
          'data-modal': 'root',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': props.header ? `${props.id}_title` : undefined,
          'aria-label': props.header ? undefined : props.text.title || 'Modal',
          'data-mount': () => String(motionVisible()),
          style: {
            ...popupLayoutStyle(props.position, props.fullscreen),
            pointerEvents: 'none',
          },
          children: dialog,
        });
        createEffect(syncLoadingElement);
        createEffect(() => {
          const visible = state.visible;
          untrack(() => (visible ? showFromState() : hideFromState()));
        });
        createEffect(() => {
          const visible = state.visible;
          const content = state.content;
          untrack(() => {
            if (visible) loadContent(content);
            else {
              contentLoadId += 1;
            }
          });
        });
        return root;
      },
      onUnmount() {
        portal.unmount();
        layer.close();
        if (!state.visible) return;
        actionId += 1;
        presence.cancel();
        state.visible = false;
        state.processing = false;
        setMotionVisible(false);
        clearEvents();
        contentLoadId += 1;
      },
      onDestroy() {
        actionId += 1;
        const wasVisible = presence.phase !== 'hidden';
        if (wasVisible) notify('onHide');
        presence.cancel();
        clearEvents();
        portal.unmount();
        layer.close();
        loadingElement?.remove();
        loadingElement = null;
        dialog = null;
        if (wasVisible) notify('onHidden');
      },
    };
  },
});

export function createModal(input: ModalProps = {}): Modal {
  return instantiateModal(input);
}
