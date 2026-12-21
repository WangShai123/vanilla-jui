import { jsx } from 'vanilla-signal';

import { createTransition } from './motion.ts';
import { BACKDROP_Z_INDEX } from './overlay.ts';

export const backdropBackground = 'rgba(0,0,0,.6)';

interface BackdropOptions {
  className?: string;
  blur?: string;
  visible: () => boolean;
  onPress: (event: Event) => void;
  enter: KeyframeAnimationOptions;
  leave: KeyframeAnimationOptions;
}

export function createBackdrop(options: BackdropOptions) {
  let element: HTMLElement | null = null;
  const frames =
    (from: number, to: number) =>
    (target: Element, interrupted: boolean): Keyframe[] => {
      const opacity = interrupted
        ? target.ownerDocument.defaultView?.getComputedStyle(target).opacity
        : undefined;
      return [{ opacity: opacity || from }, { opacity: to }];
    };
  const motion = createTransition(() => element, {
    enter: { keyframes: frames(0, 1), options: options.enter },
    leave: { keyframes: frames(1, 0), options: options.leave },
  });

  return {
    get element() {
      return element;
    },
    motion,
    build() {
      if (element) return;
      element = jsx('div', {
        className: options.className,
        'data-backdrop': '',
        'aria-hidden': 'true',
        'data-mount': () => String(options.visible()),
        style: {
          position: 'fixed',
          inset: '0',
          zIndex: BACKDROP_Z_INDEX,
          pointerEvents: 'auto',
          background: backdropBackground,
          backdropFilter: options.blur ? `blur(${options.blur})` : 'none',
        },
        onClick: options.onPress,
      });
    },
  };
}
