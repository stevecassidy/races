/**
 * Rider Context - manages rider data and pagination
 */

import React, { createContext, useState, useCallback } from 'react'
import { Rider } from '../types/models'
import { RiderService } from '../services/RiderService'

export interface RiderContextType {
  riders: Rider[]
  loading: boolean
  loadingCount: number
  loadingTotal: number | null
  error: string | null
  loadRiders: (forceRefresh?: boolean) => Promise<void>
  searchRiders: (query: string) => Rider[]
  clearCache: () => void
}

export const RiderContext = createContext<RiderContextType | undefined>(
  undefined
)

interface RiderProviderProps {
  children: React.ReactNode
}

export const RiderProvider: React.FC<RiderProviderProps> = ({ children }) => {
  const [riders, setRiders] = useState<Rider[]>(() => {
    return RiderService.getFromCache()
  })
  const [loading, setLoading] = useState(false)
  const [loadingCount, setLoadingCount] = useState(0)
  const [loadingTotal, setLoadingTotal] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const loadRiders = useCallback(
    async (forceRefresh = false): Promise<void> => {
      setLoading(true)
      setError(null)
      setLoadingCount(0)
      setLoadingTotal(null)
      try {
        if (forceRefresh) {
          // Full refresh - clear cache then allow service to load all
          RiderService.clearCache()
        }

        const lastSync = RiderService.getLastSyncTime()
        const loadedRiders = await RiderService.loadChangedRiders(
          lastSync,
          (count, total) => {
            setLoadingCount(count)
            setLoadingTotal(typeof total === 'number' ? total : null)
          }
        )

        setRiders(loadedRiders)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to load riders'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const searchRiders = useCallback(
    (query: string): Rider[] => {
      return RiderService.searchRiders(query, riders)
    },
    [riders]
  )

  const clearCache = useCallback(() => {
    RiderService.clearCache()
    setRiders([])
  }, [])

  const value: RiderContextType = {
    riders,
    loading,
    loadingCount,
    loadingTotal,
    error,
    loadRiders,
    searchRiders,
    clearCache,
  }

  return <RiderContext.Provider value={value}>{children}</RiderContext.Provider>
}
