import { useEffect, useState } from 'react'
import type { Brief } from './prompt'

const PREFIX = 'pitcher:'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

/** useState that survives reloads, kept in localStorage under "pitcher:<key>". */
export function useStoredState<T>(key: string, fallback: T) {
  const [value, setValue] = useState<T>(() => read(key, fallback))
  useEffect(() => {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value))
    } catch {
      // Storage full or blocked: the app still works, it just won't remember.
    }
  }, [key, value])
  return [value, setValue] as const
}

export interface HistoryEntry {
  id: string
  presetId: string
  brandName: string
  at: number
  brief: Brief
}

export const HISTORY_LIMIT = 20

export function addToHistory(history: HistoryEntry[], entry: Omit<HistoryEntry, 'id' | 'at'>): HistoryEntry[] {
  // Copying the same brief again moves it to the top instead of adding a duplicate.
  const same = (h: HistoryEntry) =>
    h.presetId === entry.presetId && JSON.stringify(h.brief) === JSON.stringify(entry.brief)
  const next: HistoryEntry = { ...entry, id: crypto.randomUUID(), at: Date.now() }
  return [next, ...history.filter((h) => !same(h))].slice(0, HISTORY_LIMIT)
}
