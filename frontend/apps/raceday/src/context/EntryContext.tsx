/**
 * Entry Context - manages race entries (riders entered in a race)
 */

import React, { createContext, useState, useCallback } from 'react'
import { Rider, Entry, UploadPayload, RiderIdMapping } from '../types/models'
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

export interface EntryContextType {
  entries: RaceEntry[]
  newRiders: Rider[]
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
  downloadEntries: (raceId: number, riders: Rider[]) => Promise<void>
  uploadEntries: (raceId: number) => Promise<RiderIdMapping | null>
  clearEntries: (raceId?: number) => void
  clear: () => void
}

export const EntryContext = createContext<EntryContextType | undefined>(
  undefined
)

interface EntryProviderProps {
  children: React.ReactNode
}

export const buildUploadPayload = (
  raceId: number,
  entries: RaceEntry[],
  newRiders: Rider[],
  updatedRiders: Rider[] = []
): UploadPayload => {
  const ridersById = new Map<string, Rider>()

  for (const rider of [...newRiders, ...updatedRiders]) {
    ridersById.set(String(rider.id), rider)
  }

  for (const entry of entries) {
    if (entry.rider.verifiedMemberDate) {
      ridersById.set(String(entry.rider.id), entry.rider)
    }
  }

  return {
    race: raceId,
    entries: entries.map((entry): Entry => ({
      rider: entry.rider.id,
      grade: entry.grade,
      number: entry.number,
      place: typeof entry.place === 'number' ? entry.place : 0,
      dnf: false,
      grade_change: entry.gradeChange,
    })),
    riders: Array.from(ridersById.values()),
  }
}

export const mapDownloadedEntries = (
  apiEntries: Entry[],
  riders: Rider[]
): RaceEntry[] => {
  const riderMap = new Map(riders.map((rider) => [String(rider.id), rider]))

  return apiEntries.reduce<RaceEntry[]>((acc, entry) => {
    const riderId = entry.riderid ?? entry.rider
    const rider = riderMap.get(String(riderId))

    if (!rider) {
      return acc
    }

    const placeValue =
      typeof entry.place === 'number' && entry.place > 0
        ? entry.place
        : undefined

    const mappedEntry: RaceEntry = {
      rider,
      number: entry.number ?? '',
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
  raceId: number,
  entries: RaceEntry[],
  newRiders: Rider[],
  updatedRiders: Rider[]
): string => {
  return JSON.stringify(
    buildUploadPayload(raceId, entries, newRiders, updatedRiders)
  )
}

export const EntryProvider: React.FC<EntryProviderProps> = ({ children }) => {
  const [entries, setEntries] = useState<RaceEntry[]>([])
  const [newRiders, setNewRiders] = useState<Rider[]>([])
  const [updatedRiders, setUpdatedRiders] = useState<Rider[]>([])
  const [uploadedSignaturesByRace, setUploadedSignaturesByRace] = useState<
    Record<number, string>
  >({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isUploadCurrent = useCallback(
    (raceId: number) => {
      const uploadedSignature = uploadedSignaturesByRace[raceId]
      if (!uploadedSignature) {
        return false
      }

      return (
        uploadedSignature ===
        buildUploadSignature(raceId, entries, newRiders, updatedRiders)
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
    async (raceId: number, riders: Rider[]): Promise<void> => {
      setLoading(true)
      setError(null)

      try {
        const apiEntries = await EntryService.downloadEntries(raceId)
        const mappedEntries = mapDownloadedEntries(apiEntries, riders)

        setEntries(mappedEntries)
        setNewRiders([])
        setUpdatedRiders([])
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
    async (raceId: number): Promise<RiderIdMapping | null> => {
      setLoading(true)
      setError(null)

      try {
        const payload = buildUploadPayload(
          raceId,
          entries,
          newRiders,
          updatedRiders
        )

        const mapping = await EntryService.uploadEntries(payload)

        let entriesToStore = entries
        let newRidersToStore = newRiders

        if (mapping) {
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
        setUploadedSignaturesByRace((prev) => ({
          ...prev,
          [raceId]: buildUploadSignature(
            raceId,
            entriesToStore,
            newRidersToStore,
            []
          ),
        }))
        return mapping
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to upload entries'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    [entries, newRiders, updatedRiders]
  )

  const getEntries = useCallback(() => {
    return entries
  }, [entries])

  const clearEntries = useCallback((raceId?: number) => {
    setEntries([])
    setNewRiders([])
    setUpdatedRiders([])
    setError(null)
    if (typeof raceId === 'number') {
      localStorage.entries.set(raceId, { entries: [], newRiders: [] })
    }
  }, [])

  const clear = useCallback(() => {
    setEntries([])
    setNewRiders([])
    setUpdatedRiders([])
    setError(null)
  }, [])

  const value: EntryContextType = {
    entries,
    newRiders,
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
