import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'misfinanzas',
    compatibilityDate: '2026-12-23',
    assets: {
      notFoundHandling: 'single-page-application',
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
});
