import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { bookableProduct, pricedBooking, simulate } from '@kismet-tech/fatejs'
import { decisions, sweep, schedule } from '@kismet-tech/fatejs/simulation'
import { readOperations, readCatalog, discoveryLinks, operationsRelation } from '@kismet-tech/fatejs/discovery'
import { defineCatalog } from '@kismet-tech/fatejs/catalog/core'
import { definePresentation } from '@kismet-tech/fatejs/catalog/presentation'

for (const f of [bookableProduct, pricedBooking, simulate, decisions, sweep, schedule, defineCatalog, definePresentation])
  assert.equal(typeof f, 'function')
const base = 'node_modules/@kismet-tech/fatejs'
for (const path of ['manifest/draft-1','catalog/1','operations/1']) {
  const { default: schema } = await import('@kismet-tech/fatejs/schemas/'+path+'.json', {with:{type:'json'}})
  assert.equal(schema.$id, 'https://fatejs.org/schemas/'+path+'.json')
}
const origin = 'https://inn.example'
const manifest = {version:'draft-1',capabilities:{catalog:'/catalog.jsonld'}}
const catalog = {'@context':'https://schema.org','@type':'Product',identifier:'cap'}
assert.equal(readCatalog(origin,manifest,catalog)[0].id, origin+'/#product/cap')
assert.throws(()=>readCatalog(origin,{...manifest,specification:operationsRelation},catalog))
const link = {rel:operationsRelation,type:'application/json',href:origin+'/.well-known/fate-operations.json'}
const body = {version:'operations/1',merchant:'inn',operations:{'cancellation.execute':{status:'unknown'}}}
assert.equal(readOperations(origin,link,body).operations['cancellation.execute'].status,'unknown')
assert.match(discoveryLinks(),/rel="service-doc"/)
body.operations['cancellation.execute'].status='supported'
assert.throws(()=>readOperations(origin,link,body))
const run = (file,...args) => execFileSync(process.execPath,[base+'/examples/'+file+'.mjs', ...args],{encoding:'utf8'})
for (const file of ['try','retry-commit','connect-catalog']) assert.equal(JSON.parse(run(file)).mode,'TEST')
const result=JSON.parse(run('delegation/preview')).first
assert.equal(result.allowed.outcome,'compared')
assert.equal(result.revokedDuringRead.outcome,'denied')
run('vacation-rental','7','--explain')
run('vacation-rental','7','--record','run.json')
run('vacation-rental','7','--replay','run.json')
for (const [,code] of readFileSync(base+'/README.md','utf8').matchAll(/```js\n([\s\S]*?)\n```/g))
  execFileSync(process.execPath,['--input-type=module','-e',code])
console.log('Clean consumer passed. Discovery, schemas, booking, approval, retry, revocation and replay.')
