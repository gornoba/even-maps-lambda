import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = new URL('../', import.meta.url)
const { outputFiles: [bundle] } = await build({
  absWorkingDir: fileURLToPath(root),
  entryPoints: ['src/handler.js'],
  platform: 'node',
  target: 'node24',
  format: 'cjs',
  bundle: true,
  charset: 'utf8',
  write: false,
})

const template = await readFile(new URL('template.yaml', root), 'utf8')
const marker = '          __INLINE_LAMBDA_CODE__'
if (!template.includes(marker)) throw new Error('Lambda 인라인 코드 위치를 찾지 못했습니다.')

const code = bundle.text.trimEnd().split('\n').map(line => line ? '          ' + line : '').join('\n')
const output = template.replace(marker, () => code)
await mkdir(new URL('dist/', root), { recursive: true })
await writeFile(new URL('dist/even-maps-lambda.yaml', root), output)
