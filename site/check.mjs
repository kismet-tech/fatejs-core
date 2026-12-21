import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { commands, guides, pitch } from './guides.mjs'

const root = resolve(process.argv[2] || 'dist/site')
const read = name => readFileSync(resolve(root, name), 'utf8')
const domain = 'https://fatejs.org'
// A clean overlay omits both homepage files. A merged preview must preserve them byte for byte.
const pins = JSON.parse(readFileSync(new URL('./baseline.json', import.meta.url), 'utf8'))
for (const name of ['index.html', 'index.md']) {
  if (existsSync(resolve(root, name))) {
    assert.equal(createHash('sha256').update(read(name)).digest('hex'), pins[name], 'Changed ' + name)
  }
}
assert.ok(read('docs.html').includes('href="simulate.html"'))
assert.ok(read('llms.txt').includes(domain + '/simulate.md'))
assert.ok(read('sitemap.xml').includes(domain + '/simulate.html'))
for (const name of ['simulate.md','llms.txt']) {
  assert.ok(read(name).includes(commands) && read(name).includes(pitch))
  for (const g of guides) {
    assert.ok(read(name).includes(domain + '/' + g.slug + '.md'))
    assert.ok(read(g.slug + '.md').includes(g.command))
    assert.ok(read('sitemap.xml').includes(domain + '/' + g.slug + '.html'))
  }
}
assert.ok(read('llms.txt').includes('/kismet-adapter.md'))
assert.equal((read('sitemap.xml').match(/<loc>/g) ?? []).length, 18)
const adapterTitle = 'Read Kismet quotes in Fate.js'
assert.ok(read('kismet-adapter.md').includes('Build a Fate.js source adapter'))
for (const file of ['docs.html','llms.txt','simulate.html','simulate.md']) assert.ok(read(file).includes(adapterTitle))
const cards = new Set()
for (const [engine, executablePath] of [[chromium, process.env.CHROME], [webkit, process.env.WEBKIT]]) {
  const browser = await engine.launch({ executablePath })
  try {
    for (const width of [320,390,922,1360]) {
      const errors = []
      for (const javaScriptEnabled of [true, false]) {
        const page = await browser.newPage({ javaScriptEnabled, viewport: { width, height: width === 320 ? 640 : 844 },
          reducedMotion: width === 390 ? 'no-preference' : 'reduce' })
        page.setDefaultTimeout(4000)
        page.on('pageerror', e => errors.push(e.message))
        await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard',
          { value: { writeText: async text => { window.copied = text } } }))
        await page.route('**/*', route => {
          const url = new URL(route.request().url())
          const file = resolve(root, '.' + url.pathname)
          if (url.origin !== domain || !file.startsWith(root + '/') || !existsSync(file)) return route.abort()
          return route.fulfill({ path: file })
        })
        for (const slug of ['simulate', ...guides.map(g => g.slug), 'kismet-adapter']) {
          await page.goto(domain + '/' + slug + '.html')
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), slug + ' overflow ' + width)
          const url = domain + '/' + slug
          assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), url + '.html')
          assert.equal(await page.locator('link[rel=alternate]').getAttribute('href'), url + '.md')
          assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), url + '.html')
          const image = new URL(await page.locator('meta[property="og:image"]').getAttribute('content'))
          assert.ok(image.pathname.startsWith('/social/' + slug + '-'))
          const bytes = readFileSync(resolve(root, '.' + image.pathname))
          assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1200,630])
          cards.add(image.pathname)
          if (slug === 'kismet-adapter') {
            assert.equal(await page.textContent('h1'), adapterTitle)
            assert.ok((await page.innerText('main')).includes('Build a Fate.js source adapter'))
            if (javaScriptEnabled) {
              for (const scenario of ['terms','rate','sold','withdrawn','retry']) {
                await page.click('[data-case="' + scenario + '"]')
                await page.click('#check')
                await page.getByRole('button', { name: 'Run again' }).waitFor()
                assert.match(await page.innerText('#status'), scenario === 'retry' ? /same commitment ID/ : /^Stopped/)
              }
            }
            continue
          }
          if (slug !== 'simulate') {
            const guide = guides.find(g => g.slug === slug)
            assert.equal(await page.textContent('h1'), guide.title)
            assert.ok((await page.textContent('main')).includes(guide.command))
            continue
          }
          assert.equal(await page.textContent('#install'), commands)
          assert.equal(await page.getByRole('link', { name: 'Connect Kismet to Fate.js' }).getAttribute('href'), 'kismet-adapter.html')
          assert.equal(await page.locator('.band .inside strong').count(), 2)
          if (!javaScriptEnabled) continue
          await page.click('[data-copy=install]')
          assert.equal(await page.evaluate(() => window.copied), commands)
          await page.click('a[href="#simulation"]')
          await page.locator('.trace details[open]').waitFor()
          for (const [seed, expected] of [[1,'1,188'],[2,'refused'],[6,'1,098'],[7,'Cedar']]) {
            await page.click('[data-seed="' + seed + '"]')
            assert.ok((await page.innerText('.trace h3')).includes(expected))
          }
          await page.click('.trace button')
          await page.waitForFunction(() => document.querySelector('.trace output').textContent.includes('500 invalid'))
          for (const button of await page.locator('.chooser button').all()) {
            await button.click()
            await page.click('#run')
            assert.doesNotMatch(await page.innerText('#outcome'), /failed/i)
            assert.equal(await page.textContent('#install'), commands)
          }
        }
        await page.close()
      }
      assert.deepEqual(errors, [])
      console.log(engine.name(), width, 'scripted and script-free checks passed')
    }
  } finally { await browser.close() }
}
assert.equal(cards.size, 6)
