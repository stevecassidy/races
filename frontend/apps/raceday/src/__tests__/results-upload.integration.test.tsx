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
import { Race, Rider } from '../types/models'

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
  club: { name: 'Waratah Masters CC', id: 62, slug: 'WaratahMastersCC' },
  location: { id: 1, name: 'Track', shortname: 'TRK', location: '0,0' },
  title: 'Club Criterium',
  date: '2026-08-29',
  signontime: '06:30:00',
  starttime: '07:00:00',
  website: '',
  status: 'p',
  description: '',
  discipline: { key: 'r', display: 'Road' },
  category: { key: '3', display: 'Category 3 Club/Inter-Club' },
  licencereq: { key: 'em.mw', display: 'Elite or Masters Men & Women' },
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
  member_category: 'Race',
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
  member_category: 'Race',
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
      .mockResolvedValue({
        ridermap: {},
        created: 0,
        deleted: 0,
        results_count: 2,
        results_uploaded_at: '2026-08-29T10:05:00Z',
        errors: [],
      })

    render(<IntegrationHarness />)

    clickUploadAction()

    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(1)
    })

    // the race comes from the URL, never the payload (v1 contract)
    expect(uploadSpy).toHaveBeenCalledWith(
      'WaratahMastersCC',
      1,
      expect.objectContaining({
        entries: expect.arrayContaining([
          expect.objectContaining({
            rider: '101',
            number: 11,
            grade: 'A',
            place: 1,
          }),
          expect.objectContaining({
            rider: '102',
            number: 22,
            grade: 'A',
            place: null,
          }),
        ]),
      })
    )
    const payload = uploadSpy.mock.calls[0][2]
    expect(payload).not.toHaveProperty('race')
    expect(payload).not.toHaveProperty('riders')

    expect(await screen.findByText('Results uploaded')).toBeInTheDocument()
  })

  it('maps downloaded entries by rider_id, never a display string (D2)', () => {
    const download = {
      race_id: 1,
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
    }

    expect(mapDownloadedEntries(download, [riderA1])).toEqual([
      {
        rider: riderA1,
        number: '11',
        grade: 'A',
        gradeChange: false,
        place: 1,
      },
    ])
  })

  it('builds the upload body with newriders/updatedriders keys natively (D1)', () => {
    const newRider: Rider = {
      id: 'ID1234567',
      first_name: 'New',
      last_name: 'Rider',
      club: 'Waratah Masters CC',
      clubslug: 'WaratahMastersCC',
      licenceno: 'LICNEW',
      classification: 'unknown',
      member_category: 'Race',
      member_date: '2026-12-31',
      verifiedMemberDate: '2026-12-31',
      grades: { WaratahMastersCC: 'A' },
    }

    const updatedRider: Rider = {
      ...riderA1,
      member_date: '2026-12-31',
      verifiedMemberDate: '2026-12-31',
    }

    const payload = buildUploadPayload(
      [
        {
          rider: updatedRider,
          number: '11',
          grade: 'A',
          gradeChange: false,
          place: 1,
        },
        {
          rider: newRider,
          number: '12',
          grade: 'A',
          gradeChange: false,
        },
      ],
      [newRider],
      [updatedRider],
      'WaratahMastersCC'
    )

    // D1: the v1 keys are newriders/updatedriders, not a single `riders` list
    expect(payload).not.toHaveProperty('riders')
    expect(payload.newriders).toEqual([
      expect.objectContaining({
        temp_id: 'ID1234567',
        first_name: 'New',
        licenceno: 'LICNEW',
        club_slug: 'WaratahMastersCC',
        grade: 'A',
        membership: {
          category: 'Race',
          date: '2026-12-31',
          club_slug: 'WaratahMastersCC',
        },
      }),
    ])
    expect(payload.updatedriders).toEqual([
      expect.objectContaining({
        id: 101,
        membership: {
          category: 'Race',
          date: '2026-12-31',
          club_slug: 'WaratahMastersCC',
        },
      }),
    ])
    // entries reference the temp_id for new riders
    expect(payload.entries).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rider: '101' }),
        expect.objectContaining({ rider: 'ID1234567' }),
      ])
    )
  })

  it('shows changed-since-upload warning after editing a result post-upload', async () => {
    vi.spyOn(EntryService, 'uploadEntries').mockResolvedValue({
      ridermap: {},
      created: 0,
      deleted: 0,
      results_count: 2,
      results_uploaded_at: '2026-08-29T10:05:00Z',
      errors: [],
    })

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
