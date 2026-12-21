# JUI 库

Vanilla-JUI 是一个将响应式 UI、设计令牌 和 CSS 工程解耦的 Web UI 基础设施。无需框架锁定，帮助快速构建高质量的交互网页。

[English](README.md)

## 特点

- **框架无关**：不依赖于任何前端框架，直接在任意网页中挂载。
- **细粒度响应式**：基于信号的细粒度响应式系统，通过数据驱动组件状态更新。定义状态、派生计算、渲染视图。
- **可组合组件**：组件之间可以自由组合，通过状态引用传递数据，构建复杂交互。
- **统一 API**：组件 API 简约一致，无需记忆，操作 state 数据即更新视图交互。
- **100% 自定义样式**：支持丢弃内置样式，利用 className 机制，消费 tailwind 等 CSS 工具，实现完全自定义样式。
- **多维主题**：基于设计令牌和根节点状态的多维主题 CSS 架构，轻松实现千人千面的主题模式。
- **常用工具**：附带 ID、事件管理、定时器管理、表单验证器、图片压缩 等常用工具和 DOM 语法糖。

## 安装与使用

### NPM

```bash
npm install vanilla-jui
```

```js
import { createModal } from 'vanilla-jui';
```

### CDN

先加载 Vanilla Signal 的 UMD 产物，再加载 Vanilla JUI。组件通过全局变量 `jui` 暴露。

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

ESM 产物通过包名导入依赖，可交给打包工具解析，也可在浏览器中配置 import map。

## 文档与预览

[文档与预览](https://app.jealer.com/zh/vanilla-jui/)

## Head 脚本

将这两段脚本放在 `<head>` 中、样式表之前，让设备和主题类名在首屏渲染前生效。

### 设备检测

```text
<script>(() => { const hint = navigator.userAgentData?.mobile; const mobile = typeof hint === 'boolean' ? hint : /\b(BlackBerry|webOS|iPhone|IEMobile|Android|Windows Phone|iPad|iPod)\b/i.test( navigator.userAgent || '' ) || (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse) and (max-width: 820px)') .matches); const { classList } = document.documentElement; classList.toggle('mobile', mobile); classList.toggle('desktop', !mobile); })();</script>
```

### 主题初始化

```text
<script>(() => { let config; try { const value = document.cookie.match(/(?:^|;\s*)ui-theme=([^;]*)/)?.[1]; if (value) config = JSON.parse(decodeURIComponent(value)); } catch {} if (config?.v === 1 && 'val' in config) { const expired = typeof config.e === 'number' && config.e <= Date.now(); config = expired ? null : config.val; } const setting = (key, fallback) => { const value = config?.[key]; return typeof value === 'string' && /^\S+$/.test(value) ? value : fallback; }; let mode = setting('mode', 'light'); if (mode === 'auto') { const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? config.render === 'dark'; mode = dark ? 'dark' : 'light'; } document.documentElement.classList.add( mode, `j-theme-${setting('theme', 'indigo')}`, `j-radius-${setting('radius', 'sm')}`, `j-shadow-${setting('shadow', 'sm')}`, `j-font-${setting('font', 'sm')}` ); })();</script>
```
