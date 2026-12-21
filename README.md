# JUI Library

Vanilla-JUI is web UI infrastructure that decouples reactive UI, design tokens, and CSS engineering. It avoids framework lock-in and helps you quickly build high-quality interactive web pages.

[中文](README_zh.md)

## Features

- **Framework-agnostic**: Does not depend on any frontend framework and can be mounted directly in any web page.
- **Fine-grained reactivity**: A signal-based fine-grained reactive system drives component state updates through data. Define state, derive computations, and render views.
- **Composable components**: Components can be freely composed, with data passed through state references to build complex interactions.
  Here's the translation:
- **Unified API**: The component API is simple and consistent, requiring no memorization — updating state data immediately updates the view and interaction.
- **100% custom styling**: Supports discarding the built-in styles and using the className mechanism with CSS tools such as Tailwind to fully customize styles.
- **Multi-dimensional themes**: A multi-dimensional theme CSS architecture based on design tokens and root-node state makes personalized theme modes easy to implement.
- **Common utilities**: Includes common utilities such as ID, Events, Timer, Form Validator, Image Compression and DOM syntax sugar.

## Installation And Usage

### NPM

```bash
npm install vanilla-jui
```

```js
import { createModal } from 'vanilla-jui';
```

### CDN

Load the Vanilla Signal UMD bundle before Vanilla JUI. The bundle exposes the `jui` global.

```html
<link
  rel="stylesheet"
  href="https://unpkg.com/vanilla-jui@latest/dist/style.css"
/>
<script src="https://unpkg.com/vanilla-signal@latest/dist/index.umd.js"></script>
<script src="https://unpkg.com/vanilla-jui@latest/dist/index.umd.js"></script>
<script>
  const { createModal } = jui;
</script>
```

The ESM bundle uses bare package imports. Use it through a bundler or configure an import map.

## Documentation And Preview

[Documentation And Preview](https://app.jealer.com/en/vanilla-jui/)

## Head script

Place both scripts in `<head>` before the stylesheet to apply the device and theme classes before the page renders.

### Device detection

```text
<script>(() => { const hint = navigator.userAgentData?.mobile; const mobile = typeof hint === 'boolean' ? hint : /\b(BlackBerry|webOS|iPhone|IEMobile|Android|Windows Phone|iPad|iPod)\b/i.test( navigator.userAgent || '' ) || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse) and (max-width: 820px)') .matches); const { classList } = document.documentElement; classList.toggle('mobile', mobile); classList.toggle('desktop', !mobile); })();</script>
```

### Theme initialization

```text
<script>(() => { let config; try { const value = document.cookie.match(/(?:^|;\s*)ui-theme=([^;]*)/)?.[1]; if (value) config = JSON.parse(decodeURIComponent(value)); } catch {} if (config?.v === 1 && 'val' in config) { const expired = typeof config.e === 'number' && config.e <= Date.now(); config = expired ? null : config.val; } const setting = (key, fallback) => { const value = config?.[key]; return typeof value === 'string' && /^\S+$/.test(value) ? value : fallback; }; let mode = setting('mode', 'light'); if (mode === 'auto') { const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? config.render === 'dark'; mode = dark ? 'dark' : 'light'; } document.documentElement.classList.add( mode, `j-theme-${setting('theme', 'indigo')}`, `j-radius-${setting('radius', 'sm')}`, `j-shadow-${setting('shadow', 'sm')}`, `j-font-${setting('font', 'sm')}` ); })();</script>
```
