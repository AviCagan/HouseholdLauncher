import { get, set } from 'idb-keyval'
import { TABLES } from '@/data/adapter'
import { buildSampleDb, SAMPLE_ME } from './sampleData'

/**
 * The preview build's first run: made-up rows into the local adapter's store,
 * this device signed in as the sample profile, and the Things walkthrough
 * marked seen so it doesn't cover the screens being previewed.
 *
 * Only ever imported behind VITE_SAMPLE_DATA (see main.tsx), which is only
 * ever set together with VITE_LOCAL_ONLY: a preview never talks to the
 * household's project and has nothing of theirs to show.
 */
const KEY = 'things:local:v1'

export async function seedSampleData(): Promise<void> {
  const existing = await get(KEY)
  if (!existing) {
    const sample = buildSampleDb(new Date())
    const db = Object.fromEntries(TABLES.map((t) => [t, sample[t] ?? []]))
    await set(KEY, db)
  }
  try {
    if (!localStorage.getItem('things:profile')) localStorage.setItem('things:profile', SAMPLE_ME)
    localStorage.setItem(`things.tour.v1.${SAMPLE_ME}`, 'yes')
  } catch {
    /* private mode: the tap-your-name screen and the tour show instead */
  }
}
