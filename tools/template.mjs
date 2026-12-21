import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'

// Export only reviewable sources. No repository metadata, local dependencies or environment files.
const target = process.argv[2] || 'dist/template'
const files = [
  'AGENTS.md', 'README.md', 'package.json', 'package-lock.json', '.gitignore',
  'app/layout.jsx', 'app/page.jsx', 'app/style.css', 'app/api/stay/route.js', 'test/route.test.mjs'
]
await mkdir(target)
for (const name of files) {
  await mkdir(dirname(join(target, name)), { recursive: true })
  await copyFile('starter/' + name, join(target, name))
}
await mkdir(join(target, 'examples/rental'), { recursive: true })
// The public pin lacks the harness. Include the same compiled module until the next release.
await copyFile('dist/simulation.js', join(target, 'examples/simulation.mjs'))
for (const name of ['vacation-rental.mjs', 'rental/pms.mjs', 'rental/program.mjs', 'rental/stress.mjs', 'rental/grid.mjs']) {
  const source = await readFile('examples/' + name, 'utf8')
  const local = name.startsWith('rental/') ? '../simulation.mjs' : './simulation.mjs'
  await writeFile(join(target, 'examples', name), source.replaceAll('@kismet-tech/fatejs/simulation', local))
}
for (const name of ['rental.test.mjs', 'stress.test.mjs']) {
  await copyFile('test/' + name, join(target, 'test', name))
}
execFileSync('tar', ['-czf', join(target, '../vacation-rental.tgz'), '-C', target, '.'],
  { env: { ...process.env, COPYFILE_DISABLE: '1' } })
console.log('Template root and sibling archive ready at ' + target)
