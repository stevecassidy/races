/**
 * Club Context - manages club data
 */

import React, { createContext, useState, useCallback } from 'react'
import { Club } from '../types/models'
import { ClubService } from '../services/ClubService'

export interface ClubContextType {
  clubs: Club[]
  loading: boolean
  error: string | null
  loadClubs: () => Promise<void>
  findBySlug: (slug: string) => Club | undefined
}

export const ClubContext = createContext<ClubContextType | undefined>(undefined)

interface ClubProviderProps {
  children: React.ReactNode
}

export const ClubProvider: React.FC<ClubProviderProps> = ({ children }) => {
  const [clubs, setClubs] = useState<Club[]>(() => {
    return ClubService.getFromCache()
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadClubs = useCallback(async (): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const loadedClubs = await ClubService.loadClubs()
      setClubs(loadedClubs)
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to load clubs'
      setError(message)
      throw err
    } finally {
      setLoading(false)
    }
  }, [])

  const findBySlug = useCallback(
    (slug: string): Club | undefined => {
      return ClubService.findBySlug(slug, clubs)
    },
    [clubs]
  )

  const value: ClubContextType = {
    clubs,
    loading,
    error,
    loadClubs,
    findBySlug,
  }

  return <ClubContext.Provider value={value}>{children}</ClubContext.Provider>
}
