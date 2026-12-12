export function popupLayoutStyle(position: string, fullscreen: boolean) {
  const sides = position.split('-');
  return {
    position: 'fixed',
    inset: '0',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: sides.includes('top')
      ? 'flex-start'
      : sides.includes('bottom')
        ? 'flex-end'
        : 'center',
    justifyContent: sides.includes('left')
      ? 'flex-start'
      : sides.includes('right')
        ? 'flex-end'
        : 'center',
    padding: fullscreen ? '0' : '16px',
  };
}
