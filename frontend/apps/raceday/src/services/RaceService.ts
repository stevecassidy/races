/**
 * Race Service - handles race data fetching and caching.
 *
 * Races live under their club in v1 (`/api/v1/clubs/<slug>/races/`); the
 * legacy `select=` vocabulary maps onto the `date_after`/`date_before`
 * filters: `raceday` is the ±30-day window around today.
 */

import { AxiosResponse } from 'axios'
import { ApiRace, ApiRaceCourse, Club, Paginated, Race } from '../types/models'
import { getApiClient, stripOrigin } from '../utils/api'

const CATEGORY_DISPLAY: Record<string, string> = {
  '1': 'Category 1 Open and State Championships',
  '2': 'Category 2 Open/Masters Open/Junior Open',
  '3': 'Category 3 Club/Inter-Club',
  Junior: 'Junior Club',
  Rec: 'Recreational/Timed Rides',
}

const DISCIPLINE_DISPLAY: Record<string, string> = {
  r: 'Road',
  t: 'Track',
  cx: 'Cyclocross',
  mtb: 'MTB',
  bmx: 'BMX',
}

const LICENCE_DISPLAY: Record<string, string> = {
  'e.m': 'Elite Men',
  'e.w': 'Elite Women',
  'e.mw': 'Elite Men & Women',
  'm.mw': 'Masters Men & Women',
  'm.m': 'Masters Men',
  'm.w': 'Masters Women',
  'em.mw': 'Elite or Masters Men & Women',
  'em.m': 'Elite or Masters Men',
  'em.w': 'Elite or Masters Women',
  'j.mw': 'Junior',
  'k.mw': 'Kids',
  'p.mw': 'Para-cyclist Men & Women',
  'p.m': 'Para-cyclist Men',
  'p.w': 'Para-cyclist Women',
}

function toISODate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`
}

/** Map a v1 race onto the app shape, joining club slug and course name. */
export function toAppRace(
  apiRace: ApiRace,
  club: Club | undefined,
  course: ApiRaceCourse | undefined
): Race {
  const gradingList = Array.isArray(apiRace.grading)
    ? (apiRace.grading as unknown[]).map(String)
    : []
  return {
    id: apiRace.id,
    title: apiRace.title,
    date: apiRace.date,
    signontime: apiRace.signontime,
    starttime: apiRace.starttime,
    website: '',
    status: apiRace.status,
    description: apiRace.description ?? '',
    club: {
      name: club?.name ?? '',
      id: apiRace.club_id,
      slug: club?.slug ?? '',
    },
    location: {
      id: apiRace.location_id,
      name: course?.name ?? String(apiRace.location_id),
      shortname: course?.shortname ?? '',
      location: course?.location ?? '',
    },
    category: {
      key: String(apiRace.category),
      display:
        CATEGORY_DISPLAY[String(apiRace.category)] ?? String(apiRace.category),
    },
    discipline: {
      key: String(apiRace.discipline),
      display:
        DISCIPLINE_DISPLAY[String(apiRace.discipline)] ??
        String(apiRace.discipline),
    },
    licencereq: {
      key: String(apiRace.licencereq),
      display:
        LICENCE_DISPLAY[String(apiRace.licencereq)] ??
        String(apiRace.licencereq),
    },
    grading: gradingList.join(','),
  }
}

export class RaceService {
  private static racecourseCache: ApiRaceCourse[] | null = null

  /** Load the global racecourse catalogue (for joining location names). */
  static async loadRaceCourses(): Promise<ApiRaceCourse[]> {
    if (this.racecourseCache) return this.racecourseCache
    const api = getApiClient()
    const courses: ApiRaceCourse[] = []
    let url: string | null = '/api/v1/racecourses/?page_size=1000'
    while (url) {
      const response: AxiosResponse<Paginated<ApiRaceCourse>> =
        await api.get(url)
      courses.push(...response.data.results)
      url = response.data.next ? stripOrigin(response.data.next) : null
    }
    this.racecourseCache = courses
    return courses
  }

  static async loadRaces(
    clubSlug?: string,
    select: 'future' | 'recent' | 'raceday' | 'results' = 'raceday',
    club?: Club
  ): Promise<Race[]> {
    try {
      const api = getApiClient()
      const today = new Date()
      const params: Record<string, string> = {
        page_size: '1000',
        ordering: '-date',
      }

      if (select === 'future') {
        params.date_after = toISODate(today)
      } else if (select === 'recent') {
        params.date_before = toISODate(today)
      } else if (select === 'raceday') {
        const future = new Date(today)
        future.setDate(future.getDate() + 30)
        const past = new Date(today)
        past.setDate(past.getDate() - 30)
        params.date_after = toISODate(past)
        params.date_before = toISODate(future)
      }
      // select === 'results': no date window; the caller filters

      if (!clubSlug) {
        throw new Error(
          'loadRaces requires a club slug (v1 races are club-scoped)'
        )
      }

      const courses = await this.loadRaceCourses()
      const courseById = new Map(courses.map((c) => [c.id, c]))
      const clubsRaw = window.localStorage.getItem('clubs')
      const clubs: Club[] = clubsRaw ? (JSON.parse(clubsRaw) as Club[]) : []
      const clubObj = club ?? clubs.find((c) => c.slug === clubSlug)

      const races: Race[] = []
      // First request carries the filters; `next` links already include them
      let url: string | null =
        `/api/v1/clubs/${encodeURIComponent(clubSlug)}/races/`
      let firstPage = true
      while (url) {
        const response: AxiosResponse<Paginated<ApiRace>> = await api.get(
          url,
          firstPage ? { params } : undefined
        )
        firstPage = false
        races.push(
          ...response.data.results.map((r) =>
            toAppRace(r, clubObj, courseById.get(r.location_id))
          )
        )
        url = response.data.next ? stripOrigin(response.data.next) : null
      }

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
    return cached ? (JSON.parse(cached) as Race[]) : []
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
