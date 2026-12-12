// @vitest-environment jsdom

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vite-plus/test';
import { insert } from 'vanilla-signal';

import { createTooltip } from '../src/primitives/tooltip.ts';
import { q } from '../src/utilities/dom.ts';

let tooltip: ReturnType<typeof createTooltip> | null = null;

function target(id = 'target'): HTMLButtonElement {
  const button = document.createElement('button');
  button.id = id;
  button.textContent = 'Target';
  insert(document.body, button);
  return button;
}

function find<TElement extends Element = Element>(
  selector: string,
  context: Element | null | undefined
): TElement | null {
  return context ? q<TElement>(selector, context) : null;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  tooltip?.destroy();
  tooltip = null;
  document.body.innerHTML = '';
});

describe('Tooltip', () => {
  it('uses Drop to show on focus, describe the trigger and dismiss with Escape', () => {
    const button = target();
    const other = target('other');
    button.setAttribute('aria-describedby', 'existing');
    tooltip = createTooltip(button, { message: 'Keyboard hint', delay: 0 });

    button.focus();
    const role =
      tooltip.element?.querySelector<HTMLElement>('[role="tooltip"]');
    expect(tooltip.drop?.isVisible).toBe(true);
    expect(role?.isConnected).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe(
      `existing ${role?.id}`
    );
    expect(document.activeElement).toBe(button);

    button.dispatchEvent(new MouseEvent('mouseenter'));
    button.dispatchEvent(new MouseEvent('mouseleave'));
    expect(tooltip.drop?.isVisible).toBe(true);
    button.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    );
    expect(tooltip.drop?.isVisible).toBe(false);
    expect(button.getAttribute('aria-describedby')).toBe('existing');

    other.focus();
    button.focus();
    expect(tooltip.drop?.isVisible).toBe(true);
    other.focus();
    expect(tooltip.drop?.isVisible).toBe(false);
    button.focus();
    tooltip.destroy();
    expect(button.getAttribute('aria-describedby')).toBe('existing');
  });

  it('builds tooltip content through Drop with stable data markers', () => {
    const button = target();
    tooltip = createTooltip(button, {
      id: 'tip',
      name: 'help',
      message: 'Helpful message',
    });

    expect(tooltip.element?.getAttribute('data-drop')).toBe('help');
    expect(find('[data-tooltip="help"]', tooltip.element)).toBeTruthy();
    expect(find('[data-tooltip-message]', tooltip.element)?.textContent).toBe(
      'Helpful message'
    );
  });

  it('allows className overrides for tooltip container and message', () => {
    const button = target();
    tooltip = createTooltip(button, {
      message: 'Custom message',
      className: {
        container: 'qa-tooltip',
        message: 'qa-tooltip-message',
      },
    });

    expect(tooltip.element?.classList.contains('j-drop')).toBe(true);
    expect(
      find('[data-tooltip]', tooltip.element)?.classList.contains('qa-tooltip')
    ).toBe(true);
    expect(
      find('[data-tooltip-message]', tooltip.element)?.classList.contains(
        'qa-tooltip-message'
      )
    ).toBe(true);

    tooltip.show(false);
    expect(tooltip.element?.getAttribute('aria-expanded')).toBe('true');
    expect(tooltip.element?.hasAttribute('aria-hidden')).toBe(false);
  });

  it('sets theme class only when theme is configured', () => {
    const defaultButton = target('default-theme');
    tooltip = createTooltip(defaultButton, {
      message: 'Default theme',
    });

    expect(
      find('[data-tooltip]', tooltip.element)?.classList.contains('is-info')
    ).toBe(false);

    tooltip.destroy();

    const themedButton = target('info-theme');
    tooltip = createTooltip(themedButton, {
      message: 'info theme',
      theme: 'info',
    });

    expect(
      find('[data-tooltip]', tooltip.element)?.classList.contains('is-info')
    ).toBe(true);
  });

  it('allows ui theme className overrides', () => {
    const button = target('theme-class');
    tooltip = createTooltip(button, {
      message: 'Theme class',
      theme: 'error',
      className: {
        ui: {
          error: 'qa-error-theme',
        },
      },
    });

    const container = find('[data-tooltip]', tooltip.element);

    expect(container?.classList.contains('j-tooltip')).toBe(true);
    expect(container?.classList.contains('qa-error-theme')).toBe(true);
    expect(container?.classList.contains('ui-error')).toBe(false);
  });

  it('proxies show, hide and toggle to Drop', () => {
    const button = target();
    tooltip = createTooltip(button, {
      message: 'Proxy message',
      mode: 'click',
      delay: 0,
    });

    tooltip.show(false);
    expect(tooltip.drop?.isVisible).toBe(true);
    tooltip.hide(false);
    expect(tooltip.drop?.isVisible).toBe(false);
    tooltip.toggle();
    expect(tooltip.drop?.isVisible).toBe(true);
  });

  it('validates message and clears drop on destroy', () => {
    const button = target();
    expect(() => createTooltip(button, { message: '   ' })).toThrow(
      /Tooltip\.props\.message/
    );
    expect(() =>
      createTooltip(button, { message: 'Invalid', theme: true as never })
    ).toThrow(/Tooltip\.props\.theme/);
    expect(() =>
      createTooltip(button, {
        message: 'Invalid',
        theme: 'secondary' as never,
      })
    ).toThrow(/Tooltip\.props\.theme/);

    const onShown = vi.fn();
    tooltip = createTooltip(button, {
      message: 'Destroy message',
      onShown,
    });
    tooltip.show(false);
    const root = tooltip.element;
    expect(onShown).toHaveBeenCalled();

    tooltip.destroy();
    expect(tooltip.drop).toBeNull();
    expect(root ? document.body.contains(root) : false).toBe(false);
  });
});
