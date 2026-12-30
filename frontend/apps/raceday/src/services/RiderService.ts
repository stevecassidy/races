/**
 * Rider Service - handles rider data fetching and caching
 */

import { Rider, PaginatedResponse } from '../types/models'
import { getApiClient } from '../utils/api'

export interface RiderCache {
  riders: Rider[]
  lastSyncTime: number | null
  lastFullSync: string | null
}

export type RiderProgressCallback = (
  loadedCount: number,
  totalCount?: number
) => void

const CACHE_KEY = 'riderCache'

export class RiderService {
  private static getCache(): RiderCache {
    const cached = window.localStorage.getItem(CACHE_KEY)
    return cached
      ? JSON.parse(cached)
      : { riders: [], lastSyncTime: null, lastFullSync: null }
  }

  private static saveCache(cache: RiderCache): void {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  }

  static remapRiderIds(
    ridersToAdd: Rider[],
    mapping: Record<string, number | string>
  ): Rider[] {
    const cache = this.getCache()
    const riderMap = new Map(
      cache.riders.map((rider) => [String(rider.id), rider])
    )

    for (const rider of ridersToAdd) {
      const mappedId = mapping[String(rider.id)]
      if (mappedId !== undefined) {
        riderMap.set(String(mappedId), { ...rider, id: mappedId })
      }
      riderMap.delete(String(rider.id))
    }

    const riders = Array.from(riderMap.values())
    this.saveCache({ ...cache, riders })
    return riders
  }

  /**
   * Load all riders with pagination, recursively fetching all pages
   */
  static async loadAllRiders(
    progress?: RiderProgressCallback
  ): Promise<Rider[]> {
    const allRiders: Rider[] = []
    let nextUrl = '/api/riders/'
    let totalCount: number | undefined

    try {
      const api = getApiClient()

      while (nextUrl) {
        const response = await api.get<PaginatedResponse<Rider>>(nextUrl)
        const data = response.data

        if (typeof totalCount === 'undefined') {
          totalCount = data.count
        }

        allRiders.push(...data.results)
        progress?.(allRiders.length, totalCount)

        // If next is a full URL, use it directly; otherwise it's null
        nextUrl = data.next
          ? data.next.replace(api.defaults.baseURL || '', '')
          : ''
      }

      // Save to cache
      const cache: RiderCache = {
        riders: allRiders,
        lastSyncTime: this.getCurrentUnixTimestamp(),
        lastFullSync: new Date().toISOString(),
      }
      this.saveCache(cache)

      return allRiders
    } catch (error) {
      console.error('Failed to load riders:', error)
      throw error
    }
  }

  /**
   * Load only riders that have changed since lastSyncTime
   */
  static async loadChangedRiders(
    since?: number | null,
    progress?: RiderProgressCallback
  ): Promise<Rider[]> {
    const cache = this.getCache()

    // If no sync time or cache is empty, do a full load
    if (!since || cache.riders.length === 0) {
      return this.loadAllRiders(progress)
    }

    const allChangedRiders: Rider[] = []
    let nextUrl = `/api/riders/?changed=${encodeURIComponent(String(since))}`
    let totalCount: number | undefined

    try {
      const api = getApiClient()

      while (nextUrl) {
        const response = await api.get<PaginatedResponse<Rider>>(nextUrl)
        const data = response.data

        if (typeof totalCount === 'undefined') {
          totalCount = data.count
        }

        allChangedRiders.push(...data.results)
        progress?.(allChangedRiders.length, totalCount)

        nextUrl = data.next
          ? data.next.replace(api.defaults.baseURL || '', '')
          : ''
      }

      // Merge with cached riders
      const cachedRiderMap = new Map(cache.riders.map((r) => [r.id, r]))

      // Update or add changed riders
      allChangedRiders.forEach((rider) => {
        cachedRiderMap.set(rider.id, rider)
      })

      const mergedRiders = Array.from(cachedRiderMap.values())

      // Update cache
      const updatedCache: RiderCache = {
        riders: mergedRiders,
        lastSyncTime: this.getCurrentUnixTimestamp(),
        lastFullSync: cache.lastFullSync,
      }
      this.saveCache(updatedCache)

      progress?.(mergedRiders.length, mergedRiders.length)
      return mergedRiders
    } catch (error) {
      console.error('Failed to load changed riders:', error)
      throw error
    }
  }

  /**
   * Get riders from cache (no API call)
   */
  static getFromCache(): Rider[] {
    const cache = this.getCache()
    return cache.riders
  }

  /**
   * Get the last sync time
   */
  static getLastSyncTime(): number | null {
    const cache = this.getCache()
    return cache.lastSyncTime
  }

  /**
   * Clear the cache
   */
  static clearCache(): void {
    window.localStorage.removeItem(CACHE_KEY)
  }

  /**
   * Find the most recent timestamp from riders
   */
  private static getCurrentUnixTimestamp(): number {
    return Math.floor(Date.now() / 1000)
  }

  /**
   * Search riders by name or license number
   */
  static searchRiders(query: string, riders?: Rider[]): Rider[] {
    const searchList = riders || this.getFromCache()
    const lowerQuery = query.toLowerCase()

    return searchList.filter(
      (rider) =>
        rider.first_name?.toLowerCase().includes(lowerQuery) ||
        rider.last_name?.toLowerCase().includes(lowerQuery) ||
        rider.licenceno?.toLowerCase().includes(lowerQuery)
    )
  }
}
