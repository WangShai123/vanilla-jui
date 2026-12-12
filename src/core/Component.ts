import {
  createDeepStore,
  createScope,
  flushSync,
  untrack,
} from 'vanilla-signal';

import { isPlainObject } from '../utilities/object.ts';
import { createOwnedView } from './view.ts';

export type ComponentProps = Record<string, unknown>;
export type ComponentState = Record<string, unknown>;
export type ComponentCleanup = void | (() => void) | { destroy: () => void };

export interface ComponentRuntime {
  built: boolean;
  mounted: boolean;
  destroyed: boolean;
}

export type ComponentLifecycleEvent = 'build' | 'mount' | 'unmount' | 'destroy';
export type ComponentListener = (...args: unknown[]) => void;

export interface ComponentController<
  TProps extends ComponentProps = ComponentProps,
  TState extends ComponentState = ComponentState,
  TElement extends Element = HTMLElement,
> {
  readonly props: TProps;
  readonly state: TState;
  readonly runtime: ComponentRuntime;
  readonly element: TElement | null;
  build(): this;
  mount(container: Element | DocumentFragment): this;
  unmount(): this;
  setState(patch?: Partial<TState> | null): this;
  setState<TKey extends keyof TState>(key: TKey, value: TState[TKey]): this;
  own(cleanup: ComponentCleanup): this;
  on(event: string, listener: ComponentListener): this;
  off(event: string, listener: ComponentListener): this;
  emit(event: string, ...args: unknown[]): this;
  destroy(): void;
}

export type FunctionalComponent<
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object = object,
> = ComponentController<TProps, TState, TElement> & TActions;

export interface ComponentContext<
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
> {
  readonly props: TProps;
  readonly state: TState;
  readonly runtime: ComponentRuntime;
  readonly element: TElement | null;
  own: (cleanup: ComponentCleanup) => void;
  assertActive: (operation: string) => void;
  emit: (event: string, ...args: unknown[]) => void;
}

export interface ComponentSetupContext<
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object,
> extends ComponentContext<TProps, TState, TElement> {
  readonly component: FunctionalComponent<TProps, TState, TElement, TActions>;
}

interface ComponentSetup<
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object,
> {
  view: (context: ComponentContext<TProps, TState, TElement>) => TElement;
  actions?: TActions;
  normalizeStatePatch?: (patch: Partial<TState>) => Partial<TState>;
  validateStatePatch?: (patch: Partial<TState>, state: TState) => void;
  onBuild?: (context: ComponentContext<TProps, TState, TElement>) => void;
  onMount?: (
    context: ComponentContext<TProps, TState, TElement>
  ) => ComponentCleanup;
  onUnmount?: (context: ComponentContext<TProps, TState, TElement>) => void;
  onDestroy?: (context: ComponentContext<TProps, TState, TElement>) => void;
}

export interface ComponentDefinition<
  TInput,
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object = object,
> {
  name: string;
  ownsElement?: boolean;
  resolveProps: (input: TInput) => TProps;
  state: (props: TProps) => TState;
  setup: (
    context: ComponentSetupContext<TProps, TState, TElement, TActions>
  ) => ComponentSetup<TProps, TState, TElement, TActions>;
}

function runCleanup(cleanup: ComponentCleanup): void {
  try {
    if (typeof cleanup === 'function') cleanup();
    else if (cleanup) cleanup.destroy();
  } catch {
    // A failed disposer should leave other resources available for cleanup.
  }
}

export function defineComponent<
  TInput,
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object = object,
>(
  definition: ComponentDefinition<TInput, TProps, TState, TElement, TActions>
): (input: TInput) => FunctionalComponent<TProps, TState, TElement, TActions> {
  return (input) => {
    const props = definition.resolveProps(input);
    const state = createDeepStore(definition.state(props)) as TState;
    return instantiate(
      definition.name,
      props,
      state,
      definition.setup,
      definition.ownsElement
    );
  };
}

function instantiate<
  TProps extends ComponentProps,
  TState extends ComponentState,
  TElement extends Element,
  TActions extends object,
>(
  name: string,
  props: TProps,
  state: TState,
  setup: ComponentDefinition<
    unknown,
    TProps,
    TState,
    TElement,
    TActions
  >['setup'],
  ownsElement = true
): FunctionalComponent<TProps, TState, TElement, TActions> {
  const runtime = { built: false, mounted: false, destroyed: false };
  const listeners = new Map<string, Set<ComponentListener>>();
  const resources = new Set<ComponentCleanup>();
  const scope = createScope();
  let element: TElement | null = null;
  let disposeView: (() => void) | undefined;
  let disposeMount: (() => void) | undefined;
  let component: FunctionalComponent<TProps, TState, TElement, TActions>;

  const assertActive = (operation: string): void => {
    if (runtime.destroyed)
      throw new Error(`${name}.${operation}: instance destroyed`);
  };
  const emit = (event: string, ...args: unknown[]): void => {
    for (const listener of listeners.get(event) || []) {
      runCleanup(() => listener(...args));
    }
  };
  const own = (cleanup: ComponentCleanup): void => {
    if (!cleanup) return;
    if (runtime.destroyed) runCleanup(cleanup);
    else resources.add(cleanup);
  };
  const releaseMount = (): void => {
    const dispose = disposeMount;
    disposeMount = undefined;
    runCleanup(dispose);
  };

  const context: ComponentSetupContext<TProps, TState, TElement, TActions> = {
    props,
    state,
    runtime,
    get element() {
      return element;
    },
    get component() {
      if (!component)
        throw new Error(`${name}: component is unavailable during setup`);
      return component;
    },
    own,
    assertActive,
    emit,
  };

  const controller: ComponentController<TProps, TState, TElement> = {
    props,
    state,
    runtime,
    get element() {
      return element;
    },
    build() {
      assertActive('build');
      if (runtime.built) return component;
      const previousResources = new Set(resources);
      try {
        const ownedView = scope.run(() =>
          createOwnedView(() => definition.view(context), {
            removeOnDispose: ownsElement,
          })
        );
        if (!ownedView)
          throw new Error(`${name}.build: instance scope disposed`);
        element = ownedView.element;
        disposeView = ownedView.dispose;
        runtime.built = true;
        definition.onBuild?.(context);
      } catch (error) {
        runCleanup(disposeView);
        disposeView = undefined;
        element = null;
        runtime.built = false;
        for (const cleanup of [...resources].reverse()) {
          if (!previousResources.has(cleanup)) {
            resources.delete(cleanup);
            runCleanup(cleanup);
          }
        }
        throw error;
      }
      emit('build', component);
      return component;
    },
    mount(container) {
      assertActive('mount');
      if (!runtime.built) component.build();
      if (!element)
        throw new Error(`${name}.mount: view did not create an element.`);
      if (runtime.mounted && element.parentNode === container) return component;
      if (runtime.mounted) component.unmount();
      if (element.parentNode !== container) container.appendChild(element);
      runtime.mounted = true;
      const onMount = definition.onMount;
      if (onMount) {
        const mountScope = createScope();
        let cleanup: ComponentCleanup;
        const dispose = () => {
          runCleanup(cleanup);
          mountScope.dispose();
        };
        disposeMount = dispose;
        try {
          cleanup = mountScope.run(() => untrack(() => onMount(context)));
          if (disposeMount !== dispose) runCleanup(cleanup);
        } catch (error) {
          if (disposeMount === dispose) component.unmount();
          throw error;
        }
      }
      if (runtime.mounted) emit('mount', component, container);
      return component;
    },
    unmount() {
      assertActive('unmount');
      if (!runtime.mounted && !element?.parentNode) return component;
      runtime.mounted = false;
      try {
        definition.onUnmount?.(context);
      } finally {
        releaseMount();
        if (ownsElement) element?.remove();
        emit('unmount', component);
      }
      return component;
    },
    setState(
      keyOrPatch: Partial<TState> | keyof TState | null | undefined = {},
      value?: unknown
    ) {
      assertActive('setState');
      const patch =
        typeof keyOrPatch === 'string' && arguments.length > 1
          ? { [keyOrPatch]: value }
          : keyOrPatch;
      if (!isPlainObject(patch)) {
        throw new Error(`${name}.setState: expects a plain object patch.`);
      }
      const normalized = definition.normalizeStatePatch
        ? definition.normalizeStatePatch(patch as Partial<TState>)
        : (patch as Partial<TState>);
      if (!isPlainObject(normalized)) {
        throw new Error(`${name}.setState: expects a plain object patch.`);
      }
      if (definition.validateStatePatch) {
        definition.validateStatePatch(normalized, state);
      } else {
        for (const key of Object.keys(normalized)) {
          if (!Object.hasOwn(state, key)) {
            throw new Error(
              `${name}.setState: "${key}" is not a supported state key.`
            );
          }
        }
      }
      flushSync(() => {
        Object.assign(state, normalized);
      });
      return component;
    },
    own(cleanup) {
      own(cleanup);
      return component;
    },
    on(event, listener) {
      if (!event || typeof listener !== 'function') return component;
      let eventListeners = listeners.get(event);
      if (!eventListeners) {
        eventListeners = new Set();
        listeners.set(event, eventListeners);
      }
      eventListeners.add(listener);
      return component;
    },
    off(event, listener) {
      listeners.get(event)?.delete(listener);
      return component;
    },
    emit(event, ...args) {
      emit(event, ...args);
      return component;
    },
    destroy() {
      if (runtime.destroyed) return;
      runtime.destroyed = true;
      try {
        definition.onDestroy?.(context);
      } finally {
        emit('destroy', component);
        releaseMount();
        releaseInstance();
        runCleanup(disposeView);
        if (ownsElement) element?.remove();
        element = null;
        runtime.built = false;
        runtime.mounted = false;
        listeners.clear();
      }
    },
  };
  const releaseInstance = (): void => {
    for (const cleanup of [...resources].reverse()) runCleanup(cleanup);
    resources.clear();
    runCleanup(() => scope.dispose());
  };

  let definition: ComponentSetup<TProps, TState, TElement, TActions>;
  try {
    const configuration = scope.run(() => untrack(() => setup(context)));
    if (!configuration) throw new Error(`${name}: setup did not return a view`);
    definition = configuration;
    const actions = Object.getOwnPropertyDescriptors(definition.actions ?? {});
    for (const key of Reflect.ownKeys(actions)) {
      if (Object.hasOwn(controller, key)) {
        throw new Error(
          `${name}: action "${String(key)}" conflicts with the component API`
        );
      }
    }
    component = Object.defineProperties(
      controller,
      actions
    ) as typeof component;
  } catch (error) {
    runtime.destroyed = true;
    releaseInstance();
    throw error;
  }
  return component;
}
