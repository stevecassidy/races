/**
 * localStorage helpers for persisting offline state.
 *
 * Auth state is deliberately NOT persisted here: the access token lives in
 * memory only and the refresh token is an httpOnly cookie (checklist 2.3).
 */

import { Club, Race, Rider } from '../types/models'

const RACES_KEY = 'races'
const RIDERS_KEY = 'riders'
const CLUBS_KEY = 'clubs'

export function getEntryStorageKey(raceId: number): string {
  return `entries_${raceId}`
}

export const localStorage = {
  races: {
    get: (): Race[] | null => {
      const item = window.localStorage.getItem(RACES_KEY)
      return item ? (JSON.parse(item) as Race[]) : null
    },
    set: (value: Race[]) => {
      window.localStorage.setItem(RACES_KEY, JSON.stringify(value))
    },
  },
  riders: {
    get: (): Rider[] | null => {
      const item = window.localStorage.getItem(RIDERS_KEY)
      return item ? (JSON.parse(item) as Rider[]) : null
    },
    set: (value: Rider[]) => {
      window.localStorage.setItem(RIDERS_KEY, JSON.stringify(value))
    },
  },
  clubs: {
    get: (): Club[] | null => {
      const item = window.localStorage.getItem(CLUBS_KEY)
      return item ? (JSON.parse(item) as Club[]) : null
    },
    set: (value: Club[]) => {
      window.localStorage.setItem(CLUBS_KEY, JSON.stringify(value))
    },
  },
  entries: {
    get: (raceId: number): unknown => {
      const item = window.localStorage.getItem(getEntryStorageKey(raceId))
      return item ? (JSON.parse(item) as unknown) : null
    },
    set: (raceId: number, value: unknown) => {
      window.localStorage.setItem(
        getEntryStorageKey(raceId),
        JSON.stringify(value)
      )
    },
  },
}
