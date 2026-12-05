import { defineConfig } from 'vite-plus';
import type { OxfmtConfig } from 'vite-plus/fmt';
import fmtConfig from './.oxfmtrc.json' with { type: 'json' };

const externalPackages = [
  'vanilla-signal',
  'vanilla-signal-i18n',
  'vanilla-create-storage',
];

export default defineConfig({
  server: {
    host: '0.0.0.0',
    port: 5173,
  },

  optimizeDeps: {
    force: true,
  },

  pack: [
    {
      entry: 'src/index.ts',
      outDir: 'dist',
      format: ['esm', 'umd'],
      globalName: 'jui',
      target: 'es2022',
      platform: 'browser',
      minify: true,
      clean: true,
      deps: {
        neverBundle: externalPackages,
      },
      outputOptions: {
        comments: { annotation: false },
        globals: {
          'vanilla-signal': 'vanillaSignal',
          'vanilla-signal-i18n': 'vanillaSignalI18n',
          'vanilla-create-storage': 'vanillaStorage',
        },
      },
      css: {
        minify: true,
        lightningcss: {
          sourceMap: false,
          targets: {
            chrome: 94,
            firefox: 93,
            safari: (15 << 16) | (4 << 8),
            edge: 94,
          },
        },
      },
      outExtensions({ format }) {
        return {
          js: format === 'es' ? '.js' : '.js',
        };
      },
      dts: { generator: 'tsrs' },
      exports: true,
      sourcemap: false,
    },
  ],

  test: {
    include: ['tests/**/*.test.ts'],
    exclude: [''],
  },

  lint: {
    ignorePatterns: ['dist/**', 'node_modules/**'],
    options: {
      typeAware: true,
      typeCheck: true,
    },
    rules: {
      'no-console': ['error', { allow: ['error', 'warn'] }],
    },
  },

  fmt: fmtConfig as OxfmtConfig,
});
