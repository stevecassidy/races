/**
 * Tests for AuthContext - login/logout/session restoration
 */

import { describe, it, expect, beforeEach } from 'vitest'
import { localStorage as storageUtil } from '../utils/storage'
import { isFinancial, usualGrade, generateTempRiderId } from '../utils/helpers'
import { Rider } from '../types/models'

describe('AuthContext and Storage', () => {
  beforeEach(() => {
    // Clear localStorage before each test
    window.localStorage.clear()
  })

  it('should store and retrieve user from localStorage', () => {
    const mockUser = {
      token: 'test-token-123',
      first_name: 'John',
      last_name: 'Doe',
      email: 'john@example.com',
      club: 'ABC',
      official: true,
    }

    storageUtil.user.set(mockUser)
    const retrieved = storageUtil.user.get()

    expect(retrieved).toEqual(mockUser)
    expect(retrieved?.token).toBe('test-token-123')
  })

  it('should clear user from localStorage', () => {
    const mockUser = {
      token: 'test-token',
      first_name: 'Jane',
      last_name: 'Smith',
      email: 'jane@example.com',
      club: 'XYZ',
      official: false,
    }

    storageUtil.user.set(mockUser)
    expect(storageUtil.user.get()).toBeTruthy()

    storageUtil.user.clear()
    expect(storageUtil.user.get()).toBeNull()
  })

  it('should store and retrieve races', () => {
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
        status: 'published',
        description: '',
        officials: {},
        discipline: { key: 'RR', display: 'Road Race' },
        category: { key: 'EM', display: 'Elite Men' },
        licencereq: { key: 'LIC', display: 'License Required' },
        grading: 'grading1',
        url: '',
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
      dob: '1990-01-01',
      phone: '123456',
      email: 'test@example.com',
    }

    const nonFinancialRider: Rider = {
      id: 2,
      licenceno: '456',
      classification: 'B',
      member_date: yesterday.toISOString().split('T')[0],
      grades: {},
      dob: '1995-01-01',
      phone: '654321',
      email: 'test2@example.com',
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
      dob: '1990-01-01',
      phone: '123456',
      email: 'test@example.com',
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
