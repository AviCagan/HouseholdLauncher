/**
 * A failed Finance write, for the console: the error's code and message
 * only. The database's details for a refused row can quote the row itself
 * ("Failing row contains (…)", with balances and last 4s), and on Android the
 * console ends up in the system log.
 */
export function logFailure(table: string, err: unknown): void {
  const e = (err ?? {}) as { code?: unknown; message?: unknown }
  console.error(`[${table}]`, typeof e.code === 'string' ? e.code : '', typeof e.message === 'string' ? e.message : 'write failed')
}
