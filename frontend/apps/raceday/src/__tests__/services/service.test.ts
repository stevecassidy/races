/**
 * Service tests - RaceService, RiderService, ClubService
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RaceService } from '../../services/RaceService'
import { ClubService } from '../../services/ClubService'
import { RiderService } from '../../services/RiderService'
import { EntryService } from '../../services/EntryService'
import { UploadPayload } from '../../types/models'
import racesFixture from '../fixtures/races.json'
import clubsFixture from '../fixtures/clubs.json'
import ridersPage1 from '../fixtures/riders-page-1.json'
import ridersPage2 from '../fixtures/riders-page-2.json'
import ridersChanged from '../fixtures/riders-changed.json'

let mockGet = vi.fn()
let mockPost = vi.fn()

vi.mock('../../utils/api', () => ({
  getApiClient: () => ({
    defaults: { baseURL: 'https://test.cabici.net' },
    get: mockGet,
    post: mockPost,
  }),
}))

describe('EntryService', () => {
  beforeEach(() => {
    mockPost = vi.fn()
  })

  it('returns the ridermap from a successful upload response', async () => {
    mockPost.mockResolvedValueOnce({
      data: {
        message: 'race results uploaded',
        errors: [],
        ridermap: { ID5877225: 16567 },
      },
    })

    const payload: UploadPayload = { race: 1, entries: [], riders: [] }

    await expect(EntryService.uploadEntries(payload)).resolves.toEqual({
      ID5877225: 16567,
    })
  })

  it('supports the legacy mapping response field', async () => {
    mockPost.mockResolvedValueOnce({
      data: { mapping: { ID5877225: '16567' } },
    })

    const payload: UploadPayload = { race: 1, entries: [], riders: [] }

    await expect(EntryService.uploadEntries(payload)).resolves.toEqual({
      ID5877225: '16567',
    })
  })
})

describe('RaceService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
  })

  it('loads races with select=raceday and caches by club', async () => {
    mockGet.mockResolvedValueOnce({ data: racesFixture })

    const races = await RaceService.loadRaces('WaratahMastersCC')

    expect(races).toHaveLength(1)
    expect(mockGet).toHaveBeenCalledWith('/api/races/', {
      params: { club: 'WaratahMastersCC', select: 'raceday' },
    })

    const cached = RaceService.getFromCache('WaratahMastersCC', 'raceday')
    expect(cached).toHaveLength(1)
  })

  it('propagates API errors', async () => {
    mockGet.mockRejectedValueOnce({
      response: {
        status: 401,
        data: { detail: 'Authentication credentials were not provided.' },
      },
    })

    await expect(RaceService.loadRaces('WaratahMastersCC')).rejects.toBeTruthy()
  })
})

describe('ClubService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
  })

  it('loads clubs and caches them', async () => {
    mockGet.mockResolvedValueOnce({ data: clubsFixture })

    const clubs = await ClubService.loadClubs()

    expect(clubs).toHaveLength(2)
    expect(mockGet).toHaveBeenCalledWith('/api/clubs/')

    const cached = ClubService.getFromCache()
    expect(cached).toHaveLength(2)
  })

  it('returns empty array for empty response', async () => {
    mockGet.mockResolvedValueOnce({ data: [] })

    const clubs = await ClubService.loadClubs()

    expect(clubs).toHaveLength(0)
    expect(ClubService.getFromCache()).toHaveLength(0)
  })

  it('propagates API errors', async () => {
    mockGet.mockRejectedValueOnce({
      response: {
        status: 500,
        data: { detail: 'Server error' },
      },
    })

    await expect(ClubService.loadClubs()).rejects.toBeTruthy()
  })
})

describe('RiderService', () => {
  beforeEach(() => {
    mockGet = vi.fn()
    window.localStorage.clear()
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

    const riders = RiderService.remapRiderIds([tempRider], {
      ID5877225: 16567,
    })

    expect(riders).toEqual([{ ...tempRider, id: 16567 }])
  })

  it('performs full rider load with pagination when no cache', async () => {
    mockGet.mockImplementation((url: string) => {
      if (url.includes('page=2')) {
        return Promise.resolve({ data: ridersPage2 })
      }
      return Promise.resolve({ data: ridersPage1 })
    })

    const riders = await RiderService.loadChangedRiders(null)

    expect(riders).toHaveLength(3)
    expect(mockGet).toHaveBeenCalledWith('/api/riders/')
    expect(mockGet).toHaveBeenCalledWith('/api/riders/?page=2')

    const cached = RiderService.getFromCache()
    expect(cached).toHaveLength(3)
  })

  it('performs incremental rider update and merges results', async () => {
    const initialCache = {
      riders: [
        {
          id: 17425,
          first_name: 'Joseph',
          last_name: 'Cruz',
          club: 'Unknown Club',
          clubslug: 'Unknown',
          licenceno: '507055',
          classification: 'M7',
          member_category: 'race',
          member_date: '2022-12-31',
          grades: { WaratahMastersCC: 'E' },
          gender: 'M',
          emergencyphone: '',
          emergencyname: '',
          updated: '2022-11-26T23:13:14.607771+02:00',
        },
      ],
      lastSyncTime: 1700000000,
      lastFullSync: new Date().toISOString(),
    }

    window.localStorage.setItem('riderCache', JSON.stringify(initialCache))

    mockGet.mockResolvedValueOnce({ data: ridersChanged })

    const riders = await RiderService.loadChangedRiders(1700000000)

    expect(mockGet).toHaveBeenCalledWith('/api/riders/?changed=1700000000')
    expect(riders).toHaveLength(1)
    expect(riders[0].member_date).toBe('2025-12-31')
    expect(riders[0].grades.WaratahMastersCC).toBe('D')
  })

  it('propagates API errors with unauthorized response', async () => {
    mockGet.mockRejectedValueOnce({
      response: {
        status: 401,
        data: { detail: 'Authentication credentials were not provided.' },
      },
    })

    await expect(
      RiderService.loadChangedRiders(1700000000)
    ).rejects.toBeTruthy()
  })

  it('handles empty changed response and keeps cache', async () => {
    const initialCache = {
      riders: [
        {
          id: 17425,
          first_name: 'Joseph',
          last_name: 'Cruz',
          club: 'Unknown Club',
          clubslug: 'Unknown',
          licenceno: '507055',
          classification: 'M7',
          member_category: 'race',
          member_date: '2022-12-31',
          grades: { WaratahMastersCC: 'E' },
          gender: 'M',
          emergencyphone: '',
          emergencyname: '',
          updated: '2022-11-26T23:13:14.607771+02:00',
        },
      ],
      lastSyncTime: 1700000000,
      lastFullSync: new Date().toISOString(),
    }

    window.localStorage.setItem('riderCache', JSON.stringify(initialCache))

    mockGet.mockResolvedValueOnce({
      data: { count: 0, next: null, previous: null, results: [] },
    })

    const riders = await RiderService.loadChangedRiders(1700000000)

    expect(riders).toHaveLength(1)
    expect(riders[0].id).toBe(17425)
  })
})
