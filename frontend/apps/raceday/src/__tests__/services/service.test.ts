/**
 * Service tests - ClubService, RaceService, RiderService, EntryService against
 * the v1 API shapes (generated client types, openapi-fetch call shapes).
 *
 * The transport module is mocked at the seams the services use:
 * getApi() (single typed calls), getAllPages() (paginated lists) and
 * getPage() (the sync feed loop); parseNextPage and ApiError stay real.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RaceService } from '../../services/RaceService'
import { ClubService } from '../../services/ClubService'
import { RiderService } from '../../services/RiderService'
import { EntryService } from '../../services/EntryService'
import type {
  ApiClub,
  ApiRace,
  ApiRaceCourse,
  ApiRiderSyncPage,
  ApiResultUploadResponse,
} from '../../types/models'
import { ApiError } from '../../utils/api'

let mockGet = vi.fn()
let mockPost = vi.fn()
let mockGetAllPages = vi.fn()
let mockGetPage = vi.fn()

vi.mock('../../utils/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/api')>()
  return {
    ...actual,
    getApi: () => ({ GET: mockGet, POST: mockPost }),
    getAllPages: (...args: unknown[]) => mockGetAllPages(...args),
    getPage: (...args: unknown[]) => mockGetPage(...args),
  }
})

const apiClubs: ApiClub[] = [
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
] as unknown as ApiClub[]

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
    mockGet = vi.fn()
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
    mockPost.mockResolvedValueOnce({
      data: response,
      response: { status: 200 },
    })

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
      '/api/v1/clubs/{club_slug}/races/{race_pk}/results/upload/',
      {
        params: { path: { club_slug: 'WaratahMastersCC', race_pk: 3637 } },
        body: expect.objectContaining({ entries: expect.any(Array) }),
      }
    )
    expect(result).toEqual(response)
    expect(result.errors[0].code).toBe('unknown_club')
  })

  it('downloads entries from the club-prefixed entries endpoint', async () => {
    mockGet.mockResolvedValueOnce({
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
      response: { status: 200 },
    })

    const download = await EntryService.downloadEntries(
      'WaratahMastersCC',
      3637
    )

    expect(mockGet).toHaveBeenCalledWith(
      '/api/v1/clubs/{club_slug}/races/{race_pk}/entries/',
      { params: { path: { club_slug: 'WaratahMastersCC', race_pk: 3637 } } }
    )
    expect(download.entries[0].rider_id).toBe(101)
    expect(download.results_count).toBe(1)
  })

  it('throws ApiError with the status on a non-2xx response', async () => {
    mockGet.mockResolvedValueOnce({
      error: { detail: 'Not found.' },
      response: { status: 404 },
    })
    await expect(
      EntryService.downloadEntries('WaratahMastersCC', 999)
    ).rejects.toMatchObject({ status: 404 })
  })
})

describe('ClubService', () => {
  beforeEach(() => {
    mockGetAllPages = vi.fn()
    window.localStorage.clear()
  })

  it('loads clubs from the v1 catalogue and caches them', async () => {
    mockGetAllPages.mockResolvedValueOnce(apiClubs)

    const clubs = await ClubService.loadClubs()

    expect(mockGetAllPages).toHaveBeenCalledWith('/api/v1/clubs/', {
      query: { page_size: 1000 },
    })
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

  it('propagates API errors', async () => {
    mockGetAllPages.mockRejectedValueOnce(new ApiError(401, { detail: 'no' }))
    await expect(ClubService.loadClubs()).rejects.toBeTruthy()
  })
})

describe('RaceService', () => {
  beforeEach(() => {
    mockGetAllPages = vi.fn()
    window.localStorage.clear()
    // reset the racecourse cache between tests
    ;(RaceService as unknown as { racecourseCache: unknown }).racecourseCache =
      null
  })

  it('loads club-scoped races with the raceday date window and maps to the app shape', async () => {
    mockGetAllPages.mockImplementation((path: string): Promise<unknown[]> => {
      if (path === '/api/v1/racecourses/') return Promise.resolve(courses)
      return Promise.resolve([apiRace])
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

    expect(mockGetAllPages).toHaveBeenCalledWith(
      '/api/v1/clubs/{club_slug}/races/',
      {
        path: { club_slug: 'WaratahMastersCC' },
        query: expect.objectContaining({
          date_after: expect.any(String),
          date_before: expect.any(String),
          ordering: '-date',
          page_size: 1000,
        }),
      }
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
    mockGetAllPages.mockRejectedValueOnce(new ApiError(401, { detail: 'no' }))
    await expect(RaceService.loadRaces('WaratahMastersCC')).rejects.toBeTruthy()
  })
})

describe('RiderService', () => {
  beforeEach(() => {
    mockGetPage = vi.fn()
    window.localStorage.clear()
  })

  it('full load uses the sync feed and stores the server_time watermark', async () => {
    mockGetPage.mockResolvedValueOnce(syncPage)

    const riders = await RiderService.loadChangedRiders(null)

    expect(mockGetPage).toHaveBeenCalledWith('/api/v1/riders/sync/', {
      query: { page_size: 1000 },
    })
    expect(riders).toHaveLength(1)
    expect(riders[0].clubslug).toBe('WaratahMastersCC')
    expect(riders[0].grades.WaratahMastersCC).toBe('E')
    expect(riders[0].member_category).toBe('Race')
    expect(riders[0].member_date).toBe('2026-12-31')
    expect(RiderService.getLastSyncTime()).toBe('2026-08-29T10:00:00Z')
  })

  it('follows cursor next links on the sync feed', async () => {
    mockGetPage
      .mockResolvedValueOnce({
        ...syncPage,
        next: 'https://test.cabici.net/api/v1/riders/sync/?cursor=abc',
      })
      .mockResolvedValueOnce({
        ...syncPage,
        server_time: '2026-08-29T11:00:00Z',
        next: null,
        results: [],
        deleted: [],
      })

    await RiderService.loadChangedRiders(null)

    expect(mockGetPage).toHaveBeenNthCalledWith(2, '/api/v1/riders/sync/', {
      query: { cursor: 'abc' },
    })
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

    mockGetPage.mockResolvedValueOnce(syncPage)

    const riders = await RiderService.loadChangedRiders('2026-08-29T09:00:00Z')

    expect(mockGetPage).toHaveBeenCalledWith('/api/v1/riders/sync/', {
      query: { page_size: 1000, updated_after: '2026-08-29T09:00:00Z' },
    })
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

    mockGetPage.mockResolvedValueOnce({
      server_time: '2026-08-29T10:00:00Z',
      next: null,
      results: [],
      deleted: [{ id: 1, replaced_by: 2, deleted_at: '2026-08-29T10:00:00Z' }],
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
    mockGetPage
      .mockRejectedValueOnce(new ApiError(410, { detail: 'gone' }))
      .mockResolvedValueOnce(syncPage)

    const riders = await RiderService.loadChangedRiders('2020-01-01T00:00:00Z')

    expect(mockGetPage).toHaveBeenNthCalledWith(1, '/api/v1/riders/sync/', {
      query: { page_size: 1000, updated_after: '2020-01-01T00:00:00Z' },
    })
    expect(mockGetPage).toHaveBeenNthCalledWith(2, '/api/v1/riders/sync/', {
      query: { page_size: 1000 },
    })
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
