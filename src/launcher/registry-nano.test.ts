import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { APPS } from './registry'
import { TABLES } from '@/data/adapter'

/*
  Every app comes with Nano access planned as part of it. The registry says
  which tables are each app's; nano_tables() is what the database actually
  covers with Nano's rules, change log and refusals. They must agree, or a
  new app ships with tables Nano either can't reach or reaches without a log.

  029_nano.sql first defined nano_tables() and nano_reach(); a new app's
  migration redefines them with its tables added (032_finance.sql does). The
  database ends up with the last definition run, so that is the one read
  here: the newest numbered migration that defines each function.
*/
const dir = resolve(__dirname, '../../supabase')
const migrations = readdirSync(dir)
  .filter((f) => /^\d{3}_.+\.sql$/.test(f))
  .sort()
  .map((f) => ({ file: f, sql: readFileSync(resolve(dir, f), 'utf8') }))

/** The text of the newest migration that defines `fn`, starting at its definition. */
function latestDefinition(fn: string): { file: string; body: string } {
  const marker = `create or replace function ${fn}(`
  const hit = [...migrations].reverse().find((m) => m.sql.includes(marker))
  if (!hit) throw new Error(`no migration defines ${fn}()`)
  return { file: hit.file, body: hit.sql.slice(hit.sql.indexOf(marker)) }
}

function sqlNanoTables(): Map<string, string> {
  const { body } = latestDefinition('nano_tables')
  const values = body.slice(0, body.indexOf('$$;', body.indexOf('values')))
  const rows = [...values.matchAll(/\('([a-z_]+)',\s*'([a-z]+)',/g)]
  return new Map(rows.map((m) => [m[1], m[2]]))
}

const reach = latestDefinition('nano_reach')
const reachBody = reach.body.slice(0, reach.body.indexOf('end $$;'))
const nanoSql = migrations.find((m) => m.file.startsWith('029_'))!.sql

describe('Nano access for every app', () => {
  const covered = sqlNanoTables()

  it('reads the table list out of the newest migration that defines it', () => {
    expect(covered.size).toBeGreaterThan(20)
    expect(covered.get('todos')).toBe('things')
    expect(latestDefinition('nano_tables').file).toBe(migrations.filter((m) => m.sql.includes('create or replace function nano_tables(')).at(-1)!.file)
  })

  it('keeps every table the earlier definitions had', () => {
    // A redefinition adds an app's tables; it never drops another app's.
    for (const m of migrations.filter((x) => x.sql.includes('create or replace function nano_tables('))) {
      const body = m.sql.slice(m.sql.indexOf('create or replace function nano_tables('))
      const values = body.slice(0, body.indexOf('$$;', body.indexOf('values')))
      for (const row of values.matchAll(/\('([a-z_]+)',\s*'([a-z]+)',/g)) {
        expect(covered.get(row[1]), `${m.file}: ${row[1]}`).toBe(row[2])
      }
    }
  })

  it('has a Nano section on every app', () => {
    for (const app of APPS) {
      expect(app.nano, app.id).toBeDefined()
      expect(app.nano.tables.length, app.id).toBeGreaterThan(0)
    }
  })

  it("covers every app table in the database's Nano rules, under the right app", () => {
    for (const app of APPS) {
      if (app.nano.private) continue // the Calendar has rules of its own
      for (const table of app.nano.tables) {
        expect(covered.get(table), `${app.id}: ${table}`).toBe(app.id)
      }
    }
  })

  it('has no table in the database rules that no app claims', () => {
    const claimed = new Set(APPS.flatMap((a) => a.nano.tables))
    for (const table of covered.keys()) expect(claimed.has(table), table).toBe(true)
  })

  it('names only tables the app actually syncs', () => {
    const synced = new Set<string>(TABLES)
    for (const app of APPS) for (const table of app.nano.tables) expect(synced.has(table), table).toBe(true)
  })

  it('keeps friends out of the apps that say never', () => {
    const never = APPS.filter((a) => a.nano.friends === 'never' && !a.nano.private).map((a) => a.id)
    const blocked = reachBody.match(/if app in \(([^)]+)\) then return false; end if;/)
    expect(blocked, 'the friends block in nano_reach').not.toBeNull()
    for (const id of never) expect(blocked![1]).toContain(`'${id}'`)
  })

  it('keeps friends to reading in the apps that say own-read', () => {
    for (const app of APPS.filter((a) => a.nano.friends === 'own-read')) {
      expect(reachBody).toContain(`if writing and app = '${app.id}' then return false; end if;`)
    }
  })

  it('never saves a request from the private app', () => {
    for (const app of APPS.filter((a) => a.nano.private)) {
      expect(nanoSql).toContain(`check (app_id <> '${app.id}')`)
    }
  })
})

/*
  Finance gives Nano less than the other apps: she reads, adds and corrects,
  and never deletes. Its policies are written out in 032_finance.sql rather
  than made by 029's loop, so they are checked here by name.
*/
describe("Finance's rules for Nano", () => {
  const fin = migrations.find((m) => m.file === '032_finance.sql')!.sql
  const tables = APPS.find((a) => a.id === 'finance')!.nano.tables

  it('gives her a read policy on every Finance table, and a delete policy on none', () => {
    expect(fin).toMatch(/foreach t in array array\['fin_settings', 'fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen'\] loop\s+execute format\('drop policy if exists nano_read/)
    expect(fin).not.toMatch(/create policy nano_delete/)
    expect(fin).toContain("raise exception 'finance: Nano never deletes money rows'")
    for (const t of tables) expect(fin).toContain(`'${t}'`)
  })

  it('logs her Finance changes like every other app table', () => {
    expect(fin).toMatch(/create trigger nano_audit after insert or update or delete on %I/)
    expect(fin).toMatch(/create trigger zz_nano_dry_run/)
  })

  it('never lets the old shared sign-in in', () => {
    expect(fin).toMatch(/current_profile_id\(\) is not null and has_app\('finance'\)/)
  })

  it('refuses full numbers and email text where a check can see them', () => {
    expect(fin).toContain("check (last4 ~ '^[0-9]{4}$')")
    expect(fin).toContain("check (source_ref ~ '^[0-9a-f]{64}$')")
    expect(fin).toContain("constraint fin_transactions_once unique (account_id, source_ref)")
    expect(fin).toMatch(/regexp_replace\(coalesce\(t, ''\), '\[\^\[:alnum:\]\]', '', 'g'\) !~ '\[0-9\]\{9,\}'/)
  })
})
