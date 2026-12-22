import { jsx } from 'vanilla-signal';

import { icon } from './icons.ts';

export type flexPosition = 'center' | 'flex-start' | 'flex-end';
/**
 * 创建通用加载状态节点
 * 定位 absolute 撑满父元素 居中 背景模糊滤镜
 * @returns {HTMLElement}
 */
export function createLoading(
  xDirection: flexPosition = 'center',
  yDirection: flexPosition = 'center'
): HTMLDivElement {
  const i = icon('loader', {
    style: 'width:var(--loading-size, calc(var(--el-height) - 8px));',
  });
  requestAnimationFrame(() => {
    if (typeof i.animate !== 'function') return;
    i.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      {
        duration: 1000,
        iterations: Infinity,
        easing: 'linear',
      }
    );
  });
  return jsx('div', {
    className: 'loading-layout',
    'aria-live': 'polite',
    'aria-busy': 'true',
    style: {
      display: 'flex',
      justifyContent: xDirection,
      alignItems: yDirection,
      position: 'absolute',
      width: '100%',
      height: '100%',
      color: 'var(--loading-fg,inherit)',
      backgroundColor: 'var(--loading-bg,inherit)',
      borderRadius: 'var(--radius,inherit)',
      overflow: 'hidden',
      zIndex: 100001,
    },
    children: i,
  });
}
