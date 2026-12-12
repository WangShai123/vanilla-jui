type PortalContainer = Element | DocumentFragment;

export interface PortalOptions {
  target?: (document: Document) => PortalContainer | null;
  before?: () => Element | null;
}

export function createPortal(
  surface: () => Element | null,
  options: PortalOptions = {}
) {
  let mounted: { surface: Element | null; before: Element | null } | null =
    null;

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
      const ownedSurface = attach ? null : element;
      if (mounted?.before !== before) mounted?.before?.remove();
      if (mounted?.surface !== ownedSurface) mounted?.surface?.remove();
      mounted = { surface: ownedSurface, before };

      if (before && before.nextSibling !== element) {
        container.insertBefore(before, element);
      }
    },
    unmount() {
      mounted?.surface?.remove();
      mounted?.before?.remove();
      mounted = null;
    },
  };
}
