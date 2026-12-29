/** See look.mjs. */
export function readZip(buf: Buffer): Map<string, () => Buffer>
export const FLOOR: number
export function readNext(text: string): { number: number; files: string; publish: boolean } | string
export function numberProblem(number: number, live: string | undefined, before: string | undefined): string
export function otherNative(live: string | undefined, stamp: string): string
export function readBadging(text: string): { name: string; code: number; version: string; debuggable: boolean }
export function problemsWith(o: { badging: string; resources: string; names: string[]; app: string; web: string; number: number }): string[]
export function look(folder: string, number: number, publish: boolean): string[]
