import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { renderCards } from './cards.mjs'
import { build } from 'esbuild'
import { commands, guides, pitch, limits, version } from './guides.mjs'
import { runStay } from '../examples/rental/program.mjs'

const origin = 'https://fatejs.org/'
const read = path => readFileSync(path, 'utf8')
const baseline = {}
for (const [name, digest] of Object.entries(JSON.parse(read('site/baseline.json')))) {
  const text = process.argv[2] ? read(join(process.argv[2], name))
    : await (await fetch(origin + (name === 'index.html' ? '' : name))).text()
  if (createHash('sha256').update(text).digest('hex') !== digest) throw Error('Review changed baseline ' + name)
  baseline[name] = text
}
const out = process.argv[3] || 'dist/site'
mkdirSync(out)
mkdirSync(join(out, 'social'))
const write = (name, contents) => writeFileSync(join(out, name), contents)
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const block = s => '<pre><code>' + esc(s) + '</code></pre>'
const fence = s => '\n\n```' + (s.startsWith('export ') ? 'js' : 'sh') + '\n' + s + '\n```'
const html = baseline['index.html']
const css = read('site/style.css')
const hero = read('site/hero.html').replace('{{commands}}', esc(commands))
const tasks = guides.filter(g => g.heading)
const nav = '<nav class="tasks wrap" aria-label="Build a commerce program">' + tasks.map(g =>
  `<a href="${g.slug}.html"><span class="kicker">${g.heading}</span>${g.title}&nbsp;↗</a>`).join('') + '</nav>'
const links = guides.map(g => `- [${g.title}](${origin}${g.slug}.md)`).join('\n')
const lesson = await runStay(7)
const story = lesson.trace.map(t => t.actor + ' — ' + t.why).join('\n')
const cell = (seed, key, label) => `<td><a href="vacation-rental.html#seed-${seed}" data-seed="${seed}" data-cell="${key}"${seed === 7 ? ' aria-current="true"' : ''}>${label}<small>Seed ${seed}</small></a></td>`
const proof = `<section class="proof wrap" id="simulation" aria-label="Rental simulation">
  <div><span class="kicker">Rental simulation · TEST</span>
  <h2>Saturday sold. Now what?</h2><p>Eight guests and a dog want Pine. Try each case.</p>
  <table class="matrix"><thead><tr><th>Guest</th><th>No change</th><th>Saturday taken</th></tr></thead>
  <tbody><tr><th scope="row">Stranger</th>${cell(1,'stranger/free','Pine · $1,188')}${cell(2,'stranger/taken','Unavailable')}</tr>
  <tr><th scope="row">Member</th>${cell(6,'member/free','Pine · $1,098')}${cell(7,'member/taken','Cedar · $1,098')}</tr></tbody></table>
  </div><div class="trace" aria-live="polite">
  <h3>Cedar · $1,098 · committed</h3>
  <p class="summary">The business agent found Cedar. The host covered $120. The guest approved the new home.</p>
  <details><summary>Read the trace</summary><ol>${lesson.trace.map(t => `<li><b>${esc(t.actor)}</b>${esc(t.why)}</li>`).join('')}</ol></details>
  <button hidden>Test 100 seeds</button> <a href="vacation-rental.md">Read Markdown</a>
  <output></output></div></section>`
const common = { format: 'esm', bundle: true, target: 'es2022', write: false,
  alias: { '@kismet-tech/fatejs/simulation': resolve('dist/simulation.js') } }
// The CLI keeps the published package external. Browser checks use its identical exchange code.
const download = await build({ ...common, entryPoints: ['examples/vacation-rental.mjs'],
  platform: 'node', external: ['@kismet-tech/fatejs'] })
const demo = await build({ ...common, entryPoints: ['site/demo.mjs'], platform: 'browser' })
write('rental.mjs', download.outputFiles[0].contents)
write('rental-demo.js', demo.outputFiles[0].contents)
copyFileSync('dist/vacation-rental.tgz', join(out, 'vacation-rental.tgz'))

const first = `# Fate.js · Test a commerce endpoint in TypeScript

${pitch}

${version}${fence(commands)}

Expect Pine to lose Saturday, Cedar to pass the host’s $120 coverage rule and the guest to approve the replacement. Run node rental.mjs --sweep 100 to check for double bookings and stale quotes.

${limits}

${links}
- [Next.js starter](${origin}vacation-rental.tgz)
- [Download the rental check](${origin}rental.mjs)
`
const more = key => baseline[key].slice(baseline[key].indexOf('- [Build a booking'))
  .split('\n').filter(line => !/^[-] \[(Add booking|Download the Next)/.test(line)).join('\n')
const index = first + more('index.md')
write('index.md', index)
write('llms.txt', first + more('llms.txt'))
write('sitemap.xml', baseline['sitemap.xml'].replace('</urlset>', tasks.map(g =>
  `<url><loc>${origin}${g.slug}.html</loc></url>`).join('') + '</urlset>'))
write('docs.html', baseline['docs.html']
  .replace(/The coding agent customizes[^<]+commitments\./, pitch)
  .replace('<h2 id="quickstart">', '<h2>Build a commerce program</h2>' +
    tasks.map(g => `<p><a href="${g.slug}.html">${g.title} →</a></p>`).join('') + '<h2 id="quickstart">'))

// Retain the published header, five executable checks, clipboard behavior and footer.
// Remove the old three-party visualization and its scenario-specific command overrides.
const cards = await renderCards(out, hero, css, guides)
const home = html
  .replaceAll('social/index-098f37c4c4.png', cards.index)
  .replaceAll('Build commerce once. Connect it everywhere. Three interlocked rings in charcoal and orange.', 'One set of rules. Every endpoint. A coding agent builds the program around two live agents.')
  .replace(/<section class="hero wrap"[\s\S]*?(?=<div class="learn">)/,
    () => hero + nav + proof)
  .replace("import { forms, draw, links } from '#forms'", '')
  .replace(/\.program #objects \{background:url[^}]+}/g, '')
  .replace(/const install = element\('install'\)[\s\S]*?(?=const money = cents)/, '')
  .replace('    syncExample(example)', '').replace('if (ctx) start()', '')
  .replace(/<script type="importmap">(.*?)<\/script>/, (_, json) => {
    const map = JSON.parse(json)
    delete map.imports['#forms']
    return '<script type="importmap">' + JSON.stringify(map) + '</script>'
  })
  .replace(/(<script type="application\/json" id="guide">)(.*?)(<\/script>)/, (_, a, json, b) =>
    a + JSON.stringify({ ...JSON.parse(json), markdown: index }).replaceAll('<', '\\u003c') + b)
  .replace('</head>', () => `<style>${css}</style></head>`)
  .replace('</body>', '<script type="module" src="rental-demo.js"></script></body>')
if (home.includes('syncExample(') || !home.includes('id="simulation"') || !home.includes('function exampleBox()')) {
  throw Error('Unexpected homepage structure')
}
write('index.html', home)
const header = home.slice(home.indexOf('<body'), home.indexOf('<main>'))
const footer = home.slice(home.indexOf('<footer'), home.indexOf('</footer>') + 9)
const styles = home.slice(home.indexOf('<style>'), home.indexOf('</head>'))
  .replace(/<link rel="alternate"[^>]+>/, '')
const menu = home.slice(home.indexOf("const menu = element('menu')"), home.indexOf('for (const button of document.querySelectorAll'))
for (const g of guides) {
  const rental = g.slug === 'vacation-rental'
  const url = origin + g.slug
  const title = g.title + ' · Fate.js'
  const card = origin + cards[g.slug]
  const commonHead = html.slice(0, html.indexOf('<title>'))
  const article = { '@context': 'https://schema.org', '@type': 'TechArticle', headline: g.title,
    url: url + '.html', description: g.intro, inLanguage: 'en' }
  const steps = g.extra.map(([h, p, cmd]) => '<h2>' + esc(h) + '</h2><p>' + esc(p) + '</p>' + (cmd ? block(cmd) : '')).join('')
  const seeds = (await Promise.all([1,2,6,7].map(async seed => {
    const { trace } = await runStay(seed)
    return `<details open id="seed-${seed}"><summary>Seed ${seed}</summary><p>${trace.map(t =>
      esc(t.actor + ' — ' + t.why)).join('<br>')}</p></details>`
  }))).join('')
  const md = `# ${g.title}

${g.heading ? '## ' + g.heading + '\n\n' : ''}${g.intro}

${version}${fence(g.command)}

${g.outcome}

${rental ? '## Explain seed 7\n\n' + story + '\n\n' : ''}${g.extra.map(([h,p,cmd]) =>
    '## ' + h + '\n\n' + p + (cmd ? fence(cmd) : '')).join('\n\n')}

${limits}

[Starter](${origin}vacation-rental.tgz) · [Kismet adapter guide](${origin}kismet-adapter.md) · [Agent index](${origin}llms.txt)
`
  write(g.slug + '.md', md)
  write(g.slug + '.html', `${commonHead}
  <title>${esc(title)}</title><link rel="canonical" href="${url}.html">
  <link rel="alternate" type="text/markdown" href="${url}.md">
  <link rel="describedby" type="text/plain" href="/llms.txt">
  <meta name="description" content="${esc(g.intro)}">
  <meta property="og:title" content="${esc(title)}"><meta property="og:type" content="article">
  <meta property="og:url" content="${url}.html"><meta property="og:description" content="${esc(g.intro)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta property="og:image" content="${card}"><meta property="og:image:alt" content="${esc(title)}">
  <meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
  <meta name="twitter:image" content="${card}"><meta name="twitter:image:alt" content="${esc(title)}">
  <script type="application/ld+json">${JSON.stringify(article)}</script>
  ${styles}</head>${header}
  <main class="task wrap"><a href="${g.slug}.md">Read Markdown</a>
  <h1>${esc(g.title)}</h1>${g.heading ? '<h2>' + g.heading + '</h2>' : ''}
  <p class="intro">${esc(g.intro)}</p>${rental ? proof + '<noscript>' + seeds + '</noscript>' : ''}
  <h2>Run locally</h2><p>${esc(version)}</p>${block(g.command)}<p>${esc(g.outcome)}</p>
  ${steps}<p>${esc(limits)}</p>
  <p><a href="vacation-rental.tgz">Next.js starter ↓</a> · <a href="kismet-adapter.html">Kismet adapter guide</a> · <a href="llms.txt">Agent index</a></p>
  ${nav}</main>${footer}
  <script type="module">const element = id => document.getElementById(id)
  ${menu}</script>${rental ? '<script type="module" src="rental-demo.js"></script>' : ''}</body></html>`)
}
