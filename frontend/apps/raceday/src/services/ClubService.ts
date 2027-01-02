/**
 * Club Service - handles club data fetching and caching
 */

import type { ApiClub, Club } from '../types/models'
import { getAllPages } from '../utils/api'

function toAppClub(apiClub: ApiClub): Club {
  return {
    id: apiClub.id,
    name: apiClub.name,
    slug: apiClub.slug,
    website: apiClub.website,
  }
}

export class ClubService {
  static async loadClubs(): Promise<Club[]> {
    try {
      const apiClubs = await getAllPages<ApiClub>('/api/v1/clubs/', {
        query: { page_size: 1000 },
      })
      const clubs = apiClubs.map(toAppClub)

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
    return cached ? (JSON.parse(cached) as Club[]) : []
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
    return searchList.find((c) => c.id === id)
  }
}
