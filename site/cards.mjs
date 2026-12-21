import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

export async function renderCards(out, hero, css, guides) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME })
  const paths = {}
  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: 'reduce' })
    const diagram = hero.slice(hero.indexOf('<figure'), hero.indexOf('</figure>') + 9)
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
      ${css}
      *{box-sizing:border-box}
      body{--mono:monospace;margin:0;color:#171719;font-family:Helvetica,Arial,sans-serif;display:grid;
        grid-template-columns:1fr 1fr;gap:22px;align-items:center;height:630px;padding:55px}
      h1{font-size:65px;line-height:1.03;letter-spacing:-.054em;text-wrap:balance;margin:28px 0}
      .brand{font-size:32px;font-weight:700;letter-spacing:-.065em;color:#dc3d0b}
      .diagram strong{font-size:16px}.diagram small{font-size:14px}
      .band .caption{font-size:16px}
      footer{font:19px monospace;color:#555}
    </style><div><div class="brand">Fate.js</div><h1></h1><footer>@kismet-tech/fatejs</footer></div>${diagram}`)
    for (const { slug, title } of [{ slug: 'index', title: 'One set of rules. Every endpoint.' }, ...guides]) {
      await page.locator('h1').evaluate((heading, text) => { heading.textContent = text }, title)
      const png = await page.screenshot()
      const hash = createHash('sha256').update(png).digest('hex').slice(0, 10)
      paths[slug] = 'social/' + slug + '-' + hash + '.png'
      writeFileSync(join(out, paths[slug]), png)
    }
  } finally { await browser.close() }
  return paths
}
