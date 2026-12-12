import { listen } from '../utilities/events.ts';

type DismissReason = 'escape-key' | 'backdrop-press';

interface OverlayOptions {
  panel: () => HTMLElement | null;
  surface: () => HTMLElement | null;
  backdrop?: () => HTMLElement | null;
  lockScroll: boolean;
  modal: boolean;
  dismiss: (reason: DismissReason, event: Event) => boolean;
}

interface Layer {
  panel: HTMLElement;
  elements: HTMLElement[];
  zIndex: number;
  restoreOrder: () => void;
  options: OverlayOptions;
  opener: HTMLElement | null;
  leaving: boolean;
  inert: boolean;
}

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]';
function focusable(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.closest('[hidden], [inert]') &&
      !element.matches(':disabled') &&
      element.getClientRects().length > 0
  );
}

function focusPanel(panel: HTMLElement): void {
  const target = focusable(panel)[0];
  if (target) target.focus();
  else panel.focus();
}

function createDocumentLayers(document: Document) {
  const layers: Layer[] = [];
  const isolated = new Set<Element>();
  let observer: MutationObserver | undefined;
  let unlock: (() => void) | undefined;
  const top = () => layers.at(-1);
  const readStyle = (element: Element) =>
    document.defaultView?.getComputedStyle(element);
  const syncIsolation = (): void => {
    const modalIndex = layers
      .map((layer) => layer.options.modal)
      .lastIndexOf(true);
    const active =
      modalIndex < 0
        ? []
        : layers.slice(modalIndex).flatMap((layer) => layer.elements);
    const blocked = new Set(
      active.length
        ? Array.from(document.body.children).filter(
            (element) => !active.some((surface) => element.contains(surface))
          )
        : []
    );
    for (const element of isolated) {
      if (blocked.has(element)) continue;
      element.removeAttribute('inert');
      isolated.delete(element);
    }
    for (const element of blocked) {
      if (element.hasAttribute('inert')) continue;
      element.setAttribute('inert', '');
      isolated.add(element);
    }
    if (active.length && !observer && document.defaultView?.MutationObserver) {
      observer = new document.defaultView.MutationObserver(syncIsolation);
      observer.observe(document.body, { childList: true });
    } else if (!active.length && observer) {
      observer.disconnect();
      observer = undefined;
    }
  };
  const stop = listen(document, 'keydown', (event) => {
    const layer = top();
    if (!layer || event.defaultPrevented || !('key' in event)) return;
    const keyboard = event as KeyboardEvent;
    if (layer.leaving) {
      if (keyboard.key === 'Escape' || keyboard.key === 'Tab')
        keyboard.preventDefault();
      return;
    }
    if (keyboard.key === 'Escape' && !keyboard.repeat) {
      if (layer.options.dismiss('escape-key', keyboard))
        keyboard.preventDefault();
    } else if (keyboard.key === 'Tab' && layer.options.modal) {
      const items = focusable(layer.panel);
      const index = items.findIndex((item) => item === document.activeElement);
      const edge = keyboard.shiftKey ? 0 : items.length - 1;
      if (index < 0 || index === edge) {
        keyboard.preventDefault();
        (
          items[keyboard.shiftKey ? items.length - 1 : 0] ?? layer.panel
        ).focus();
      }
    }
  });
  return {
    top,
    syncIsolation,
    add(layer: Layer) {
      const tokens = readStyle(document.documentElement);
      const themeFloor = Math.max(
        0,
        ...['--z-popup', '--z-offcanvas', '--z-overlay'].map(
          (name) => Number(tokens?.getPropertyValue(name)) || 0
        )
      );
      const firstIndex = Math.max(
        themeFloor || 9200,
        (top()?.zIndex ?? -1) + 1,
        ...layer.elements.map(
          (element) => Number(readStyle(element)?.zIndex) || 0
        )
      );
      layer.zIndex = firstIndex + layer.elements.length - 1;
      const restore = layer.elements.map((element, index) => {
        const previous = element.style.getPropertyValue('z-index');
        const priority = element.style.getPropertyPriority('z-index');
        element.style.setProperty('z-index', String(firstIndex + index));
        return () => element.style.setProperty('z-index', previous, priority);
      });
      layer.restoreOrder = () => restore.forEach((reset) => reset());
      layers.push(layer);
      if (!unlock && layer.options.lockScroll) {
        const style = document.documentElement.style;
        const previous = style.getPropertyValue('overflow');
        const priority = style.getPropertyPriority('overflow');
        style.setProperty('overflow', 'hidden');
        unlock = () => style.setProperty('overflow', previous, priority);
      }
    },
    remove(layer: Layer) {
      const wasTop = top() === layer;
      const index = layers.indexOf(layer);
      if (index < 0) return;
      layers.splice(index, 1);
      layer.restoreOrder();
      for (const remaining of layers.slice(index)) {
        if (layer.panel.contains(remaining.opener))
          remaining.opener = layer.opener;
      }
      if (unlock && !layers.some(({ options }) => options.lockScroll)) {
        unlock();
        unlock = undefined;
      }
      if (!layers.length) {
        stop();
        documentLayers.delete(document);
      }
      syncIsolation();
      if (!wasTop || !layer.options.modal) return;
      const next = top();
      if (next?.leaving) return;
      if (
        layer.opener?.isConnected &&
        (!next || next.panel.contains(layer.opener))
      ) {
        layer.opener.focus();
      } else if (next?.options.modal) {
        focusPanel(next.panel);
      }
    },
  };
}

const documentLayers = new WeakMap<
  Document,
  ReturnType<typeof createDocumentLayers>
>();

export function createOverlayLayer(options: OverlayOptions) {
  let layer: Layer | undefined;
  let stack: ReturnType<typeof createDocumentLayers> | undefined;
  return {
    open() {
      if (!layer) {
        const panel = options.panel();
        const surface = options.surface();
        if (!panel || !surface) return;
        const backdrop = options.backdrop?.();
        const document = panel.ownerDocument;
        stack = documentLayers.get(document) ?? createDocumentLayers(document);
        documentLayers.set(document, stack);
        const active = document.activeElement;
        layer = {
          panel,
          elements: backdrop ? [backdrop, surface] : [surface],
          zIndex: 0,
          restoreOrder: () => {},
          opener: active && 'focus' in active ? (active as HTMLElement) : null,
          options,
          leaving: false,
          inert: panel.hasAttribute('inert'),
        };
        stack.add(layer);
      }
      layer.leaving = false;
      layer.panel.toggleAttribute('inert', layer.inert);
      stack?.syncIsolation();
      if (options.modal && stack?.top() === layer) focusPanel(layer.panel);
    },
    leave() {
      if (!layer) return;
      layer.leaving = true;
      layer.panel.setAttribute('inert', '');
    },
    backdrop(event: Event) {
      if (layer && !layer.leaving && stack?.top() === layer) {
        options.dismiss('backdrop-press', event);
      }
    },
    close() {
      if (!layer) return;
      const closing = layer;
      const layers = stack;
      layer = undefined;
      stack = undefined;
      closing.panel.toggleAttribute('inert', closing.inert);
      layers?.remove(closing);
    },
  };
}
