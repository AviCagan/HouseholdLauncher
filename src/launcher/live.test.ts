import { describe, expect, it } from 'vitest'
import { storedSessionKey } from './live'

describe('storedSessionKey', () => {
  it('is supabase-js’s default storage key for the project', () => {
    expect(storedSessionKey('https://abcdefgh.supabase.co')).toBe('sb-abcdefgh-auth-token')
  })
})
