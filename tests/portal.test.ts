// @vitest-environment jsdom

import { expect, it } from 'vite-plus/test';

import { createPortal } from '../src/core/portal.ts';

it('mounts the same elements in order and detaches them together', () => {
  const container = document.createDocumentFragment();
  const surface = document.createElement('section');
  surface.style.setProperty('z-index', '5', 'important');
  const before = document.createElement('div');
  const portal = createPortal(() => surface, {
    target: () => container,
    before: () => before,
  });

  portal.mount();
  portal.mount();
  expect([...container.children]).toEqual([before, surface]);
  expect(surface.style.zIndex).toBe('100001');

  portal.unmount();
  expect(container.childElementCount).toBe(0);
  expect(surface.style.zIndex).toBe('5');
  expect(surface.style.getPropertyPriority('z-index')).toBe('important');
  portal.mount();
  expect(container.lastElementChild).toBe(surface);
  portal.unmount();
});

it('lets a component retain ownership of its surface', () => {
  const surface = document.createElement('section');
  const before = document.createElement('div');
  const portal = createPortal(() => surface, { before: () => before });

  try {
    portal.mount((target) => target.append(surface));
    expect(surface.parentNode).toBe(document.body);
    expect(surface.previousElementSibling).toBe(before);
    portal.unmount();
    expect(before.isConnected).toBe(false);
    expect(surface.isConnected).toBe(true);
  } finally {
    portal.unmount();
    surface.remove();
  }
});
