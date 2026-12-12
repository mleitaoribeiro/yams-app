import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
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
      theme_color: '#0f3d2e',
      background_color: '#0f3d2e',
      display: 'standalone',
      start_url: '/',
    })

    const sw = readFileSync(join(outDir, 'sw.js'), 'utf8')
    expect(sw).toContain('index.html')
    expect(sw).not.toContain('/api/')
    const others = readdirSync(outDir).filter((f) => f.startsWith('workbox-'))
    for (const f of others) expect(readFileSync(join(outDir, f), 'utf8')).not.toContain('/api/')
  }, 60_000)
})
