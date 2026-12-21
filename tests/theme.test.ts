// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';

import { cookie } from '../src/index.ts';
import { createTheme } from '../src/primitives/theme.ts';
import { translate } from '../src/utilities/locale.ts';

let theme: ReturnType<typeof createTheme> | null = null;

function readThemeCookie(): Record<string, unknown> | null {
  const match = document.cookie.match(/(?:^|; )ui-theme=([^;]*)/);
  return match ? JSON.parse(decodeURIComponent(match[1])) : null;
}

beforeEach(() => {
  document.body.innerHTML = '';
  document.documentElement.className = '';
  document.documentElement.lang = '';
  document.cookie = 'ui-theme=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
});

afterEach(() => {
  theme?.destroy();
  theme = null;
  document.body.innerHTML = '';
  document.documentElement.className = '';
  document.documentElement.lang = '';
  document.cookie = 'ui-theme=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
});

describe('Theme', () => {
  it('creates default panel classes and stable data markers', () => {
    theme = createTheme({ theme: 'blue' });
    const panel = theme.createPanel();
    document.body.appendChild(panel);

    expect(panel.classList.contains('j-themes')).toBe(true);
    expect(panel.getAttribute('data-themes')).toBe('root');
    expect(panel.querySelectorAll('[data-theme-group]')).toHaveLength(5);
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="blue"]')
        ?.classList.contains('is-active')
    ).toBe(true);
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="blue"]')
        ?.getAttribute('aria-selected')
    ).toBe('true');
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="indigo"]')
        ?.hasAttribute('aria-selected')
    ).toBe(false);
  });

  it('uses data markers for interaction when className is customized', () => {
    theme = createTheme({
      theme: 'indigo',
      className: {
        panel: 'qa-theme-panel',
        item: 'qa-theme-item',
        items: 'qa-theme-items',
        button: 'qa-theme-button',
        active: 'qa-active',
      },
    });
    const panel = theme.createPanel();
    document.body.appendChild(panel);

    expect(panel.classList.contains('qa-theme-panel')).toBe(true);
    expect(panel.classList.contains('j-theme-palette')).toBe(false);
    expect(panel.querySelector('.palette-item')).toBeNull();

    const blue = panel.querySelector<HTMLButtonElement>(
      '[data-theme-button="theme"][data-theme-value="blue"]'
    );
    const indigo = panel.querySelector<HTMLButtonElement>(
      '[data-theme-button="theme"][data-theme-value="indigo"]'
    );
    blue?.click();

    expect(theme.props.theme).toBe('blue');
    expect(document.documentElement.classList.contains('j-theme-blue')).toBe(
      true
    );
    expect(blue?.classList.contains('qa-active')).toBe(true);
    expect(blue?.getAttribute('aria-selected')).toBe('true');
    expect(indigo?.classList.contains('qa-active')).toBe(false);
    expect(indigo?.hasAttribute('aria-selected')).toBe(false);
  });

  it('setConfig saves config and syncs active buttons without changing html class', () => {
    theme = createTheme({ theme: 'indigo' });
    const panel = theme.createPanel();
    document.body.appendChild(panel);

    theme.setConfig({ theme: 'tomato' });
    expect(theme.props.theme).toBe('tomato');
    expect(readThemeCookie()).toMatchObject({ theme: 'tomato' });
    expect(document.documentElement.classList.contains('j-theme-tomato')).toBe(
      false
    );
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="tomato"]')
        ?.classList.contains('is-active')
    ).toBe(true);
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="tomato"]')
        ?.getAttribute('aria-selected')
    ).toBe('true');
    expect(
      panel
        .querySelector('[data-theme-button="theme"][data-theme-value="indigo"]')
        ?.hasAttribute('aria-selected')
    ).toBe(false);
  });

  it('writes flat JSON to the default theme cookie', () => {
    theme = createTheme({ theme: 'indigo' });

    theme.setConfig({ mode: 'auto', theme: 'mint' });

    expect(readThemeCookie()).toEqual({
      mode: 'auto',
      theme: 'mint',
      radius: 'sm',
      shadow: 'sm',
      font: 'sm',
      render: 'light',
    });
  });

  it('restores an existing custom theme cookie before creating the panel', () => {
    const key = 'custom-theme';
    try {
      cookie.set(JSON.stringify({ v: 1, val: { theme: 'mint' } }), key);
      theme = createTheme({ key });
      expect(theme.props.theme).toBe('mint');
      theme.setConfig({ shadow: 'lg' });
      expect(JSON.parse(cookie.get(key) ?? '{}')).toMatchObject({
        theme: 'mint',
        shadow: 'lg',
      });
      expect(readThemeCookie()).toBeNull();
    } finally {
      cookie.remove(key);
    }
  });

  it('destroy unbinds document interaction', () => {
    theme = createTheme({ theme: 'indigo' });
    const panel = theme.createPanel();
    document.body.appendChild(panel);
    theme.destroy();

    panel
      .querySelector<HTMLButtonElement>(
        '[data-theme-button="theme"][data-theme-value="blue"]'
      )
      ?.click();

    expect(theme.props.theme).toBe('indigo');
  });
});

it('exports cookie operations with a default name and encoded values', () => {
  const before = document.cookie;
  expect(cookie.available()).toBe(true);
  expect(document.cookie).toBe(before);
  expect(cookie.set('主题; value=日本語')).toBe(true);
  expect(cookie.get()).toBe('主题; value=日本語');
  expect(cookie.remove()).toBe(true);
  expect(cookie.get()).toBeNull();
});

it.each([
  ['ZH_cn', '主色', '返回'],
  ['zh-Hant', '主色', '返回'],
  ['EN-gb', 'Primary', 'Back'],
  ['en_US', 'Primary', 'Back'],
  ['fr', 'Primary', 'Back'],
])('uses the document language for %s', (lang, primary, back) => {
  document.documentElement.lang = lang;
  expect(translate('Primary')).toBe(primary);
  expect(translate('b')).toBe(back);
  expect(translate('constructor')).toBe('constructor');
});
