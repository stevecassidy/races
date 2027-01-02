/**
 * Tests for the v1 auth transport (utils/api) and helper functions.
 *
 * Auth state is not persisted to localStorage any more: the access token is
 * in memory and the refresh token is an httpOnly cookie (checklist 2.3).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  ApiError,
  getAccessToken,
  getAllPages,
  parseNextPage,
  setAccessToken,
  stripOrigin,
  getCsrfToken,
} from '../utils/api'
import { localStorage as storageUtil } from '../utils/storage'
import { isFinancial, usualGrade, generateTempRiderId } from '../utils/helpers'
import { Rider } from '../types/models'

describe('auth transport (v1 JWT)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    setAccessToken(null)
  })

  it('holds the access token in memory only', () => {
    expect(getAccessToken()).toBeNull()
    setAccessToken('abc123')
    expect(getAccessToken()).toBe('abc123')
    // nothing written to localStorage
    expect(window.localStorage.length).toBe(0)
  })

  it('reads the csrftoken cookie for CSRF-protected writes', () => {
    expect(getCsrfToken()).toBeNull()
    document.cookie = 'csrftoken=test-csrf-token'
    expect(getCsrfToken()).toBe('test-csrf-token')
    document.cookie = 'csrftoken=; expires=Thu, 01 Jan 1970 00:00:00 GMT'
  })

  it('stripOrigin reduces absolute next links to paths', () => {
    expect(
      stripOrigin('https://api.example.com/api/v1/riders/sync/?cursor=abc')
    ).toBe('/api/v1/riders/sync/?cursor=abc')
    expect(stripOrigin('/api/v1/clubs/')).toBe('/api/v1/clubs/')
  })
})

describe('pagination helpers (openapi-fetch)', () => {
  it('parseNextPage splits an absolute next link into schema path + query', () => {
    expect(
      parseNextPage(
        'https://api.example.com/api/v1/clubs/?page=2&page_size=1000'
      )
    ).toEqual({
      path: '/api/v1/clubs/',
      query: { page: '2', page_size: '1000' },
    })
  })

  it('getAllPages follows next links until exhausted', async () => {
    const calls: unknown[][] = []
    const fakeApi = {
      GET: vi.fn(
        async (path: string, init?: { params?: { query?: object } }) => {
          calls.push([path, init])
          if (calls.length === 1) {
            return {
              data: {
                count: 2,
                next: 'https://x.test/api/v1/clubs/?page=2',
                previous: null,
                results: [{ id: 1 }],
              },
              response: { status: 200 },
            }
          }
          return {
            data: {
              count: 2,
              next: null,
              previous: null,
              results: [{ id: 2 }],
            },
            response: { status: 200 },
          }
        }
      ),
    }

    const all = await getAllPages<{ id: number }>(
      '/api/v1/clubs/',
      { query: { page_size: 1000 } },
      fakeApi as never
    )

    expect(all).toEqual([{ id: 1 }, { id: 2 }])
    expect(calls[0]).toEqual([
      '/api/v1/clubs/',
      { params: { query: { page_size: 1000 } } },
    ])
    expect(calls[1]).toEqual([
      '/api/v1/clubs/',
      { params: { query: { page: '2' } } },
    ])
  })

  it('getAllPages throws ApiError carrying the status on a non-2xx page', async () => {
    const fakeApi = {
      GET: vi.fn(async () => ({
        error: { detail: 'Authentication credentials were not provided.' },
        response: { status: 401 },
      })),
    }

    await expect(
      getAllPages('/api/v1/clubs/', {}, fakeApi as never)
    ).rejects.toMatchObject({ status: 401 })
    await expect(
      getAllPages('/api/v1/clubs/', {}, fakeApi as never)
    ).rejects.toBeInstanceOf(ApiError)
  })
})

describe('offline storage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('stores and retrieves races', () => {
    const mockRaces = [
      {
        id: 1,
        title: 'Race 1',
        date: '2026-02-01',
        location: {
          id: 1,
          name: 'Location 1',
          shortname: 'L1',
          location: 'City',
        },
        club: { name: 'Club 1', id: 1, slug: 'club1' },
        signontime: '09:00',
        starttime: '10:00',
        website: '',
        status: 'p',
        description: '',
        discipline: { key: 'r', display: 'Road' },
        category: { key: '3', display: 'Category 3 Club/Inter-Club' },
        licencereq: { key: 'em.mw', display: 'Elite or Masters Men & Women' },
        grading: 'A,B',
      },
    ]

    storageUtil.races.set(mockRaces)
    const retrieved = storageUtil.races.get()

    expect(retrieved).toEqual(mockRaces)
    expect(retrieved?.[0].id).toBe(1)
  })
})

describe('Helper Functions', () => {
  it('should check if rider is financial', () => {
    const today = new Date()
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)
    const yesterday = new Date(today)
    yesterday.setDate(yesterday.getDate() - 1)

    const financialRider: Rider = {
      id: 1,
      licenceno: '123',
      classification: 'A',
      member_date: tomorrow.toISOString().split('T')[0],
      grades: {},
    }

    const nonFinancialRider: Rider = {
      id: 2,
      licenceno: '456',
      classification: 'B',
      member_date: yesterday.toISOString().split('T')[0],
      grades: {},
    }

    expect(isFinancial(financialRider)).toBe(true)
    expect(isFinancial(nonFinancialRider)).toBe(false)
  })

  it('should get usual grade for rider', () => {
    const rider: Rider = {
      id: 3,
      licenceno: '123',
      classification: 'A',
      member_date: '2026-12-31',
      grades: { ABC: 'A', XYZ: 'B', DEF: 'C' },
    }

    expect(usualGrade(rider, 'ABC')).toBe('A')
    expect(usualGrade(rider, 'XYZ')).toBe('B')
    expect(usualGrade(rider, 'UNKNOWN')).toBe('unknown')
  })

  it('should generate temporary rider IDs', () => {
    const id1 = generateTempRiderId()
    const id2 = generateTempRiderId()

    expect(id1).toMatch(/^ID\d{6,7}$/)
    expect(id2).toMatch(/^ID\d{6,7}$/)
    expect(id1).not.toBe(id2)
  })
})
