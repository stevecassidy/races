/**
 * Rider Service - the race-day rider cache, fed by the v1 sync feed
 * (GET /api/v1/riders/sync/). Full load replaces the cache; a delta
 * (?updated_after=<server_time watermark>) merges changed riders and
 * applies tombstones for deleted/merged riders.
 */

import {
  ApiRiderSync,
  ApiRiderSyncPage,
  ApiRiderTombstone,
  Rider,
  RiderIdMapping,
} from '../types/models'
import { AxiosResponse } from 'axios'
import { getApiClient, stripOrigin } from '../utils/api'

export interface RiderCache {
  riders: Rider[]
  /** ISO 8601 server_time watermark from the last sync page. */
  lastSyncTime: string | null
  lastFullSync: string | null
}

export type RiderProgressCallback = (
  loadedCount: number,
  totalCount?: number
) => void

const CACHE_KEY = 'riderCache'

/** Map a v1 sync-feed rider onto the app shape. */
export function toAppRider(apiRider: ApiRiderSync): Rider {
  const grades: { [clubslug: string]: string } = {}
  for (const [clubSlug, grade] of Object.entries(apiRider.grades ?? {})) {
    grades[clubSlug] = String(grade)
  }
  return {
    id: apiRider.id,
    first_name: apiRider.first_name,
    last_name: apiRider.last_name,
    club: apiRider.club_slug,
    clubslug: apiRider.club_slug,
    licenceno: apiRider.licenceno,
    classification: '',
    member_category: apiRider.membership?.category,
    member_date: apiRider.membership?.date ?? undefined,
    grades,
    gender: apiRider.gender,
    year_of_birth: apiRider.year_of_birth ?? undefined,
    updated: apiRider.updated,
  }
}

export class RiderService {
  private static getCache(): RiderCache {
    const cached = window.localStorage.getItem(CACHE_KEY)
    return cached
      ? (JSON.parse(cached) as RiderCache)
      : { riders: [], lastSyncTime: null, lastFullSync: null }
  }

  private static saveCache(cache: RiderCache): void {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  }

  static remapRiderIds(ridersToAdd: Rider[], mapping: RiderIdMapping): Rider[] {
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

  /** Fetch every page of the sync feed, calling progress as pages arrive. */
  private static async fetchAllPages(
    firstUrl: string,
    progress?: RiderProgressCallback
  ): Promise<{
    riders: Rider[]
    deleted: ApiRiderTombstone[]
    serverTime: string
  }> {
    const api = getApiClient()
    const riders: Rider[] = []
    const deleted: ApiRiderTombstone[] = []
    let serverTime = ''
    let url: string | null = firstUrl

    while (url) {
      const response: AxiosResponse<ApiRiderSyncPage> = await api.get(url)
      const page = response.data
      serverTime = page.server_time
      riders.push(...page.results.map(toAppRider))
      // tombstones arrive on the first page of a delta
      deleted.push(...(page.deleted ?? []))
      progress?.(riders.length)
      url = page.next ? stripOrigin(page.next) : null
    }

    return { riders, deleted, serverTime }
  }

  /**
   * Full load: replaces the cache. `forceRefresh` clears the cache first.
   */
  static async loadAllRiders(
    progress?: RiderProgressCallback
  ): Promise<Rider[]> {
    try {
      const { riders, serverTime } = await this.fetchAllPages(
        '/api/v1/riders/sync/?page_size=1000',
        progress
      )
      this.saveCache({
        riders,
        lastSyncTime: serverTime,
        lastFullSync: new Date().toISOString(),
      })
      return riders
    } catch (error) {
      console.error('Failed to load riders:', error)
      throw error
    }
  }

  /**
   * Delta sync since the stored watermark, or a full load when there is no
   * cache/watermark. A 410 (watermark past tombstone retention) forces a
   * full load.
   */
  static async loadChangedRiders(
    since?: string | null,
    progress?: RiderProgressCallback
  ): Promise<Rider[]> {
    const cache = this.getCache()

    if (!since || cache.riders.length === 0) {
      return this.loadAllRiders(progress)
    }

    try {
      const {
        riders: changed,
        deleted,
        serverTime,
      } = await this.fetchAllPages(
        `/api/v1/riders/sync/?page_size=1000&updated_after=${encodeURIComponent(since)}`,
        progress
      )

      const riderMap = new Map(cache.riders.map((r) => [String(r.id), r]))

      // tombstones: drop deleted riders from the cache. `replaced_by` marks a
      // merge — local entry references to the old id are remapped on the next
      // download/upload round trip (the upload's ridermap/errors cover it).
      for (const tomb of deleted) {
        riderMap.delete(String(tomb.id))
      }

      for (const rider of changed) {
        riderMap.set(String(rider.id), rider)
      }

      const merged = Array.from(riderMap.values())
      this.saveCache({
        riders: merged,
        lastSyncTime: serverTime,
        lastFullSync: cache.lastFullSync,
      })
      progress?.(merged.length, merged.length)
      return merged
    } catch (error) {
      // 410: watermark older than tombstone retention — do a full load
      if (
        typeof error === 'object' &&
        error !== null &&
        (error as { response?: { status?: number } }).response?.status === 410
      ) {
        return this.loadAllRiders(progress)
      }
      console.error('Failed to load changed riders:', error)
      throw error
    }
  }

  /**
   * Get riders from cache (no API call)
   */
  static getFromCache(): Rider[] {
    return this.getCache().riders
  }

  /**
   * Get the last sync watermark (ISO 8601), for delta syncs
   */
  static getLastSyncTime(): string | null {
    return this.getCache().lastSyncTime
  }

  /**
   * Clear the cache
   */
  static clearCache(): void {
    window.localStorage.removeItem(CACHE_KEY)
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
