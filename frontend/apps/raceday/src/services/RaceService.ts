/**
 * Race Service - handles race data fetching and caching
 */

import { Race } from '../types/models'
import { getApiClient } from '../utils/api'

export class RaceService {
  static async loadRaces(
    clubSlug?: string,
    select: 'future' | 'recent' | 'raceday' | 'results' = 'raceday'
  ): Promise<Race[]> {
    try {
      const api = getApiClient()
      const params: Record<string, string> = { select }

      if (clubSlug) {
        params.club = clubSlug
      }

      const response = await api.get<Race[]>('/api/races/', { params })
      const races = response.data

      // Cache to localStorage
      const cacheKey = this.getCacheKey(clubSlug, select)
      window.localStorage.setItem(cacheKey, JSON.stringify(races))

      return races
    } catch (error) {
      console.error('Failed to load races:', error)
      throw error
    }
  }

  static getFromCache(
    clubSlug?: string,
    select: 'future' | 'recent' | 'raceday' | 'results' = 'raceday'
  ): Race[] {
    const cacheKey = this.getCacheKey(clubSlug, select)
    const cached = window.localStorage.getItem(cacheKey)
    return cached ? JSON.parse(cached) : []
  }

  static clearCache(
    clubSlug?: string,
    select: 'future' | 'recent' | 'raceday' | 'results' = 'raceday'
  ): void {
    const cacheKey = this.getCacheKey(clubSlug, select)
    window.localStorage.removeItem(cacheKey)
  }

  private static getCacheKey(
    clubSlug?: string,
    select: 'future' | 'recent' | 'raceday' | 'results' = 'raceday'
  ): string {
    if (clubSlug) {
      return `races_${clubSlug}_${select}`
    }
    return `races_${select}`
  }

  static sortByDate(races: Race[], ascending = true): Race[] {
    const sorted = [...races].sort((a, b) => {
      const dateA = new Date(a.date).getTime()
      const dateB = new Date(b.date).getTime()
      return ascending ? dateA - dateB : dateB - dateA
    })
    return sorted
  }

  static filterUpcoming(races: Race[]): Race[] {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return races
      .filter((race) => new Date(race.date) >= today)
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
  }

  static filterPast(races: Race[]): Race[] {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return races
      .filter((race) => new Date(race.date) < today)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
  }

  static findById(id: number, races?: Race[]): Race | undefined {
    const searchList = races || this.getFromCache()
    return searchList.find((r) => r.id === id)
  }
}
