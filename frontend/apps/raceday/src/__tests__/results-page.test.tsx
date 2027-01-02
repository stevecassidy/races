import { describe, it, expect, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { MemoryRouter } from 'react-router-dom'
import ResultsPage from '../pages/ResultsPage'
import { Race, Rider } from '../types/models'

const mockUseRace = vi.fn()
const mockUseEntry = vi.fn()

vi.mock('../hooks/useContexts', () => ({
  useRace: () => mockUseRace(),
  useEntry: () => mockUseEntry(),
}))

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

const riderB1: Rider = {
  id: 201,
  first_name: 'Cara',
  last_name: 'Clark',
  club: 'Waratah Masters CC',
  clubslug: 'WaratahMastersCC',
  licenceno: 'LIC201',
  classification: 'B',
  member_category: 'Race',
  member_date: '2026-12-31',
  grades: { WaratahMastersCC: 'B' },
}

function renderPage(
  entries: Array<{
    rider: Rider
    grade: string
    number: string
    place?: number
    dnf?: boolean
    gradeChange?: boolean
  }>,
  updateEntryPlace = vi.fn(),
  uploadState: { isUploadCurrent?: boolean; hasUploadedRace?: boolean } = {}
) {
  mockUseRace.mockReturnValue({ selectedRace: race })
  mockUseEntry.mockReturnValue({
    entries,
    updateEntryPlace,
    isUploadCurrent: vi.fn(() => uploadState.isUploadCurrent ?? false),
    hasUploadedRace: vi.fn(() => uploadState.hasUploadedRace ?? false),
    uploadErrors: [],
    error: null,
  })

  render(
    <MemoryRouter>
      <ResultsPage />
    </MemoryRouter>
  )

  return { updateEntryPlace }
}

describe('ResultsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('assigns place for a valid number on blur', () => {
    const entries = [
      { rider: riderA1, grade: 'A', number: '66', gradeChange: false },
    ]

    const { updateEntryPlace } = renderPage(entries)

    const place1Input = screen.getAllByLabelText('Rider Number')[0]
    fireEvent.change(place1Input, { target: { value: '66' } })
    fireEvent.blur(place1Input)

    expect(updateEntryPlace).toHaveBeenCalledWith(101, 1)
  })

  it('shows an error dialog for invalid number in grade', () => {
    const entries = [
      { rider: riderA1, grade: 'A', number: '66', gradeChange: false },
    ]

    renderPage(entries)

    const place1Input = screen.getAllByLabelText('Rider Number')[0]
    fireEvent.change(place1Input, { target: { value: '999' } })
    fireEvent.blur(place1Input)

    expect(screen.getByText('Invalid Number')).toBeInTheDocument()
    expect(
      screen.getByText('Number "999" is not allocated to any rider in grade A.')
    ).toBeInTheDocument()
  })

  it('does not clear an assigned place on blur when field was not edited', () => {
    const entries = [
      {
        rider: riderA1,
        grade: 'A',
        number: '66',
        gradeChange: false,
        place: 1,
      },
    ]

    const { updateEntryPlace } = renderPage(entries)

    const place1Input = screen.getAllByLabelText('Rider Number')[0]
    fireEvent.blur(place1Input)

    expect(updateEntryPlace).not.toHaveBeenCalled()
  })

  it('uses pending action grade when confirming duplicate replacement after tab change', () => {
    const entries = [
      {
        rider: riderA1,
        grade: 'A',
        number: '11',
        gradeChange: false,
        place: 1,
      },
      { rider: riderA2, grade: 'A', number: '22', gradeChange: false },
      {
        rider: riderB1,
        grade: 'B',
        number: '33',
        gradeChange: false,
        place: 1,
      },
    ]

    const { updateEntryPlace } = renderPage(entries)

    const place1Input = screen.getAllByLabelText('Rider Number')[0]
    fireEvent.change(place1Input, { target: { value: '22' } })
    fireEvent.blur(place1Input)

    expect(screen.getByText('Duplicate Place')).toBeInTheDocument()

    fireEvent.click(
      within(document.body).getAllByRole('tab', { hidden: true })[1]
    )
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }))

    expect(updateEntryPlace).toHaveBeenNthCalledWith(1, 101, 0)
    expect(updateEntryPlace).toHaveBeenNthCalledWith(2, 102, 1)
    expect(updateEntryPlace).not.toHaveBeenCalledWith(201, 0)
  })

  it('shows uploaded chip when current state matches last upload', () => {
    const entries = [
      {
        rider: riderA1,
        grade: 'A',
        number: '66',
        gradeChange: false,
        place: 1,
      },
    ]

    renderPage(entries, vi.fn(), {
      isUploadCurrent: true,
      hasUploadedRace: true,
    })

    expect(screen.getByText('Results uploaded')).toBeInTheDocument()
    expect(
      screen.queryByText('Results changed since last upload - please re-upload')
    ).not.toBeInTheDocument()
  })

  it('shows changed-since-upload chip when race was uploaded and then edited', () => {
    const entries = [
      {
        rider: riderA1,
        grade: 'A',
        number: '66',
        gradeChange: false,
        place: 1,
      },
    ]

    renderPage(entries, vi.fn(), {
      isUploadCurrent: false,
      hasUploadedRace: true,
    })

    expect(
      screen.getByText('Results changed since last upload - please re-upload')
    ).toBeInTheDocument()
    expect(screen.queryByText('Results uploaded')).not.toBeInTheDocument()
  })
})
