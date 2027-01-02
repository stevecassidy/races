/**
 * Entry Context - manages race entries (riders entered in a race).
 *
 * Speaks the v1 race-day contract (docs/api-contract.md § Race-day contract):
 * uploads POST {newriders, updatedriders, entries} to
 * /api/v1/clubs/<slug>/races/<id>/results/upload/ (D1: the keys are native),
 * downloads are keyed by rider_id (D2), and server errors[] are surfaced (D4).
 */

import React, { createContext, useState, useCallback } from 'react'
import {
  ApiNewRider,
  ApiRaceEntries,
  ApiRaceEntry,
  ApiResultUpload,
  ApiResultUploadResponse,
  ApiUpdatedRider,
  ApiUploadEntry,
  ApiUploadError,
  Rider,
  RiderIdMapping,
} from '../types/models'
import { EntryService } from '../services/EntryService'
import { RiderService } from '../services/RiderService'
import { localStorage } from '../utils/storage'

export interface RaceEntry {
  rider: Rider
  number: string
  grade: string
  gradeChange: boolean
  place?: number // Results place (undefined until results entry)
  tempId?: string // For new riders not yet in system
}

/** Server state of a race's results, from the last download/upload (2.6 overwrite warning). */
interface RaceServerState {
  resultsCount: number
  resultsUploadedAt: string | null
}

export interface EntryContextType {
  entries: RaceEntry[]
  newRiders: Rider[]
  uploadErrors: ApiUploadError[]
  isUploadCurrent: (raceId: number) => boolean
  hasUploadedRace: (raceId: number) => boolean
  loading: boolean
  error: string | null
  addEntry: (
    rider: Rider,
    details: { number: string; grade: string; gradeChange: boolean },
    place?: number
  ) => void
  addNewRider: (rider: Rider) => void
  removeEntry: (riderId: number | string) => void
  updateEntryNumber: (riderId: number | string, number: string) => void
  updateEntryPlace: (riderId: number | string, place: number) => void
  updateRiderVerification: (
    riderId: number | string,
    memberDate: string
  ) => void
  getEntries: () => RaceEntry[]
  downloadEntries: (
    raceId: number,
    clubSlug: string,
    riders: Rider[]
  ) => Promise<void>
  uploadEntries: (
    raceId: number,
    clubSlug: string
  ) => Promise<ApiResultUploadResponse | null>
  clearEntries: (raceId?: number) => void
  clear: () => void
}

export const EntryContext = createContext<EntryContextType | undefined>(
  undefined
)

/** The race-day membership verification (A8): client-chosen category + expiry. */
function membershipFor(rider: Rider): ApiNewRider['membership'] {
  if (!rider.verifiedMemberDate) return undefined
  return {
    category: 'Race',
    date: rider.verifiedMemberDate,
    club_slug: rider.clubslug || undefined,
  }
}

/**
 * Build the v1 upload body. The race comes from the URL, never the payload.
 * D1: new riders go in `newriders[]` with a temp_id that entries reference.
 */
export const buildUploadPayload = (
  entries: RaceEntry[],
  newRiders: Rider[],
  updatedRiders: Rider[] = [],
  clubSlug?: string
): ApiResultUpload => {
  const newRiderByTempId = new Map(newRiders.map((r) => [String(r.id), r]))

  const newriders: ApiNewRider[] = newRiders.map((rider) => ({
    temp_id: String(rider.id),
    first_name: rider.first_name ?? '',
    last_name: rider.last_name ?? '',
    licenceno: rider.licenceno,
    club_slug: rider.clubslug,
    gender: (rider.gender || undefined) as ApiNewRider['gender'],
    year_of_birth: rider.year_of_birth,
    grade: clubSlug ? rider.grades?.[clubSlug] : undefined,
    membership: membershipFor(rider),
  }))

  const updatedriders: ApiUpdatedRider[] = updatedRiders
    .filter((rider) => !newRiderByTempId.has(String(rider.id)))
    .map((rider) => ({
      id: Number(rider.id),
      gender: (rider.gender || undefined) as ApiUpdatedRider['gender'],
      membership: membershipFor(rider),
    }))

  const uploadEntries: ApiUploadEntry[] = entries.map((entry) => {
    const number = parseInt(entry.number, 10)
    return {
      rider: String(entry.rider.id),
      grade: entry.grade,
      number: Number.isNaN(number) ? null : number,
      place:
        typeof entry.place === 'number' && entry.place > 0 ? entry.place : null,
      dnf: false,
      grade_change: entry.gradeChange,
    }
  })

  return { newriders, updatedriders, entries: uploadEntries }
}

/**
 * Map the race-day download onto local entries.
 * D2: entries are keyed by `rider_id` (Rider.id), never a display string.
 */
export const mapDownloadedEntries = (
  download: ApiRaceEntries,
  riders: Rider[]
): RaceEntry[] => {
  const riderMap = new Map(riders.map((rider) => [String(rider.id), rider]))

  return download.entries.reduce<RaceEntry[]>((acc, entry: ApiRaceEntry) => {
    const rider = riderMap.get(String(entry.rider_id))

    if (!rider) {
      return acc
    }

    const placeValue =
      typeof entry.place === 'number' && entry.place > 0
        ? entry.place
        : undefined

    const mappedEntry: RaceEntry = {
      rider,
      number: entry.number != null ? String(entry.number) : '',
      grade: entry.grade ?? '',
      gradeChange: entry.grade_change ?? false,
    }

    if (typeof placeValue === 'number') {
      mappedEntry.place = placeValue
    }

    acc.push(mappedEntry)
    return acc
  }, [])
}

const buildUploadSignature = (
  entries: RaceEntry[],
  newRiders: Rider[],
  updatedRiders: Rider[],
  clubSlug?: string
): string => {
  return JSON.stringify(
    buildUploadPayload(entries, newRiders, updatedRiders, clubSlug)
  )
}

interface EntryProviderProps {
  children: React.ReactNode
}

export const EntryProvider: React.FC<EntryProviderProps> = ({ children }) => {
  const [entries, setEntries] = useState<RaceEntry[]>([])
  const [newRiders, setNewRiders] = useState<Rider[]>([])
  const [updatedRiders, setUpdatedRiders] = useState<Rider[]>([])
  const [uploadedSignaturesByRace, setUploadedSignaturesByRace] = useState<
    Record<number, string>
  >({})
  const [serverStateByRace, setServerStateByRace] = useState<
    Record<number, RaceServerState>
  >({})
  const [downloadedStateByRace, setDownloadedStateByRace] = useState<
    Record<number, string | null>
  >({})
  const [uploadedAtByRace, setUploadedAtByRace] = useState<
    Record<number, string | null>
  >({})
  const [uploadErrors, setUploadErrors] = useState<ApiUploadError[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isUploadCurrent = useCallback(
    (raceId: number, clubSlug?: string) => {
      const uploadedSignature = uploadedSignaturesByRace[raceId]
      if (!uploadedSignature) {
        return false
      }

      return (
        uploadedSignature ===
        buildUploadSignature(entries, newRiders, updatedRiders, clubSlug)
      )
    },
    [entries, newRiders, updatedRiders, uploadedSignaturesByRace]
  )

  const hasUploadedRace = useCallback(
    (raceId: number) => {
      return Boolean(uploadedSignaturesByRace[raceId])
    },
    [uploadedSignaturesByRace]
  )

  const addEntry = useCallback(
    (
      rider: Rider,
      details: { number: string; grade: string; gradeChange: boolean },
      place?: number
    ) => {
      setEntries((prev) => {
        // Check if rider already exists
        const exists = prev.some((entry) => entry.rider.id === rider.id)

        if (exists) {
          return prev
        }

        // Enforce unique number+grade for race entries
        const duplicateNumberInGrade = prev.some(
          (entry) =>
            entry.grade === details.grade && entry.number === details.number
        )

        if (duplicateNumberInGrade) {
          return prev
        }

        const nextEntry: RaceEntry = {
          rider: { ...rider },
          number: details.number,
          grade: details.grade,
          gradeChange: details.gradeChange,
        }

        if (typeof place === 'number') {
          nextEntry.place = place
        }

        return [...prev, nextEntry]
      })
    },
    []
  )

  const addNewRider = useCallback((rider: Rider) => {
    setNewRiders((prev) => {
      const exists = prev.some(
        (existing) => String(existing.id) === String(rider.id)
      )
      if (exists) {
        return prev
      }
      return [...prev, rider]
    })
  }, [])

  const removeEntry = useCallback((riderId: number | string) => {
    setEntries((prev) =>
      prev.filter(
        (entry) => entry.rider.id !== riderId && entry.tempId !== riderId
      )
    )
    setNewRiders((prev) =>
      prev.filter((rider) => String(rider.id) !== String(riderId))
    )
    setUpdatedRiders((prev) =>
      prev.filter((rider) => String(rider.id) !== String(riderId))
    )
  }, [])

  const updateEntryNumber = useCallback(
    (riderId: number | string, number: string) => {
      setEntries((prev) => {
        const targetEntry = prev.find(
          (entry) => entry.rider.id === riderId || entry.tempId === riderId
        )

        if (!targetEntry) {
          return prev
        }

        // Enforce unique number+grade when changing rider number
        const duplicateNumberInGrade = prev.some(
          (entry) =>
            entry.rider.id !== riderId &&
            entry.tempId !== riderId &&
            entry.grade === targetEntry.grade &&
            entry.number === number
        )

        if (duplicateNumberInGrade) {
          return prev
        }

        return prev.map((entry): RaceEntry => {
          if (entry.rider.id === riderId || entry.tempId === riderId) {
            return { ...entry, number } as RaceEntry
          }
          return entry
        })
      })
    },
    []
  )

  const updateEntryPlace = useCallback(
    (riderId: number | string, place: number) => {
      setEntries((prev) =>
        prev.map((entry): RaceEntry => {
          if (entry.rider.id === riderId || entry.tempId === riderId) {
            return { ...entry, place } as RaceEntry
          }
          return entry
        })
      )
    },
    []
  )

  const updateRiderVerification = useCallback(
    (riderId: number | string, memberDate: string) => {
      setEntries((prev) =>
        prev.map((entry): RaceEntry => {
          if (entry.rider.id === riderId) {
            const updatedRider = {
              ...entry.rider,
              member_date: memberDate,
              verifiedMemberDate: memberDate,
            }

            setUpdatedRiders((riders) => {
              const existing = riders.filter(
                (rider) => String(rider.id) !== String(riderId)
              )
              return [...existing, updatedRider]
            })

            return {
              ...entry,
              rider: updatedRider,
            } as RaceEntry
          }
          return entry
        })
      )
    },
    []
  )

  const downloadEntries = useCallback(
    async (
      raceId: number,
      clubSlug: string,
      riders: Rider[]
    ): Promise<void> => {
      setLoading(true)
      setError(null)

      try {
        const download = await EntryService.downloadEntries(clubSlug, raceId)
        const mappedEntries = mapDownloadedEntries(download, riders)

        setEntries(mappedEntries)
        setNewRiders([])
        setUpdatedRiders([])
        setServerStateByRace((prev) => ({
          ...prev,
          [raceId]: {
            resultsCount: download.results_count,
            resultsUploadedAt: download.results_uploaded_at,
          },
        }))
        setDownloadedStateByRace((prev) => ({
          ...prev,
          [raceId]: download.results_uploaded_at,
        }))
        localStorage.entries.set(raceId, {
          entries: mappedEntries,
          newRiders: [],
          updatedRiders: [],
        })
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to download entries'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const uploadEntries = useCallback(
    async (
      raceId: number,
      clubSlug: string
    ): Promise<ApiResultUploadResponse | null> => {
      setLoading(true)
      setError(null)
      setUploadErrors([])

      try {
        // 2.6 overwrite warning: before overwriting results this device did
        // not download or last upload, confirm with the race director
        const serverState = serverStateByRace[raceId]
        if (
          serverState &&
          serverState.resultsCount > 0 &&
          serverState.resultsUploadedAt &&
          serverState.resultsUploadedAt !== downloadedStateByRace[raceId] &&
          serverState.resultsUploadedAt !== uploadedAtByRace[raceId]
        ) {
          const confirmed = window.confirm(
            `This race already has ${serverState.resultsCount} results, uploaded at ${serverState.resultsUploadedAt}. Overwrite them?`
          )
          if (!confirmed) {
            setError('Upload cancelled')
            return null
          }
        }

        const payload = buildUploadPayload(
          entries,
          newRiders,
          updatedRiders,
          clubSlug
        )
        const response = await EntryService.uploadEntries(
          clubSlug,
          raceId,
          payload
        )

        // D4: surface the server's coded errors to the race director
        if (response.errors && response.errors.length > 0) {
          setUploadErrors(response.errors)
          setError(
            `Uploaded with ${response.errors.length} warning(s): ` +
              response.errors
                .map((e) => `${e.code} (${e.ref}): ${e.message}`)
                .join('; ')
          )
        }

        const mapping: RiderIdMapping = response.ridermap ?? {}

        let entriesToStore = entries
        let newRidersToStore = newRiders

        if (Object.keys(mapping).length > 0) {
          entriesToStore = entries.map((entry) => {
            const currentId = String(entry.rider.id)
            if (!mapping[currentId]) {
              return entry
            }
            return {
              ...entry,
              rider: {
                ...entry.rider,
                id: mapping[currentId],
              },
              tempId: undefined,
            }
          })

          RiderService.remapRiderIds(newRiders, mapping)
          setEntries(entriesToStore)
          setNewRiders([])
          newRidersToStore = []
        }

        setUpdatedRiders([])
        localStorage.entries.set(raceId, {
          entries: entriesToStore,
          newRiders: newRidersToStore,
          updatedRiders: [],
        })
        setServerStateByRace((prev) => ({
          ...prev,
          [raceId]: {
            resultsCount: response.results_count,
            resultsUploadedAt: response.results_uploaded_at,
          },
        }))
        setUploadedAtByRace((prev) => ({
          ...prev,
          [raceId]: response.results_uploaded_at,
        }))
        setUploadedSignaturesByRace((prev) => ({
          ...prev,
          [raceId]: buildUploadSignature(
            entriesToStore,
            newRidersToStore,
            [],
            clubSlug
          ),
        }))
        return response
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to upload entries'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    [
      entries,
      newRiders,
      updatedRiders,
      serverStateByRace,
      downloadedStateByRace,
      uploadedAtByRace,
    ]
  )

  const getEntries = useCallback(() => {
    return entries
  }, [entries])

  const clearEntries = useCallback((raceId?: number) => {
    setEntries([])
    setNewRiders([])
    setUpdatedRiders([])
    setError(null)
    setUploadErrors([])
    if (typeof raceId === 'number') {
      localStorage.entries.set(raceId, { entries: [], newRiders: [] })
    }
  }, [])

  const clear = useCallback(() => {
    setEntries([])
    setNewRiders([])
    setUpdatedRiders([])
    setError(null)
    setUploadErrors([])
  }, [])

  const value: EntryContextType = {
    entries,
    newRiders,
    uploadErrors,
    isUploadCurrent,
    hasUploadedRace,
    loading,
    error,
    addEntry,
    addNewRider,
    removeEntry,
    updateEntryNumber,
    updateEntryPlace,
    updateRiderVerification,
    getEntries,
    downloadEntries,
    uploadEntries,
    clearEntries,
    clear,
  }

  return <EntryContext.Provider value={value}>{children}</EntryContext.Provider>
}
