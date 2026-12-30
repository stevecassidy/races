/**
 * localStorage helpers for persisting state
 */

import { Club, Race, Rider, User } from '../types/models'

const USER_KEY = 'user'
const RACES_KEY = 'races'
const RIDERS_KEY = 'riders'
const CLUBS_KEY = 'clubs'

export function getEntryStorageKey(raceId: number): string {
  return `entries_${raceId}`
}

export const localStorage = {
  user: {
    get: (): User | null => {
      const item = window.localStorage.getItem(USER_KEY)
      return item ? (JSON.parse(item) as User) : null
    },
    set: (value: User) => {
      window.localStorage.setItem(USER_KEY, JSON.stringify(value))
    },
    clear: () => {
      window.localStorage.removeItem(USER_KEY)
    },
  },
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
