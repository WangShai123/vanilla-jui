// @vitest-environment jsdom

import { expect, expectTypeOf, it, vi } from 'vite-plus/test';

import { delegation } from '../src/utilities/events.ts';

it('delegates clicks from text nodes to the nearest action and can be unbound', ({
  onTestFinished,
}) => {
  const outer = document.createElement('div');
  const button = document.createElement('button');
  const label = document.createTextNode('Save');
  outer.setAttribute('data-action', 'outer');
  button.setAttribute('data-action', 'save');
  button.append(label);
  outer.append(button);
  document.body.append(outer);
  const save = vi.fn();
  const outerAction = vi.fn();
  const unbind = delegation({
    outer: outerAction,
    save(event, element) {
      expectTypeOf(event).toEqualTypeOf<HTMLElementEventMap['click']>();
      expectTypeOf(element).toEqualTypeOf<Element>();
      save(event, element);
    },
  });
  onTestFinished(() => {
    unbind();
    outer.remove();
  });

  const click = new MouseEvent('click', { bubbles: true });
  label.dispatchEvent(click);
  expect(save).toHaveBeenCalledExactlyOnceWith(click, button);
  expect(outerAction).not.toHaveBeenCalled();

  unbind();
  label.dispatchEvent(click);
  expect(save).toHaveBeenCalledTimes(1);
});

it('limits matching to the root and calls only own action handlers', () => {
  const outer = document.createElement('div');
  const root = document.createElement('div');
  const button = document.createElement('button');
  outer.setAttribute('data-action', 'save');
  root.append(button);
  outer.append(root);

  const save = vi.fn();
  const inherited = vi.fn();
  const actions = Object.setPrototypeOf({ save }, { inherited });
  const unbind = delegation(actions, undefined, root);

  button.click();
  expect(save).not.toHaveBeenCalled();

  root.setAttribute('data-action', 'save');
  button.setAttribute('data-action', 'inherited');
  button.click();
  expect(inherited).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();

  button.removeAttribute('data-action');
  button.click();
  expect(save).toHaveBeenCalledExactlyOnceWith(expect.any(Event), root);
  unbind();
});

it('supports custom action attributes and infers the listener event type', () => {
  const root = document.createDocumentFragment();
  const input = document.createElement('input');
  const attribute = 'data-key.action';
  input.setAttribute(attribute, 'save');
  root.append(input);
  const save = vi.fn();
  const custom = vi.fn();
  const unbindKey = delegation(
    {
      save(event, element) {
        expectTypeOf(event).toEqualTypeOf<KeyboardEvent>();
        save(event.key, element);
      },
    },
    attribute,
    root,
    'keydown'
  );
  const unbindCustom = delegation(
    {
      save(event) {
        expectTypeOf(event).toEqualTypeOf<Event>();
        custom(event);
      },
    },
    attribute,
    root,
    'menu:save'
  );

  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
  );
  expect(save).toHaveBeenCalledExactlyOnceWith('Enter', input);

  const event = new Event('menu:save', { bubbles: true });
  input.dispatchEvent(event);
  expect(custom).toHaveBeenCalledExactlyOnceWith(event);
  unbindKey();
  unbindCustom();
});
