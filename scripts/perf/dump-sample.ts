/*
  Writes the made-up sample database as JSON, in the shape the local adapter
  keeps in IndexedDB, for the speed harness to load into a fresh browser
  profile before each run. Run with vite-node so the @/ alias resolves.

    npx vite-node scripts/perf/dump-sample.ts /tmp/sample.json
*/
import { writeFileSync } from 'node:fs'
import { TABLES } from '../../src/data/adapter'
import { buildSampleDb } from '../../src/preview/sampleData'

const out = process.argv[2] ?? 'sample-db.json'
const sample = buildSampleDb(new Date())
const db = Object.fromEntries(TABLES.map((t) => [t, (sample as Record<string, unknown[]>)[t] ?? []]))
writeFileSync(out, JSON.stringify(db))
console.log(`sample db → ${out} (${Object.values(db).reduce((n, rows) => n + (rows as unknown[]).length, 0)} rows)`)
