import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'vite'

describe('offline build', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'yams-pwa-'))
  afterAll(() => rmSync(outDir, { recursive: true, force: true }))

  it('emits a service worker and a manifest, and never caches /api', async () => {
    await build({ logLevel: 'silent', build: { outDir, emptyOutDir: true } })

    expect(existsSync(join(outDir, 'sw.js'))).toBe(true)
    const manifest = JSON.parse(readFileSync(join(outDir, 'manifest.webmanifest'), 'utf8'))
    expect(manifest).toMatchObject({
      name: 'Yams',
      theme_color: '#10141f',
      background_color: '#10141f',
      display: 'standalone',
      lang: 'pt',
      start_url: '/',
    })

    const sw = readFileSync(join(outDir, 'sw.js'), 'utf8')
    // The denylist is emitted as regex text, so a plain "no /api/" check would pass without it.
    expect(sw).toMatch(/denylist:\s*\[\s*\/\^\\\/api\\\/\//)
    const urls = [...sw.matchAll(/\{\s*"?url"?:\s*"([^"]+)"/g)].map((m) => m[1])
    expect(urls).toContain('index.html')
    expect(urls.filter((u) => u.includes('api'))).toEqual([])
  }, 60_000)
})
