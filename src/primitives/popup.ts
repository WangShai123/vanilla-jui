import { type ElementProps, jsx } from 'vanilla-signal';

import { asRenderable, type RenderableContent } from '../utilities/dom.ts';
import { type ConfigSchema, resolveConfig } from '../utilities/config.ts';
import { backdropBackground } from '../core/backdrop.ts';
import { popupLayoutStyle } from '../core/popup-layout.ts';

export interface PopupProps extends Record<string, unknown> {
  className?: string;
  position?: string;
  component?: string;
  labelledby?: string;
  fullscreen?: boolean;
  backdrop?: boolean;
  content?: RenderableContent;
}

interface ResolvedPopupProps extends Record<string, unknown> {
  className?: string;
  position: string;
  component: string;
  labelledby: string;
  fullscreen: boolean;
  backdrop: boolean;
  content: RenderableContent;
}

const POPUP_PROPS_SCHEMA = {
  className: { default: 'j-popup-layout', type: 'string' },
  position: { default: 'center', type: 'string' },
  component: { default: '', type: 'string' },
  labelledby: { default: '', type: 'string' },
  fullscreen: { default: false, type: 'boolean' },
  backdrop: { default: true, type: 'boolean' },
  content: {
    default: '',
    type: 'renderable',
  },
} satisfies ConfigSchema<PopupProps>;

function normalizeProps(input: PopupProps): ResolvedPopupProps {
  const props = resolveConfig(input, POPUP_PROPS_SCHEMA, 'Popup');

  return {
    className: props.className as string,
    position: props.position as string,
    component: props.component as string,
    labelledby: props.labelledby as string,
    fullscreen: props.fullscreen as boolean,
    backdrop: props.backdrop as boolean,
    content: props.content as RenderableContent,
  };
}

export function createPopup(props: PopupProps = {}): HTMLElement {
  const {
    className,
    position,
    component,
    labelledby,
    content,
    fullscreen,
    backdrop,
  } = normalizeProps(props);
  const attrs: ElementProps<HTMLDivElement> = {
    className: `${className} is-${position}`,
    role: 'dialog',
    style: {
      ...popupLayoutStyle(position, fullscreen),
      ...(backdrop
        ? {
            background: backdropBackground,
            backdropFilter: 'blur(4px)',
            zIndex: 'var(--z-popup, 9000)',
          }
        : {
            background: 'transparent',
            backdropFilter: 'none',
            pointerEvents: 'none',
          }),
    },
    children: asRenderable(content),
  };

  if (component) {
    attrs[`data-${component}`] = 'root';
    attrs[`aria-${component}`] = 'true';
  }
  if (labelledby) attrs['aria-labelledby'] = labelledby;

  return jsx('div', attrs) as HTMLElement;
}
