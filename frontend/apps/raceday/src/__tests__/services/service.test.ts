/**
 * Service tests - ClubService, RaceService, RiderService, EntryService against
 * the v1 API shapes (generated client types).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RaceService } from '../../services/RaceService'
import { ClubService } from '../../services/ClubService'
import { RiderService } from '../../services/RiderService'
import { EntryService } from '../../services/EntryService'
import {
  ApiClub,
  ApiRace,
  ApiRaceCourse,
  ApiRiderSyncPage,
  ApiResultUploadResponse,
  Paginated,
} from '../../types/models'

let mockGet = vi.fn()
let mockPost = vi.fn()

vi.mock('../../utils/api', () => ({
  getApiClient: () => ({
    defaults: { baseURL: 'https://test.cabici.net' },
    get: mockGet,
    post: mockPost,
  }),
  // keep the real stripOrigin: the sync feed returns absolute next links
  stripOrigin: (url: string) => {
    if (!/^https?:\/\//i.test(url)) return url
    const parsed = new URL(url)
    return parsed.pathname + parsed.search
  },
}))

const clubsPage = {
  count: 2,
  next: null,
  previous: null,
  results: [
    {
      id: 62,
      name: 'Waratah Masters CC',
      slug: 'WaratahMastersCC',
      website: 'https://w.org/',
      contact: '',
      manage_races: true,
      manage_members: true,
      manage_results: true,
    },
    {
      id: 63,
      name: 'ADF Cycling',
      slug: 'ADFCycling',
      website: 'https://a.org/',
      contact: '',
      manage_races: false,
      manage_members: false,
      manage_results: false,
    },
  ],
} as unknown as Paginated<ApiClub>

const courses: ApiRaceCourse[] = [
  {
    id: 4,
    name: 'Lansdowne Park',
    shortname: 'Lansdowne',
    location: '-33.89,150.97',
  } as ApiRaceCourse,
]

const apiRace: ApiRace = {
  id: 3637,
  title: 'Graded Crit',
  date: '2026-08-29',
  signontime: '06:30:00',
  starttime: '07:00:00',
  status: 'p',
  club_id: 62,
  location_id: 4,
  category: '3',
  discipline: 'r',
  licencereq: 'em.mw',
  grading: ['A', 'B'],
  description: '',
} as unknown as ApiRace

const racesPage: Paginated<ApiRace> = {
  count: 1,
  next: null,
  previous: null,
  results: [apiRace],
}

const syncPage: ApiRiderSyncPage = {
  server_time: '2026-08-29T10:00:00Z',
  next: null,
  results: [
    {
      id: 17425,
      first_name: 'Joseph',
      last_name: 'Cruz',
      club_slug: 'WaratahMastersCC',
      licenceno: '507055',
      gender: 'M',
      year_of_birth: 1990,
      grades: { WaratahMastersCC: 'E' },
      membership: {
        club_slug: 'WaratahMastersCC',
        category: 'Race',
        date: '2026-12-31',
        allows_racing: true,
        source: 'raceday',
        last_validated: null,
      },
      updated: '2026-08-29T09:00:00Z',
    },
  ],
  deleted: [],
}

describe('EntryService (v1 race-day contract)', () => {
  beforeEach(() => {
    mockPost = vi.fn()
  })

  it('uploads to the club-prefixed upload endpoint and returns the full response (D4: errors surfaced)', async () => {
    const response: ApiResultUploadResponse = {
      ridermap: { ID5877225: 16567 },
      created: 1,
      deleted: 0,
      results_count: 2,
      results_uploaded_at: '2026-08-29T10:05:00Z',
      errors: [
        { code: 'unknown_club', message: "Unknown club 'X'", ref: 'ID5877225' },
      ],
    }
    mockPost.mockResolvedValueOnce({ data: response })

    const result = await EntryService.uploadEntries('WaratahMastersCC', 3637, {
      newriders: [],
      updatedriders: [],
      entries: [
        {
          rider: '101',
          grade: 'A',
          number: 11,
          place: 1,
          dnf: false,
          grade_change: false,
        },
      ],
    })

    expect(mockPost).toHaveBeenCalledWith(
      '/api/v1/clubs/WaratahMastersCC/races/3637/results/upload/',
      expect.objectContaining({ entries: expect.any(Array) })
    )
    expect(result).toEqual(response)
    expect(result.errors[0].code).toBe('unknown_club')
  })

  it('downloads entries from the club-prefixed entries endpoint', async () => {
    mockGet = vi.fn().mockResolvedValueOnce({
      data: {
        race_id: 3637,
        results_count: 1,
        results_uploaded_at: '2026-08-29T09:30:00Z',
        entries: [
          {
            rider_id: 101,
            rider_name: 'Alice Able',
            club_slug: 'WaratahMastersCC',
            grade: 'A',
            usual_grade: 'A',
            grade_change: false,
            number: 11,
            place: 1,
            dnf: false,
          },
        ],
      },
    })

    const download = await EntryService.downloadEntries(
      'WaratahMastersCC',
      3637
    )

    expect(mockGet).toHaveBeenCalledWith(
      '/api/v1/clubs/WaratahMastersCC/races/3637/entries/'
    )
    expect(download.entries[0].rider_id).toBe(101)
    expect(download.results_count).toBe(1)
  })
})

describe('ClubService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
  })

  it('loads clubs from the v1 paginated envelope and caches them', async () => {
    mockGet.mockResolvedValueOnce({ data: clubsPage })

    const clubs = await ClubService.loadClubs()

    expect(mockGet).toHaveBeenCalledWith('/api/v1/clubs/?page_size=1000')
    expect(clubs).toHaveLength(2)
    expect(clubs[0]).toEqual({
      id: 62,
      name: 'Waratah Masters CC',
      slug: 'WaratahMastersCC',
      website: 'https://w.org/',
    })
    expect(ClubService.getFromCache()).toHaveLength(2)
    expect(ClubService.findById(63)?.slug).toBe('ADFCycling')
  })

  it('follows absolute next links across pages', async () => {
    mockGet
      .mockResolvedValueOnce({
        data: {
          ...clubsPage,
          count: 3,
          next: 'https://test.cabici.net/api/v1/clubs/?page=2',
        },
      })
      .mockResolvedValueOnce({
        data: {
          count: 3,
          next: null,
          previous: null,
          results: [
            {
              id: 64,
              name: 'KAT',
              slug: 'KAT',
              website: '',
              contact: '',
              manage_races: false,
              manage_members: false,
              manage_results: false,
            },
          ],
        },
      })

    const clubs = await ClubService.loadClubs()

    expect(mockGet).toHaveBeenNthCalledWith(2, '/api/v1/clubs/?page=2')
    expect(clubs).toHaveLength(3)
  })

  it('propagates API errors', async () => {
    mockGet.mockRejectedValueOnce({
      response: { status: 401, data: { detail: 'no' } },
    })
    await expect(ClubService.loadClubs()).rejects.toBeTruthy()
  })
})

describe('RaceService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
    // reset the racecourse cache between tests
    ;(RaceService as unknown as { racecourseCache: unknown }).racecourseCache =
      null
  })

  it('loads club-scoped races with the raceday date window and maps to the app shape', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.startsWith('/api/v1/racecourses/')) {
        return Promise.resolve({
          data: { count: 1, next: null, previous: null, results: courses },
        })
      }
      return Promise.resolve({ data: racesPage })
    })
    window.localStorage.setItem(
      'clubs',
      JSON.stringify([
        {
          id: 62,
          name: 'Waratah Masters CC',
          slug: 'WaratahMastersCC',
          website: '',
        },
      ])
    )

    const races = await RaceService.loadRaces('WaratahMastersCC')

    expect(mockGet).toHaveBeenCalledWith(
      '/api/v1/clubs/WaratahMastersCC/races/',
      expect.objectContaining({
        params: expect.objectContaining({
          date_after: expect.any(String),
          date_before: expect.any(String),
          ordering: '-date',
        }),
      })
    )
    expect(races).toHaveLength(1)
    expect(races[0].club.slug).toBe('WaratahMastersCC')
    expect(races[0].location.name).toBe('Lansdowne Park')
    expect(races[0].grading).toBe('A,B')
    expect(races[0].category.display).toBe('Category 3 Club/Inter-Club')
    expect(
      RaceService.getFromCache('WaratahMastersCC', 'raceday')
    ).toHaveLength(1)
  })

  it('propagates API errors', async () => {
    mockGet.mockRejectedValueOnce({
      response: { status: 401, data: { detail: 'no' } },
    })
    await expect(RaceService.loadRaces('WaratahMastersCC')).rejects.toBeTruthy()
  })
})

describe('RiderService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
  })

  it('full load uses the sync feed and stores the server_time watermark', async () => {
    mockGet.mockResolvedValueOnce({ data: syncPage })

    const riders = await RiderService.loadChangedRiders(null)

    expect(mockGet).toHaveBeenCalledWith('/api/v1/riders/sync/?page_size=1000')
    expect(riders).toHaveLength(1)
    expect(riders[0].clubslug).toBe('WaratahMastersCC')
    expect(riders[0].grades.WaratahMastersCC).toBe('E')
    expect(riders[0].member_category).toBe('Race')
    expect(riders[0].member_date).toBe('2026-12-31')
    expect(RiderService.getLastSyncTime()).toBe('2026-08-29T10:00:00Z')
  })

  it('follows cursor next links on the sync feed', async () => {
    mockGet
      .mockResolvedValueOnce({
        data: {
          ...syncPage,
          next: 'https://test.cabici.net/api/v1/riders/sync/?cursor=abc',
        },
      })
      .mockResolvedValueOnce({
        data: {
          ...syncPage,
          server_time: '2026-08-29T11:00:00Z',
          next: null,
          results: [],
          deleted: [],
        },
      })

    await RiderService.loadChangedRiders(null)

    expect(mockGet).toHaveBeenNthCalledWith(
      2,
      '/api/v1/riders/sync/?cursor=abc'
    )
    expect(RiderService.getLastSyncTime()).toBe('2026-08-29T11:00:00Z')
  })

  it('delta sync sends updated_after and merges with the cache', async () => {
    window.localStorage.setItem(
      'riderCache',
      JSON.stringify({
        riders: [
          {
            id: 17425,
            first_name: 'Joseph',
            last_name: 'Cruz',
            clubslug: 'WaratahMastersCC',
            licenceno: '507055',
            classification: '',
            member_category: 'Ride',
            member_date: '2022-12-31',
            grades: { WaratahMastersCC: 'F' },
          },
        ],
        lastSyncTime: '2026-08-29T09:00:00Z',
        lastFullSync: '2026-08-29T09:00:00Z',
      })
    )

    mockGet.mockResolvedValueOnce({ data: syncPage })

    const riders = await RiderService.loadChangedRiders('2026-08-29T09:00:00Z')

    expect(mockGet).toHaveBeenCalledWith(
      '/api/v1/riders/sync/?page_size=1000&updated_after=2026-08-29T09%3A00%3A00Z'
    )
    expect(riders).toHaveLength(1)
    expect(riders[0].grades.WaratahMastersCC).toBe('E')
    expect(riders[0].member_date).toBe('2026-12-31')
  })

  it('applies tombstones from a delta sync', async () => {
    window.localStorage.setItem(
      'riderCache',
      JSON.stringify({
        riders: [
          { id: 1, licenceno: 'L1', classification: '', grades: {} },
          { id: 2, licenceno: 'L2', classification: '', grades: {} },
        ],
        lastSyncTime: '2026-08-29T09:00:00Z',
        lastFullSync: null,
      })
    )

    mockGet.mockResolvedValueOnce({
      data: {
        server_time: '2026-08-29T10:00:00Z',
        next: null,
        results: [],
        deleted: [
          { id: 1, replaced_by: 2, deleted_at: '2026-08-29T10:00:00Z' },
        ],
      },
    })

    const riders = await RiderService.loadChangedRiders('2026-08-29T09:00:00Z')

    expect(riders.map((r) => r.id)).toEqual([2])
  })

  it('falls back to a full load on 410 (watermark past retention)', async () => {
    window.localStorage.setItem(
      'riderCache',
      JSON.stringify({
        riders: [{ id: 1, licenceno: 'L1', classification: '', grades: {} }],
        lastSyncTime: '2020-01-01T00:00:00Z',
        lastFullSync: null,
      })
    )
    mockGet
      .mockRejectedValueOnce({ response: { status: 410 } })
      .mockResolvedValueOnce({ data: syncPage })

    const riders = await RiderService.loadChangedRiders('2020-01-01T00:00:00Z')

    expect(mockGet).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('updated_after=2020-01-01')
    )
    expect(mockGet).toHaveBeenNthCalledWith(
      2,
      '/api/v1/riders/sync/?page_size=1000'
    )
    expect(riders).toHaveLength(1)
  })

  it('remaps a temporary rider ID in the rider cache', () => {
    const tempRider = {
      id: 'ID5877225',
      first_name: 'New',
      last_name: 'Rider',
      licenceno: 'LICNEW',
      classification: 'unknown',
      grades: {},
    }

    const riders = RiderService.remapRiderIds([tempRider], { ID5877225: 16567 })

    expect(riders).toEqual([{ ...tempRider, id: 16567 }])
  })
})
