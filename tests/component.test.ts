// @vitest-environment jsdom

import { jsx, onCleanup } from 'vanilla-signal';
import { describe, expect, it, vi } from 'vite-plus/test';

import { defineComponent } from '../src/core/Component.ts';

describe('defineComponent', () => {
  it('rolls back a failed build and preserves instance resources for retry', () => {
    const failedCleanup = vi.fn();
    const viewCleanup = vi.fn();
    const instanceCleanup = vi.fn();
    let builds = 0;
    const component = defineComponent({
      name: 'Recoverable',
      resolveProps: () => ({}),
      state: () => ({}),
      setup(context) {
        context.own(instanceCleanup);
        return {
          view() {
            onCleanup(viewCleanup);
            return document.createElement('div');
          },
          onBuild() {
            if (++builds === 1) {
              context.own(failedCleanup);
              throw new Error('build failed');
            }
          },
        };
      },
    })(undefined);
    expect(() => component.build()).toThrow('build failed');
    expect(component.element).toBeNull();
    expect(component.runtime.built).toBe(false);
    expect(viewCleanup).toHaveBeenCalledOnce();
    expect(failedCleanup).toHaveBeenCalledOnce();
    expect(instanceCleanup).not.toHaveBeenCalled();
    component.mount(document.body);
    expect(builds).toBe(2);
    expect(component.element?.isConnected).toBe(true);
    component.destroy();
    expect(instanceCleanup).toHaveBeenCalledOnce();
  });

  it('owns one stable view through build, mount, state updates and destroy', () => {
    const onDestroy = vi.fn();
    const createProbe = defineComponent({
      name: 'Probe',
      resolveProps: (id: string) => ({ id }),
      state: () => ({ count: 0 }),
      setup: ({ props, state }) => ({
        view: () =>
          jsx('div', {
            id: props.id,
            children: () => String(state.count),
          }) as HTMLElement,
        onDestroy,
      }),
    });
    const component = createProbe('probe');
    const other = createProbe('other');

    expect(component.element).toBeNull();
    component.build();
    const root = component.element;
    expect(root?.textContent).toBe('0');

    component.mount(document.body);
    component.setState('count', 1);
    expect(component.element).toBe(root);
    expect(root?.parentNode).toBe(document.body);
    expect(root?.textContent).toBe('1');
    expect(other.state.count).toBe(0);

    component.unmount();
    expect(root?.isConnected).toBe(false);
    component.destroy();
    expect(component.runtime.destroyed).toBe(true);
    expect(component.element).toBeNull();
    expect(onDestroy).toHaveBeenCalledTimes(1);
    other.destroy();
  });

  it('does not remove a bound element the component does not own', () => {
    const root = document.createElement('section');
    document.body.appendChild(root);
    const component = defineComponent({
      name: 'BoundProbe',
      ownsElement: false,
      resolveProps: () => ({}),
      state: () => ({ active: false }),
      setup: () => ({ view: () => root }),
    })(undefined).build();

    component.destroy();
    expect(document.body.contains(root)).toBe(true);
    root.remove();
  });

  it('disposes mount resources on each unmount and setup resources on destroy', () => {
    const cleanupSetup = vi.fn();
    const cleanupMount = vi.fn();
    const createProbe = defineComponent({
      name: 'ScopedProbe',
      resolveProps: () => ({}),
      state: () => ({}),
      setup() {
        onCleanup(cleanupSetup);
        return {
          view: () => document.createElement('div'),
          onMount: () => cleanupMount,
        };
      },
    });
    const component = createProbe(undefined);
    component.mount(document.body).mount(document.body);
    const root = component.element;
    component.unmount();
    expect(cleanupMount).toHaveBeenCalledTimes(1);
    expect(cleanupSetup).not.toHaveBeenCalled();
    component.mount(document.body);
    expect(component.element).toBe(root);
    component.destroy();
    expect(cleanupMount).toHaveBeenCalledTimes(2);
    expect(cleanupSetup).toHaveBeenCalledTimes(1);
  });
});
