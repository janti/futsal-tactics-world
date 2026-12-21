import { currentRound, sanitizeCareer, type Career } from '../career/career'

/**
 * Career saves (M9a): three slots in IndexedDB (the browser, and the Desktop Edition's page alike).
 * Not part of the settings export / import, which carries the `ftw.*` key-value settings only.
 */
export const CAREER_SLOTS = 3

export interface SaveMeta {
  slot: number
  club: string
  season: number
  /** The next round to play, or null when the season is over. */
  round: number | null
  savedAt: number
}

export interface CareerSaveStore {
  /** One entry per slot, null for an empty one. */
  list(): Promise<(SaveMeta | null)[]>
  load(slot: number): Promise<Career | null>
  save(slot: number, career: Career): Promise<void>
  remove(slot: number): Promise<void>
}

interface SaveRecord {
  slot: number
  savedAt: number
  career: Career
}

export function metaOf(slot: number, career: Career, savedAt: number): SaveMeta {
  return { slot, club: career.humanClub, season: career.season, round: currentRound(career), savedAt }
}

function metaList(records: SaveRecord[]): (SaveMeta | null)[] {
  return Array.from({ length: CAREER_SLOTS }, (_, slot) => {
    const r = records.find((x) => x.slot === slot)
    const c = r ? sanitizeCareer(r.career) : null
    return r && c ? metaOf(slot, c, r.savedAt) : null
  })
}

/** In memory (tests, and a fallback where IndexedDB is missing). */
export function memorySaves(): CareerSaveStore {
  const records = new Map<number, SaveRecord>()
  return {
    list: async () => metaList([...records.values()]),
    load: async (slot) => sanitizeCareer(structuredClone(records.get(slot)?.career ?? null)),
    save: async (slot, career) => {
      records.set(slot, { slot, savedAt: Date.now(), career: structuredClone(career) })
    },
    remove: async (slot) => {
      records.delete(slot)
    },
  }
}

const STORE = 'saves'

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

export function indexedDbSaves(name = 'ftw-career'): CareerSaveStore {
  let db: Promise<IDBDatabase> | null = null
  const open = () =>
    (db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open(name, 1)
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'slot' })
      }
      r.onsuccess = () => resolve(r.result)
      r.onerror = () => {
        db = null
        reject(r.error)
      }
    }))
  const store = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE)
  return {
    list: async () => metaList((await request((await store('readonly')).getAll())) as SaveRecord[]),
    load: async (slot) => {
      const r = (await request((await store('readonly')).get(slot))) as SaveRecord | undefined
      return sanitizeCareer(r?.career ?? null)
    },
    save: async (slot, career) => {
      const record: SaveRecord = { slot, savedAt: Date.now(), career }
      await request((await store('readwrite')).put(record))
    },
    remove: async (slot) => {
      await request((await store('readwrite')).delete(slot))
    },
  }
}

/** IndexedDB where the page has it, else memory (the career then lasts until the page closes). */
export function defaultSaves(): CareerSaveStore {
  return typeof indexedDB !== 'undefined' ? indexedDbSaves() : memorySaves()
}
