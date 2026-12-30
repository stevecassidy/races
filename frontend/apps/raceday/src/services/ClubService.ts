/**
 * Club Service - handles club data fetching and caching
 */

import { Club } from '../types/models'
import { getApiClient } from '../utils/api'

export class ClubService {
  static async loadClubs(): Promise<Club[]> {
    try {
      const api = getApiClient()
      const response = await api.get<Club[]>('/api/clubs/')
      const clubs = response.data

      // Cache to localStorage
      window.localStorage.setItem('clubs', JSON.stringify(clubs))

      return clubs
    } catch (error) {
      console.error('Failed to load clubs:', error)
      throw error
    }
  }

  static getFromCache(): Club[] {
    const cached = window.localStorage.getItem('clubs')
    return cached ? JSON.parse(cached) : []
  }

  static clearCache(): void {
    window.localStorage.removeItem('clubs')
  }

  static findBySlug(slug: string, clubs?: Club[]): Club | undefined {
    const searchList = clubs || this.getFromCache()
    return searchList.find((c) => c.slug === slug)
  }

  static findById(id: number, clubs?: Club[]): Club | undefined {
    const searchList = clubs || this.getFromCache()
    return searchList.find((c) => c.url.includes(`/clubs/${id}/`))
  }
}
