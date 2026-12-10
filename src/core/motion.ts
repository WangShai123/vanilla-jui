export type TransitionTarget = () => Element | null | undefined;

export type AnimationKeyframes = Keyframe[] | PropertyIndexedKeyframes;

export interface AnimationDefinition {
  /** A resolver can read the current styles before an active animation is cancelled. */
  keyframes:
    | AnimationKeyframes
    | ((element: Element, interrupted: boolean) => AnimationKeyframes);
  options?: KeyframeAnimationOptions;
}

export interface MotionOptions {
  options?: KeyframeAnimationOptions;
  respectReducedMotion?: boolean;
}

export interface TransitionDefinition extends MotionOptions {
  enter?: AnimationDefinition;
  leave?: AnimationDefinition;
}

export interface AnimationController {
  play: (
    definition: AnimationDefinition,
    signal?: AbortSignal
  ) => Promise<void>;
  cancel: () => void;
}

export interface MotionController {
  enter: (signal?: AbortSignal) => Promise<void>;
  leave: (signal?: AbortSignal) => Promise<void>;
  cancel: () => void;
}

export interface CollapseTransitionDefinition extends MotionOptions {
  axis?: 'vertical' | 'horizontal';
  fade?: boolean;
  enter?: KeyframeAnimationOptions;
  leave?: KeyframeAnimationOptions;
}

export interface CollapseMotionController extends MotionController {
  setExpanded: (expanded: boolean) => void;
}

const ANIMATION_FINISH_BUFFER_MS = 50;

export function createMotionGroup(
  ...motions: readonly MotionController[]
): MotionController {
  return {
    async enter(signal) {
      await Promise.all(motions.map((motion) => motion.enter(signal)));
    },
    async leave(signal) {
      await Promise.all(motions.map((motion) => motion.leave(signal)));
    },
    cancel() {
      for (const motion of motions) motion.cancel();
    },
  };
}

function waitForAnimation(
  animation: Animation,
  signal?: AbortSignal
): Promise<void> {
  const endTime = animation.effect?.getComputedTiming().endTime;
  const deadline =
    typeof endTime === 'number'
      ? Math.max(0, endTime) + ANIMATION_FINISH_BUFFER_MS
      : Infinity;
  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const complete = (): void => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', complete);
      resolve();
    };
    void animation.finished.then(complete, complete);
    if (signal?.aborted) {
      complete();
      return;
    }
    signal?.addEventListener('abort', complete, { once: true });
    // Allow the browser time to settle the finished promise after the last frame.
    if (deadline <= 2_147_483_647) {
      timeout = setTimeout(() => {
        try {
          animation.finish();
        } catch {
          // The timing or playback rate may have changed since playback began.
        }
        complete();
      }, deadline);
    }
  });
}

function resolvedOptions(
  element: Element,
  timing: KeyframeAnimationOptions | undefined,
  respectReducedMotion = true
): KeyframeAnimationOptions {
  const options: KeyframeAnimationOptions = {
    fill: 'both',
    ...timing,
  };
  const view = element.ownerDocument.defaultView;
  if (
    respectReducedMotion &&
    view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ) {
    options.duration = 0;
    options.delay = 0;
    options.endDelay = 0;
    options.iterations = 1;
  }
  return options;
}

export function createAnimation(
  target: TransitionTarget,
  config: MotionOptions = {}
): AnimationController {
  let current: { element: Element; animation: Animation } | null = null;

  const cancel = (): void => {
    current?.animation.cancel();
    current = null;
  };

  return {
    async play(definition, signal) {
      if (signal?.aborted) return;
      const element = target();
      if (!element || typeof element.animate !== 'function') {
        cancel();
        return;
      }
      const { keyframes, options } = definition;
      const previous = current?.element === element ? current.animation : null;
      const interrupted =
        previous?.pending ||
        previous?.playState === 'running' ||
        previous?.playState === 'paused';
      const frames =
        typeof keyframes === 'function'
          ? keyframes(element, interrupted)
          : keyframes;
      cancel();
      const animation = element.animate(
        frames,
        resolvedOptions(
          element,
          { ...config.options, ...options },
          config.respectReducedMotion
        )
      );
      current = { element, animation };
      await waitForAnimation(animation, signal);
    },
    cancel,
  };
}

export function createTransition(
  target: TransitionTarget,
  definition: TransitionDefinition
): MotionController {
  const animation = createAnimation(target, definition);
  const play = async (
    phase: AnimationDefinition | undefined,
    signal?: AbortSignal
  ): Promise<void> => {
    if (signal?.aborted) return;
    if (phase) return animation.play(phase, signal);
    animation.cancel();
  };

  return {
    enter: (signal) => play(definition.enter, signal),
    leave: (signal) => play(definition.leave, signal),
    cancel: animation.cancel,
  };
}

interface CollapseInlineStyles {
  size: string;
  opacity: string;
  overflow: string;
  visibility: string;
}

export function createCollapseTransition(
  target: () => HTMLElement | null | undefined,
  definition: CollapseTransitionDefinition = {}
): CollapseMotionController {
  const axis = definition.axis || 'vertical';
  let element: HTMLElement | null = null;
  let animation: Animation | null = null;
  let original: CollapseInlineStyles | null = null;
  let visibleOpacity = '1';
  let operation = 0;

  const readSize = (current: HTMLElement): string =>
    axis === 'vertical' ? current.style.height : current.style.width;

  const writeSize = (current: HTMLElement, value: string): void => {
    if (axis === 'vertical') current.style.height = value;
    else current.style.width = value;
  };

  const restore = (): void => {
    if (!element || !original) return;
    writeSize(element, original.size);
    element.style.opacity = original.opacity;
    element.style.overflow = original.overflow;
    element.style.visibility = original.visibility;
  };

  const resolveElement = (): HTMLElement | null => {
    const next = target() || null;
    if (next === element) return element;

    animation?.cancel();
    restore();
    animation = null;
    element = next;
    original = next
      ? {
          size: readSize(next),
          opacity: next.style.opacity,
          overflow: next.style.overflow,
          visibility: next.style.visibility,
        }
      : null;
    visibleOpacity =
      next?.ownerDocument.defaultView?.getComputedStyle(next).opacity || '1';
    return element;
  };

  const applyBoundary = (expanded: boolean): void => {
    const current = resolveElement();
    if (!current || !original) return;
    if (expanded) {
      restore();
      return;
    }
    writeSize(current, '0px');
    current.style.overflow = 'hidden';
    current.style.visibility = 'hidden';
    if (definition.fade !== false) current.style.opacity = '0';
  };

  const measureExpandedSize = (current: HTMLElement): number => {
    if (!original) return 0;
    const size = readSize(current);
    const visibility = current.style.visibility;
    writeSize(current, original.size);
    current.style.visibility = original.visibility;
    const bounds = current.getBoundingClientRect();
    const measured =
      axis === 'vertical'
        ? Math.max(bounds.height, current.scrollHeight)
        : Math.max(bounds.width, current.scrollWidth);
    writeSize(current, size);
    current.style.visibility = visibility;
    return measured;
  };

  const play = async (
    expanded: boolean,
    signal?: AbortSignal
  ): Promise<void> => {
    if (signal?.aborted) return;
    const current = resolveElement();
    if (!current || !original) return;

    const bounds = current.getBoundingClientRect();
    const currentSize = axis === 'vertical' ? bounds.height : bounds.width;
    const computedOpacity =
      current.ownerDocument.defaultView?.getComputedStyle(current).opacity;
    const currentOpacity = animation
      ? computedOpacity || (expanded ? '0' : visibleOpacity)
      : current.style.opacity ||
        computedOpacity ||
        (expanded ? '0' : visibleOpacity);
    const token = ++operation;

    animation?.cancel();
    animation = null;
    const targetSize = expanded ? measureExpandedSize(current) : 0;
    current.style.overflow = 'hidden';
    current.style.visibility = original.visibility;

    if (typeof current.animate !== 'function') {
      applyBoundary(expanded);
      return;
    }

    const options = resolvedOptions(
      current,
      {
        duration: 250,
        easing: 'ease',
        ...definition.options,
        ...(expanded ? definition.enter : definition.leave),
        fill: 'both',
      },
      definition.respectReducedMotion
    );
    animation = current.animate(
      [
        {
          [axis === 'vertical' ? 'height' : 'width']: `${currentSize}px`,
          ...(definition.fade === false ? {} : { opacity: currentOpacity }),
        },
        {
          [axis === 'vertical' ? 'height' : 'width']: `${targetSize}px`,
          ...(definition.fade === false
            ? {}
            : { opacity: expanded ? visibleOpacity : '0' }),
        },
      ],
      options
    );
    const currentAnimation = animation;
    await waitForAnimation(currentAnimation, signal);
    if (token !== operation || signal?.aborted) return;
    currentAnimation.cancel();
    if (animation === currentAnimation) animation = null;
    applyBoundary(expanded);
  };

  return {
    enter: (signal) => play(true, signal),
    leave: (signal) => play(false, signal),
    setExpanded(expanded) {
      operation += 1;
      animation?.cancel();
      animation = null;
      applyBoundary(expanded);
    },
    cancel() {
      operation += 1;
      animation?.cancel();
      animation = null;
      restore();
      element = null;
      original = null;
    },
  };
}
