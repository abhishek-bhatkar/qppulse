import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

const base = new URL('../public/data/', import.meta.url)
const files = ['ecqm-compact.json', 'pi-ia-compact.json']
const manifest = JSON.parse(readFileSync(new URL('./cms-snapshots.json', import.meta.url)))
for (const file of files) {
  const bytes = readFileSync(new URL(file, base))
  const { _meta: meta } = JSON.parse(bytes)
  const digest = createHash('sha256').update(bytes).digest('hex')
  if (meta.measureYear !== 2026 || meta.commitSha !== manifest.revision || manifest.sha256[file] !== digest) {
    throw new Error(`Unreviewed CMS snapshot: ${file}. Check upstream data and update the reviewed manifest.`)
  }
}
console.log('Verified 2026 CMS snapshot revision and file digests', manifest.revision)
