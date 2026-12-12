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

Load the three UMD dependencies before Vanilla JUI. The bundle exposes the `jui` global.

```html
<link
  rel="stylesheet"
  href="https://unpkg.com/vanilla-jui@latest/dist/style.css"
/>
<script src="https://unpkg.com/vanilla-signal@latest/dist/index.umd.js"></script>
<script src="https://unpkg.com/vanilla-signal-i18n@latest/dist/index.umd.js"></script>
<script src="https://unpkg.com/vanilla-create-storage@latest/dist/index.umd.js"></script>
<script src="https://unpkg.com/vanilla-jui@latest/dist/index.umd.js"></script>
<script>
  const { createModal } = jui;
</script>
```

The ESM bundle uses bare package imports. Use it through a bundler or configure an import map.

## Documentation And Preview

[Documentation And Preview](https://app.jealer.com/en/vanilla-jui/)
