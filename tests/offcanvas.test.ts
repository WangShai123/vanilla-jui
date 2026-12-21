// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { jsx } from 'vanilla-signal';

import { createOffcanvas } from '../src/components/offcanvas.ts';
import { createModal } from '../src/components/modal.ts';

type OffcanvasInstance = ReturnType<typeof createOffcanvas>;

let offcanvas: OffcanvasInstance | null = null;

function mount(instance: OffcanvasInstance): OffcanvasInstance {
  instance.build();
  if (!instance.element) throw new Error('Offcanvas did not build a root.');
  return instance;
}

function overlay(instance: OffcanvasInstance): HTMLElement | null {
  const sibling = instance.element?.previousElementSibling;
  return sibling instanceof HTMLElement && sibling.hasAttribute('data-backdrop')
    ? sibling
    : null;
}

function content(instance: OffcanvasInstance): HTMLElement | null {
  return (
    instance.element?.querySelector<HTMLElement>('[data-offcanvas-content]') ||
    null
  );
}

async function tick(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

function mockTransition(element: HTMLElement): {
  animation: Animation;
  animate: ReturnType<typeof vi.fn>;
  setFinished: (finished: Promise<void>) => void;
} {
  let finished = Promise.resolve();
  const animation = {
    effect: { getComputedTiming: () => ({ endTime: 300 }) },
    get finished() {
      return finished;
    },
    currentTime: null,
    playbackRate: 1,
    pause: vi.fn(),
    play: vi.fn(),
    cancel: vi.fn(),
  } as unknown as Animation;
  const animate = vi.fn(() => animation);
  Object.defineProperty(element, 'animate', {
    configurable: true,
    value: animate,
  });
  return {
    animation,
    animate,
    setFinished(next) {
      finished = next;
    },
  };
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.body.className = '';
  document.documentElement.style.overflow = '';
  vi.useFakeTimers();
});

afterEach(() => {
  offcanvas?.destroy();
  offcanvas = null;
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  document.body.innerHTML = '';
  document.body.className = '';
  document.documentElement.style.overflow = '';
});

describe('Offcanvas', () => {
  it('mounts and unmounts from changes to visible state', async () => {
    offcanvas = createOffcanvas({ ariaLabel: 'Settings' }).build();
    const root = offcanvas.element;
    offcanvas.setState('visible', true);
    await tick();
    expect(root?.parentNode).toBe(document.body);
    expect(root?.getAttribute('aria-label')).toBe('Settings');
    offcanvas.setState('visible', false);
    await offcanvas.hide();
    expect(offcanvas.element).toBe(root);
    expect(root?.isConnected).toBe(false);
  });

  it('cancels a show still waiting for its before-show callback', async () => {
    let finish!: () => void;
    const pending = new Promise<void>((resolve) => {
      finish = resolve;
    });
    offcanvas = createOffcanvas({ onShow: () => pending }).build();
    const show = offcanvas.show();
    await offcanvas.hide();
    finish();
    await show;
    expect(offcanvas.state.visible).toBe(false);
    expect(offcanvas.element?.isConnected).toBe(false);
    expect(document.querySelector('[data-backdrop]')).toBeNull();
  });

  it('restores hidden state after a failed onShow and permits retry', async () => {
    const onShow = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('show failed'))
      .mockResolvedValue(undefined);
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      offcanvas = createOffcanvas({ onShow }).build();
      await expect(offcanvas.show()).rejects.toThrow('show failed');
      expect(offcanvas.state.visible).toBe(false);
      expect(offcanvas.element?.isConnected).toBe(false);
      await offcanvas.show();
      expect(offcanvas.state.visible).toBe(true);
      expect(offcanvas.element?.isConnected).toBe(true);
    } finally {
      report.mockRestore();
    }
  });

  it('handles a rejected replacement loader and accepts new content afterwards', async () => {
    const error = new Error('load failed');
    const report = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      offcanvas = createOffcanvas({ content: 'Original' }).build();
      await offcanvas.show();
      offcanvas.setState('content', async () => {
        throw error;
      });
      await tick();
      expect(report).toHaveBeenCalledWith('Offcanvas.content error:', error);
      expect(offcanvas.state.loading).toBe(false);
      offcanvas.setState('content', 'Recovered');
      expect(content(offcanvas)?.textContent).toBe('Recovered');
    } finally {
      report.mockRestore();
    }
  });

  it.each([
    ['left', 'top', 'bottom', 'width'],
    ['right', 'top', 'bottom', 'width'],
    ['top', 'left', 'right', 'height'],
    ['bottom', 'left', 'right', 'height'],
  ] as const)(
    'positions the %s panel and backdrop without stylesheets',
    async (direction, start, end, size) => {
      offcanvas = createOffcanvas({
        direction,
        filter: false,
        className: { root: 'custom-panel', overlay: 'custom-overlay' },
      }).build();
      await offcanvas.show();
      const panel = offcanvas.element;
      const mask = overlay(offcanvas);
      expect(panel?.style.position).toBe('fixed');
      expect(panel?.style.getPropertyValue(direction)).toBe('0px');
      expect(panel?.style.getPropertyValue(start)).toBe('0px');
      expect(panel?.style.getPropertyValue(end)).toBe('0px');
      expect(panel?.style.getPropertyValue(size)).toBe(
        `var(--offcanvas-${size}, ${size === 'width' ? 300 : 200}px)`
      );
      expect(mask?.parentElement).toBe(panel?.parentElement);
      expect(mask?.classList.contains('custom-overlay')).toBe(true);
      expect(mask?.style.inset).toBe('0px');
      expect(mask?.style.backdropFilter).toBe('none');
      expect(mask?.style.zIndex).toBe('100000');
      expect(panel?.style.zIndex).toBe('100001');
      await offcanvas.hide();
      expect(mask?.isConnected).toBe(false);
    }
  );

  it('shares scroll ownership, Escape and focus across Modal and Offcanvas', async () => {
    const opener = document.createElement('button');
    document.body.appendChild(opener);
    opener.focus();
    document.documentElement.style.overflow = 'auto';
    const modal = createModal({ content: 'Modal' }).build().show();
    offcanvas = createOffcanvas({ content: 'Offcanvas' }).build();
    try {
      await offcanvas.show();
      expect(document.activeElement).toBe(offcanvas.element);
      expect(document.documentElement.style.overflow).toBe('hidden');
      expect(Number(overlay(offcanvas)?.style.zIndex)).toBeGreaterThan(
        Number(modal.element?.style.zIndex)
      );
      expect(Number(offcanvas.element?.style.zIndex)).toBeGreaterThan(
        Number(overlay(offcanvas)?.style.zIndex)
      );

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(offcanvas.state.visible).toBe(false);
      expect(modal.state.visible).toBe(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(document.documentElement.style.overflow).toBe('hidden');
      expect(modal.element?.contains(document.activeElement)).toBe(true);

      await offcanvas.show();
      offcanvas.unmount();
      expect(offcanvas.state.visible).toBe(false);
      expect(overlay(offcanvas)).toBeNull();
      expect(offcanvas.element?.style.zIndex).toBe('');
      expect(document.documentElement.style.overflow).toBe('hidden');

      await offcanvas.show();
      modal.hide();
      await vi.advanceTimersByTimeAsync(0);
      expect(document.documentElement.style.overflow).toBe('hidden');
      expect(offcanvas.state.visible).toBe(true);

      await offcanvas.hide();
      expect(document.documentElement.style.overflow).toBe('auto');
      expect(document.activeElement).toBe(opener);
    } finally {
      modal.destroy();
    }
  });

  it('requires build before show and hide', async () => {
    offcanvas = createOffcanvas({
      id: 'unbuilt-offcanvas',
      content: 'Unbuilt',
    });

    await expect(offcanvas.show()).rejects.toThrow('call build() first');
    await expect(offcanvas.hide()).rejects.toThrow('call build() first');
  });

  it('builds detached DOM and inserts into body on show', async () => {
    offcanvas = createOffcanvas({
      id: 'default-offcanvas',
      direction: 'right',
      content: [
        jsx('button', {
          'data-action': 'close',
          children: 'Close',
        }),
        jsx('p', {
          children: 'Panel',
        }),
      ],
    });

    expect(offcanvas.element).toBeNull();

    offcanvas.build();
    expect(document.body.contains(offcanvas.element)).toBe(false);
    if (!offcanvas.element) throw new Error('Expected Offcanvas root.');

    expect(Object.hasOwn(offcanvas.state, 'resolvedContent')).toBe(false);
    expect(offcanvas.element.getAttribute('data-offcanvas')).toBe('root');
    expect(offcanvas.element.classList.contains('j-offcanvas')).toBe(true);
    expect(offcanvas.element.getAttribute('data-direction')).toBe('right');
    expect(
      offcanvas.element.querySelector(
        '[data-offcanvas-content="default-offcanvas"]'
      )
    ).toBeTruthy();
    expect(overlay(offcanvas)).toBeNull();

    await offcanvas.show();
    vi.advanceTimersByTime(11);

    expect(document.body.contains(offcanvas.element)).toBe(true);
    expect(document.body.contains(overlay(offcanvas))).toBe(true);
    expect(overlay(offcanvas)?.className).toBe('');
    expect(offcanvas.element.getAttribute('aria-expanded')).toBe('true');
    expect(document.documentElement.style.overflow).toBe('hidden');

    await offcanvas.hide();
    expect(document.body.contains(offcanvas.element)).toBe(false);
    expect(document.body.contains(overlay(offcanvas))).toBe(false);
  });

  it('unmounts and calls onHidden after active Motion settles', async () => {
    const onHidden = vi.fn();
    offcanvas = mount(
      createOffcanvas({
        id: 'hidden-lifecycle-offcanvas',
        overlay: false,
        content: 'Lifecycle panel',
        className: { root: 'qa-motion-offcanvas' },
        onHidden,
      })
    );

    if (!offcanvas.element) throw new Error('Expected Offcanvas root.');
    const motion = mockTransition(offcanvas.element);
    await offcanvas.show();
    expect(offcanvas.element.className).toBe('qa-motion-offcanvas');
    expect(motion.animate).toHaveBeenCalledOnce();
    let finishMotion!: () => void;
    const finished = new Promise<void>((resolve) => {
      finishMotion = resolve;
    });
    motion.setFinished(finished);

    const hiding = offcanvas.hide();
    await tick();

    expect(document.body.contains(offcanvas.element)).toBe(true);
    expect(onHidden).not.toHaveBeenCalled();

    finishMotion();
    await hiding;
    expect(document.body.contains(offcanvas.element)).toBe(false);
    expect(onHidden).toHaveBeenCalledWith(offcanvas);
    expect(motion.animate).toHaveBeenCalledTimes(2);
  });

  it('allows className overrides without changing data selectors', async () => {
    offcanvas = mount(
      createOffcanvas({
        id: 'custom-offcanvas',
        overlay: false,
        direction: 'left',
        animate: 'push',
        content: 'Custom panel',
        className: {
          root: 'qa-offcanvas',
          content: 'qa-offcanvas-content',
        },
      })
    );

    expect(offcanvas.element?.classList.contains('qa-offcanvas')).toBe(true);
    expect(offcanvas.element?.classList.contains('j-offcanvas')).toBe(false);
    expect(
      offcanvas.element?.querySelector(
        '[data-offcanvas-content="custom-offcanvas"]'
      )
    ).toBeTruthy();

    await offcanvas.show();
    vi.advanceTimersByTime(11);

    expect(offcanvas.element?.getAttribute('aria-expanded')).toBe('true');
    expect(offcanvas.element?.getAttribute('data-animate')).toBe('push');
    expect(document.body.className).toBe('');
  });

  it('keeps DOM mounted when reopened before hide removal finishes', async () => {
    offcanvas = mount(
      createOffcanvas({
        id: 'reopen-offcanvas',
        overlay: false,
        content: 'Quick reopen',
      })
    );

    if (!offcanvas.element) throw new Error('Expected Offcanvas root.');
    const motion = mockTransition(offcanvas.element);
    await offcanvas.show();
    let finishMotion!: () => void;
    const finished = new Promise<void>((resolve) => {
      finishMotion = resolve;
    });
    motion.setFinished(finished);

    const hiding = offcanvas.hide();
    await tick();

    expect(document.body.contains(offcanvas.element)).toBe(true);
    expect(offcanvas.element?.getAttribute('aria-expanded')).toBe('false');
    expect(offcanvas.element?.getAttribute('data-mount')).toBe('false');

    motion.setFinished(Promise.resolve());
    await offcanvas.show();
    finishMotion();
    await hiding;

    expect(document.body.contains(offcanvas.element)).toBe(true);
    expect(overlay(offcanvas)).toBeNull();
    expect(offcanvas.element?.getAttribute('aria-expanded')).toBe('true');
  });

  it('can skip body overflow control', async () => {
    document.documentElement.style.overflow = 'auto';
    offcanvas = mount(
      createOffcanvas({
        id: 'body-overflow-offcanvas',
        bodyOverflow: false,
        content: 'No body lock',
      })
    );

    await offcanvas.show();
    vi.advanceTimersByTime(11);
    expect(document.documentElement.style.overflow).toBe('auto');

    await offcanvas.hide();
    expect(document.documentElement.style.overflow).toBe('auto');

    offcanvas.destroy();
    expect(document.documentElement.style.overflow).toBe('auto');
  });

  it('keeps body overflow locked until every visible offcanvas is hidden', async () => {
    document.documentElement.style.overflow = 'auto';
    const first = mount(
      createOffcanvas({
        id: 'first-scroll-offcanvas',
        overlay: false,
        content: 'First',
      })
    );
    const second = mount(
      createOffcanvas({
        id: 'second-scroll-offcanvas',
        overlay: false,
        content: 'Second',
      })
    );
    offcanvas = second;

    await first.show();
    await second.show();
    expect(document.documentElement.style.overflow).toBe('hidden');

    await first.hide();
    expect(document.documentElement.style.overflow).toBe('hidden');

    await second.hide();
    expect(document.documentElement.style.overflow).toBe('auto');

    first.destroy();
  });

  it('closes by nested data-action, overlay and Escape', async () => {
    offcanvas = mount(
      createOffcanvas({
        id: 'close-offcanvas',
        content: jsx('button', {
          'data-action': 'close',
          children: jsx('span', {
            'data-testid': 'inner',
            children: 'Close',
          }),
        }),
      })
    );

    await offcanvas.show();
    vi.advanceTimersByTime(11);
    offcanvas.element
      ?.querySelector<HTMLElement>('[data-testid="inner"]')
      ?.click();
    expect(offcanvas.state.visible).toBe(false);

    await offcanvas.show();
    vi.advanceTimersByTime(11);
    expect(overlay(offcanvas)?.getAttribute('data-mount')).toBe('true');
    expect(overlay(offcanvas)?.getAttribute('aria-hidden')).toBe('true');
    overlay(offcanvas)?.click();
    expect(offcanvas.state.visible).toBe(false);

    await offcanvas.show();
    vi.advanceTimersByTime(11);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(offcanvas.state.visible).toBe(false);
  });

  it('loads async content, caches it and respects ttl', async () => {
    let calls = 0;
    const load = vi.fn(async () => {
      calls += 1;
      return `Async ${calls}`;
    });

    offcanvas = mount(
      createOffcanvas({
        id: 'async-offcanvas',
        overlay: false,
        cache: true,
        ttl: 1000,
        content: load,
      })
    );

    await offcanvas.show();
    await tick();
    expect(offcanvas.state.loading).toBe(false);
    expect(content(offcanvas)?.textContent).toBe('Async 1');
    expect(load).toHaveBeenCalledTimes(1);

    await offcanvas.hide();
    vi.advanceTimersByTime(100);
    await offcanvas.show();
    expect(content(offcanvas)?.textContent).toBe('Async 1');
    expect(load).toHaveBeenCalledTimes(1);

    await offcanvas.hide();
    vi.advanceTimersByTime(1001);
    await offcanvas.show();
    await tick();
    expect(content(offcanvas)?.textContent).toBe('Async 2');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('refreshes rendered content from state', async () => {
    offcanvas = mount(
      createOffcanvas({
        id: 'state-content-offcanvas',
        overlay: false,
        content: 'Initial',
      })
    );

    expect(content(offcanvas)?.textContent).toBe('Initial');

    offcanvas.setState({ content: 'Updated' });
    await tick();
    expect(content(offcanvas)?.textContent).toBe('Updated');

    offcanvas.state.content = 'Direct';
    await tick();
    expect(content(offcanvas)?.textContent).toBe('Direct');
  });

  it('ignores async content resolved after hide', async () => {
    let resolveContent!: (value: string) => void;
    const pending = new Promise<string>((resolve) => {
      resolveContent = resolve;
    });

    offcanvas = mount(
      createOffcanvas({
        id: 'stale-offcanvas',
        overlay: false,
        content: async () => pending,
      })
    );

    const showing = offcanvas.show();
    await tick();
    expect(offcanvas.state.loading).toBe(true);

    await offcanvas.hide();
    resolveContent('Late content');
    await showing;

    expect(offcanvas.state.loading).toBe(false);
    expect(content(offcanvas)?.textContent).not.toBe('Late content');
  });
});
