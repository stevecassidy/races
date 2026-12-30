import React, { useEffect } from 'react'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MemoryRouter } from 'react-router-dom'
import ActionSidebar from '../components/ActionSidebar'
import ResultsPage from '../pages/ResultsPage'
import {
  buildUploadPayload,
  EntryProvider,
  mapDownloadedEntries,
} from '../context/EntryContext'
import { useEntry } from '../hooks/useContexts'
import { EntryService } from '../services/EntryService'
import { Entry, Race, Rider } from '../types/models'

const mockUseRace = vi.fn()
const mockUseRider = vi.fn()
const mockLoadRiders = vi.fn()

vi.mock('../hooks/useContexts', async () => {
  const actual = await vi.importActual<typeof import('../hooks/useContexts')>(
    '../hooks/useContexts'
  )
  return {
    ...actual,
    useRace: () => mockUseRace(),
    useRider: () => mockUseRider(),
  }
})

const race: Race = {
  id: 1,
  url: '/api/races/1/',
  club: { name: 'Waratah Masters CC', id: 62, slug: 'WaratahMastersCC' },
  location: { id: 1, name: 'Track', shortname: 'TRK', location: '0,0' },
  title: 'Club Criterium',
  date: '2026-08-29',
  signontime: '06:30:00',
  starttime: '07:00:00',
  website: '',
  status: 'p',
  description: '',
  officials: {},
  discipline: { key: 'CRIT', display: 'Criterium' },
  category: { key: 'OPEN', display: 'Open' },
  licencereq: { key: 'RACE', display: 'Race Licence' },
  grading: 'A,B',
}

const riderA1: Rider = {
  id: 101,
  first_name: 'Alice',
  last_name: 'Able',
  club: 'Waratah Masters CC',
  clubslug: 'WaratahMastersCC',
  licenceno: 'LIC101',
  classification: 'A',
  member_category: 'race',
  member_date: '2026-12-31',
  grades: { WaratahMastersCC: 'A' },
}

const riderA2: Rider = {
  id: 102,
  first_name: 'Bob',
  last_name: 'Baker',
  club: 'Waratah Masters CC',
  clubslug: 'WaratahMastersCC',
  licenceno: 'LIC102',
  classification: 'A',
  member_category: 'race',
  member_date: '2026-12-31',
  grades: { WaratahMastersCC: 'A' },
}

const SeedEntries: React.FC = () => {
  const { addEntry } = useEntry()

  useEffect(() => {
    addEntry(riderA1, { number: '11', grade: 'A', gradeChange: false }, 1)
    addEntry(riderA2, { number: '22', grade: 'A', gradeChange: false })
  }, [addEntry])

  return null
}

const IntegrationHarness: React.FC = () => {
  return (
    <MemoryRouter>
      <EntryProvider>
        <SeedEntries />
        <ActionSidebar />
        <ResultsPage />
      </EntryProvider>
    </MemoryRouter>
  )
}

function clickUploadAction(): void {
  const uploadText = screen.getByText('Upload Entries/Results')
  fireEvent.click(uploadText)
}

describe('Results upload integration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()

    mockUseRace.mockReturnValue({ selectedRace: race })
    mockLoadRiders.mockReset()
    mockUseRider.mockReturnValue({
      loadRiders: mockLoadRiders,
      loading: false,
      error: null,
      riders: [riderA1, riderA2],
      loadingCount: 0,
      loadingTotal: null,
    })
  })

  it('loads riders incrementally by default', () => {
    render(<IntegrationHarness />)

    fireEvent.click(screen.getByText('Load Riders'))

    expect(mockLoadRiders).toHaveBeenCalledWith(false)
  })

  it('loads all riders when full rider reload is selected', () => {
    render(<IntegrationHarness />)

    fireEvent.click(screen.getByLabelText('Full rider reload'))
    fireEvent.click(screen.getByText('Load Riders'))

    expect(mockLoadRiders).toHaveBeenCalledWith(true)
  })

  it('uploads entries/results from sidebar and shows uploaded chip on results page', async () => {
    const uploadSpy = vi
      .spyOn(EntryService, 'uploadEntries')
      .mockResolvedValue(null)

    render(<IntegrationHarness />)

    clickUploadAction()

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1)
    })

    expect(uploadSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        race: 1,
        entries: expect.arrayContaining([
          expect.objectContaining({
            rider: 101,
            number: '11',
            grade: 'A',
            place: 1,
          }),
          expect.objectContaining({
            rider: 102,
            number: '22',
            grade: 'A',
            place: 0,
          }),
        ]),
      })
    )

    expect(await screen.findByText('Results uploaded')).toBeInTheDocument()
  })

  it('maps downloaded API results using riderid', () => {
    const downloadedEntries: Entry[] = [
      {
        rider: 'Alice Able',
        riderid: 101,
        rider_name: 'Alice Able',
        club: 'Waratah Masters CC',
        grade: 'A',
        number: '11',
        place: 1,
        dnf: false,
      },
    ]

    expect(mapDownloadedEntries(downloadedEntries, [riderA1])).toEqual([
      {
        rider: riderA1,
        number: '11',
        grade: 'A',
        gradeChange: false,
        place: 1,
      },
    ])
  })

  it('builds the API payload with new and updated riders under riders', () => {
    const newRider: Rider = {
      id: 'ID1234567',
      first_name: 'New',
      last_name: 'Rider',
      club: 'Waratah Masters CC',
      clubslug: 'WaratahMastersCC',
      licenceno: 'LICNEW',
      classification: 'unknown',
      member_category: 'race',
      member_date: '2026-12-31',
      grades: { WaratahMastersCC: 'A' },
    }

    const updatedRider: Rider = {
      ...riderA1,
      member_date: '2026-12-31',
      verifiedMemberDate: '2026-12-31',
    }

    const payload = buildUploadPayload(
      1,
      [
        {
          rider: updatedRider,
          number: '11',
          grade: 'A',
          gradeChange: false,
          place: 1,
        },
      ],
      [newRider]
    )

    expect(payload.riders).toEqual(
      expect.arrayContaining([newRider, updatedRider])
    )
    expect(
      payload.riders.find((rider) => rider.id === riderA1.id)?.member_date
    ).toBe('2026-12-31')
    expect(payload).not.toHaveProperty('newriders')
  })

  it('shows changed-since-upload warning after editing a result post-upload', async () => {
    vi.spyOn(EntryService, 'uploadEntries').mockResolvedValue(null)

    render(<IntegrationHarness />)

    clickUploadAction()

    expect(await screen.findByText('Results uploaded')).toBeInTheDocument()

    const place1Input = screen.getAllByLabelText('Rider Number')[0]
    fireEvent.change(place1Input, { target: { value: '' } })
    fireEvent.blur(place1Input)

    expect(
      await screen.findByText(
        'Results changed since last upload - please re-upload'
      )
    ).toBeInTheDocument()
    expect(screen.queryByText('Results uploaded')).not.toBeInTheDocument()
  })
})
