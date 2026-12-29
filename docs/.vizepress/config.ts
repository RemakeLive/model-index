import { defineConfig } from '@remakelive/vizepress'
export default defineConfig({
  title: 'Model Index',
  description: 'Read the static API and audit deployment evidence.',
  lang: 'en',
  base: (process.env.SITE_BASE ?? '/') + 'docs/',
  themeConfig: {
    sidebar: [
      { text: 'Static API', link: '/' },
      { text: 'Reading evidence', link: '/evidence' },
      { text: 'Sources and reuse', link: '/sources' },
      { text: 'Benchmark guide', link: '/benchmarks' },
      { text: 'Contribute evidence', link: '/contribute' },
      { text: 'CPU measurements', link: '/cpu' },
      { text: 'IFEval pilot', link: '/ifeval' },
    ],
    search: { provider: 'local' },
  },
})
