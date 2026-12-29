import { cp, readFile, writeFile } from 'node:fs/promises'

await cp('docs/.vizepress/dist', 'dist/docs', { recursive: true })

// Ship the attribution with static builds even when the Git checkout is absent.
const upstream = [
  'LICENSE.freellmapi',
  'LICENSE.models.dev',
  'LICENSE.ifeval',
  'public/Figtree-OFL.txt',
  'LICENSE',
  'NOTICE',
  'LICENSE.openevals',
  'public/Inter-LICENSE.txt',
  'node_modules/vue/LICENSE',
  'node_modules/minisearch/LICENSE.txt',
  'node_modules/@vueuse/core/LICENSE',
  'node_modules/@vueuse/shared/LICENSE',
  'node_modules/@vue/devtools-api/LICENSE',
  'node_modules/vite/LICENSE.md',
  'node_modules/@lucide/vue/LICENSE',
  'node_modules/@remakelive/vizepress/LICENSE',
  'node_modules/@remakelive/vizepress/THIRD-PARTY-NOTICES.md',
]
const sections = await Promise.all(
  upstream.map(async (path) => [path, await readFile(path, 'utf8')].join('\n\n')),
)
const attribution = await readFile('THIRD_PARTY.md', 'utf8')
await writeFile('dist/NOTICES.txt', [attribution, ...sections].join('\n\n'))
