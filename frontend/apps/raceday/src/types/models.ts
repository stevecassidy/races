/**
 * Core data models for Cabici Race Manager
 */

export interface User {
  token: string
  first_name: string
  last_name: string
  email: string
  club: string
  official: boolean
}

export interface Rider {
  id: number | string
  first_name?: string
  last_name?: string
  club?: string
  clubslug?: string
  licenceno: string
  classification: string
  member_category?: string
  member_date?: string
  grades: { [clubslug: string]: string }
  gender?: string
  emergencyphone?: string
  emergencyname?: string
  dob?: string
  phone?: string
  email?: string
  updated?: string // ISO timestamp for incremental sync
  verifiedMemberDate?: string // Local verification: YYYY-MM-DD format, sent to server on upload
}

export interface Club {
  url: string
  name: string
  slug: string
  website: string
}

export interface Race {
  id: number
  url: string
  club: {
    name: string
    id: number
    slug: string
  }
  location: {
    id: number
    name: string
    shortname: string
    location: string
  }
  title: string
  date: string
  signontime: string
  starttime: string
  website: string
  status: string
  description: string
  officials: object
  discipline: {
    key: string
    display: string
  }
  category: {
    key: string
    display: string
  }
  licencereq: {
    key: string
    display: string
  }
  grading: string
}

export interface Entry {
  rider: number | string
  riderid?: number | string
  rider_name?: string
  club?: string
  grade: string
  number: string
  place: number
  dnf: boolean
  grade_change?: boolean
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

export interface UploadPayload {
  race: number
  entries: Entry[]
  riders: Rider[]
}

export interface RiderIdMapping {
  [tempId: string]: number | string
}

// API Response wrapper types
export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export type SimpleArrayResponse<T> = T[]
