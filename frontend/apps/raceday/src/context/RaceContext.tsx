/**
 * Race Context - manages race data and selection
 */

import React, { createContext, useState, useCallback } from 'react'
import { Race } from '../types/models'
import { RaceService } from '../services/RaceService'

export interface RaceContextType {
  races: Race[]
  selectedRace: Race | null
  loading: boolean
  error: string | null
  loadRaces: (clubSlug?: string) => Promise<void>
  selectRace: (race: Race) => void
  clearSelectedRace: () => void
}

export const RaceContext = createContext<RaceContextType | undefined>(undefined)

interface RaceProviderProps {
  children: React.ReactNode
  clubSlug?: string
}

export const RaceProvider: React.FC<RaceProviderProps> = ({
  children,
  clubSlug,
}) => {
  const [races, setRaces] = useState<Race[]>(() => {
    return RaceService.getFromCache(clubSlug, 'raceday')
  })
  const [selectedRace, setSelectedRace] = useState<Race | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadRaces = useCallback(
    async (club?: string): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const loadedRaces = await RaceService.loadRaces(
          club || clubSlug,
          'raceday'
        )
        const sorted = RaceService.sortByDate(loadedRaces, true) // Most recent first
        setRaces(sorted)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load races'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    [clubSlug]
  )

  const selectRace = useCallback((race: Race) => {
    setSelectedRace(race)
  }, [])

  const clearSelectedRace = useCallback(() => {
    setSelectedRace(null)
  }, [])

  const value: RaceContextType = {
    races,
    selectedRace,
    loading,
    error,
    loadRaces,
    selectRace,
    clearSelectedRace,
  }

  return <RaceContext.Provider value={value}>{children}</RaceContext.Provider>
}
