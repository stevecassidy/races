/**
 * App-level data models.
 *
 * Wire shapes come from the generated API client (@cabici/api-client) —
 * the aliases below re-export the generated schemas so services and contexts
 * are typed against the served contract, not hand-written types.
 */

import type { components } from '@cabici/api-client'

type Schemas = components['schemas']

// --- Generated v1 wire types (re-exported for the app) ---
export type ApiClub = Schemas['Club']
export type ApiRace = Schemas['Race']
export type ApiRaceCourse = Schemas['RaceCourse']
export type ApiAuthProfile = Schemas['AuthProfile']
export type ApiRiderSync = Schemas['RiderSync']
export type ApiRiderSyncPage = Schemas['RiderSyncPage']
export type ApiRiderTombstone = Schemas['RiderTombstone']
export type ApiRaceEntries = Schemas['RaceEntries']
export type ApiRaceEntry = Schemas['RaceEntry']
export type ApiResultUpload = Schemas['ResultUpload']
export type ApiNewRider = Schemas['NewRider']
export type ApiUpdatedRider = Schemas['UpdatedRider']
export type ApiUploadEntry = Schemas['UploadEntry']
export type ApiResultUploadResponse = Schemas['ResultUploadResponse']
export type ApiUploadError = Schemas['UploadError']
export type ApiMembershipVerification = Schemas['MembershipVerification']

/** Map of new-rider temp_id → server Rider.id, from the upload response. */
export type RiderIdMapping = ApiResultUploadResponse['ridermap']

/** v1 list envelope: {count, next, previous, results}. */
export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

// --- App models (UI state; PII-minimised per the 2.1 rider data minimisation) ---

export interface User {
  id: number
  username: string
  email: string
  first_name: string
  last_name: string
  /** The user's club slug — the tenant prefix for club-scoped API calls. */
  club: string
  official: boolean
}

export interface Rider {
  id: number | string
  first_name?: string
  last_name?: string
  /** Club display name (informational). */
  club?: string
  clubslug?: string
  licenceno: string
  classification: string
  member_category?: string
  member_date?: string
  grades: { [clubslug: string]: string }
  gender?: string
  year_of_birth?: number
  /** Sent with new-rider uploads; not returned by the sync feed (PII minimisation). */
  email?: string
  updated?: string // ISO timestamp from the sync feed
  /** Local at-the-track verification: YYYY-MM-DD, sent as membership on upload. */
  verifiedMemberDate?: string
}

export interface Club {
  id: number
  name: string
  slug: string
  website: string
}

export interface Race {
  id: number
  title: string
  date: string
  signontime: string
  starttime: string
  website: string
  status: string
  description: string
  club: { name: string; id: number; slug: string }
  location: { id: number; name: string; shortname: string; location: string }
  category: { key: string; display: string }
  discipline: { key: string; display: string }
  licencereq: { key: string; display: string }
  /** Comma-separated grade list, as the entry/results pages expect. */
  grading: string
}

export interface Result {
  place: number
  number: string
  rider: string
}

export interface EntryValidationResult {
  ok: boolean
  message: string
}
