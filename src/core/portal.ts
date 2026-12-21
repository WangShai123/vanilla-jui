import { PORTAL_Z_INDEX } from './overlay.ts';

type PortalContainer = Element | DocumentFragment;

export interface PortalOptions {
  target?: (document: Document) => PortalContainer | null;
  before?: () => Element | null;
}

function applyZIndex(element: Element): () => void {
  const style = (element as Partial<ElementCSSInlineStyle>).style;
  if (!style) return () => {};
  const previous = style.getPropertyValue('z-index');
  const priority = style.getPropertyPriority('z-index');
  style.zIndex = String(PORTAL_Z_INDEX);
  return () => style.setProperty('z-index', previous, priority);
}

export function createPortal(
  surface: () => Element | null,
  options: PortalOptions = {}
) {
  let mounted: {
    surface: Element;
    owned: boolean;
    before: Element | null;
    restoreZIndex: () => void;
  } | null = null;

  return {
    // Components can supply their own mount hook to retain lifecycle ownership.
    mount(attach?: (container: PortalContainer) => void) {
      const element = surface();
      if (!element) return;
      const { ownerDocument } = element;
      const container = options.target
        ? options.target(ownerDocument)
        : ownerDocument.body;
      if (!container) return;

      if (attach) attach(container);
      else if (element.parentNode !== container) container.append(element);
      if (element.parentNode !== container) return;

      const before = options.before?.() ?? null;
      if (mounted?.before !== before) mounted?.before?.remove();
      if (mounted && mounted.surface !== element) {
        mounted.restoreZIndex();
        if (mounted.owned) mounted.surface.remove();
        mounted = null;
      }
      mounted = {
        surface: element,
        owned: !attach,
        before,
        restoreZIndex: mounted?.restoreZIndex ?? applyZIndex(element),
      };

      if (before && before.nextSibling !== element) {
        container.insertBefore(before, element);
      }
    },
    unmount() {
      if (!mounted) return;
      if (mounted.owned) mounted.surface.remove();
      mounted.before?.remove();
      mounted.restoreZIndex();
      mounted = null;
    },
  };
}
