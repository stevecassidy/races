/**
 * ResultsPage - enter race results (place assignments for each rider)
 */

import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Container,
  Box,
  Typography,
  Button,
  Paper,
  Alert,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Stack,
  Tabs,
  Tab,
} from '@mui/material'
import { useRace } from '../hooks/useContexts'
import { useEntry } from '../hooks/useContexts'

const PLACE_NUMBERS = [1, 2, 3, 4, 5]

interface PlaceInputRowProps {
  place: number
  value: string
  riderName?: string
  riderClub?: string
  onChange: (value: string) => void
  onBlur: () => void
}

const PlaceInputRow: React.FC<PlaceInputRowProps> = ({
  place,
  value,
  riderName,
  riderClub,
  onChange,
  onBlur,
}) => (
  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
    <Typography
      sx={{
        fontWeight: 'bold',
        fontSize: '1.1rem',
        minWidth: 40,
      }}
    >
      {place}:
    </Typography>
    <TextField
      size="small"
      label="Rider Number"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder="Enter rider number"
      variant="outlined"
      sx={{ width: 170, flexShrink: 0 }}
    />
    {(riderName || riderClub) && (
      <Typography
        variant="body2"
        color="success.main"
        sx={{ whiteSpace: 'nowrap' }}
      >
        {[riderName, riderClub].filter(Boolean).join(' - ')}
      </Typography>
    )}
  </Box>
)

interface DialogState {
  type: 'error' | 'duplicate' | null
  title: string
  message: string
  data?: {
    place: number
    number: string
    riderName?: string
    existingPlace?: number
    existingRiderName?: string
  }
}

const ResultsPage: React.FC = () => {
  const navigate = useNavigate()
  const { selectedRace } = useRace()
  const {
    entries,
    updateEntryPlace,
    isUploadCurrent,
    hasUploadedRace,
    uploadErrors,
    error: entryError,
  } = useEntry()

  const [selectedGradeTab, setSelectedGradeTab] = useState(0)
  const [dialog, setDialog] = useState<DialogState>({
    type: null,
    title: '',
    message: '',
  })
  const [pendingAction, setPendingAction] = useState<{
    place: number
    number: string
    grade: string
  } | null>(null)
  const [editingValues, setEditingValues] = useState<{
    [key: number]: string
  }>({})

  if (!selectedRace) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Alert severity="info">
          Please select a race first. Go to <strong>Races</strong> to choose
          one.
        </Alert>
      </Container>
    )
  }

  const gradeOptions = useMemo(
    () =>
      selectedRace.grading
        .split(',')
        .map((grade) => grade.trim())
        .filter((grade) => grade.length > 0),
    [selectedRace.grading]
  )

  const gradeCounts = useMemo(() => {
    return entries.reduce<Record<string, number>>((acc, entry) => {
      acc[entry.grade] = (acc[entry.grade] || 0) + 1
      return acc
    }, {})
  }, [entries])

  const currentGrade = gradeOptions[selectedGradeTab] || ''
  const uploadedCurrentState = isUploadCurrent(selectedRace.id)
  const uploadedBefore = hasUploadedRace(selectedRace.id)
  const hasChangesSinceUpload = uploadedBefore && !uploadedCurrentState
  const gradeEntries = useMemo(
    () => entries.filter((entry) => entry.grade === currentGrade),
    [entries, currentGrade]
  )

  const gradeEntriesByNumber = useMemo(() => {
    return new Map(gradeEntries.map((entry) => [entry.number, entry]))
  }, [gradeEntries])

  const gradeEntriesByPlace = useMemo(() => {
    return new Map(
      gradeEntries
        .filter((entry) => typeof entry.place === 'number' && entry.place > 0)
        .map((entry) => [entry.place as number, entry])
    )
  }, [gradeEntries])

  // Reset editing values when grade changes
  useEffect(() => {
    setEditingValues({})
  }, [currentGrade])

  // Build map of rider numbers to entries in this grade for validation
  const numberToRiderMap = new Map(
    gradeEntries.map((entry) => [
      entry.number,
      { rider: entry.rider, place: entry.place },
    ])
  )

  // Get rider name from number
  const getRiderName = (number: string): string | undefined => {
    const entry = numberToRiderMap.get(number)
    if (!entry) return undefined
    return (
      `${entry.rider.first_name || ''} ${entry.rider.last_name || ''}`.trim() ||
      'Unknown'
    )
  }

  // Get rider club from number
  const getRiderClub = (number: string): string | undefined => {
    const entry = numberToRiderMap.get(number)
    return entry?.rider.club?.trim() || undefined
  }

  // Get rider entry from number
  const getRiderEntry = (number: string) => {
    return gradeEntriesByNumber.get(number)
  }

  const getAssignedNumberForPlace = (placeNum: number): string => {
    return gradeEntriesByPlace.get(placeNum)?.number || ''
  }

  // Handle number field changes (just update state, don't validate yet)
  const handlePlaceChange = (placeNum: number, value: string) => {
    setEditingValues((prev) => ({
      ...prev,
      [placeNum]: value,
    }))
  }

  // Handle validation when user leaves the field
  const handlePlaceBlur = (placeNum: number) => {
    const hasDraftValue = Object.prototype.hasOwnProperty.call(
      editingValues,
      placeNum
    )
    if (!hasDraftValue) {
      return
    }

    const value = editingValues[placeNum]?.trim() || ''

    // If field is cleared, remove the place
    if (value === '') {
      const entry = gradeEntriesByPlace.get(placeNum)
      if (entry) {
        updateEntryPlace(entry.rider.id, 0)
      }
      setEditingValues((prev) => {
        const updated = { ...prev }
        delete updated[placeNum]
        return updated
      })
      return
    }

    // Check if number exists in this grade
    const riderEntry = getRiderEntry(value)
    if (!riderEntry) {
      setDialog({
        type: 'error',
        title: 'Invalid Number',
        message: `Number "${value}" is not allocated to any rider in grade ${currentGrade}.`,
      })
      // Clear the invalid entry
      setEditingValues((prev) => {
        const updated = { ...prev }
        delete updated[placeNum]
        return updated
      })
      return
    }

    // Check for duplicate place assignments
    const existingPlace = gradeEntriesByPlace.get(placeNum)
    const existingDifferentEntry =
      existingPlace && existingPlace.number !== value
        ? existingPlace
        : undefined
    if (existingDifferentEntry) {
      setDialog({
        type: 'duplicate',
        title: 'Duplicate Place',
        message: `Place ${placeNum} is already assigned to rider ${existingDifferentEntry.number} (${getRiderName(
          existingDifferentEntry.number
        )}). Replace it with ${value}?`,
        data: {
          place: placeNum,
          number: value,
          riderName: getRiderName(value),
          existingPlace: placeNum,
          existingRiderName: getRiderName(existingDifferentEntry.number),
        },
      })
      setPendingAction({ place: placeNum, number: value, grade: currentGrade })
      return
    }

    // Valid assignment - update entry place and clear editing value
    updateEntryPlace(riderEntry.rider.id, placeNum)
    setEditingValues((prev) => {
      const updated = { ...prev }
      delete updated[placeNum]
      return updated
    })
  }

  const handleDuplicateConfirm = () => {
    if (pendingAction) {
      const pendingGradeEntries = entries.filter(
        (entry) => entry.grade === pendingAction.grade
      )
      const entry = pendingGradeEntries.find(
        (gradeEntry) => gradeEntry.number === pendingAction.number
      )
      if (entry) {
        // Remove place from previous entry
        const previousEntry = pendingGradeEntries.find(
          (e) => e.place === pendingAction.place
        )
        if (previousEntry) {
          updateEntryPlace(previousEntry.rider.id, 0)
        }
        // Assign new place
        updateEntryPlace(entry.rider.id, pendingAction.place)
      }
    }
    closeDialog()
  }

  const closeDialog = () => {
    setDialog({ type: null, title: '', message: '' })
    setPendingAction(null)
  }

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ mb: 4 }}>
        <Typography variant="h5" sx={{ mb: 2 }}>
          {selectedRace.title} - Results Entry
        </Typography>
        {uploadedCurrentState && (
          <Chip
            label="Results uploaded"
            color="success"
            variant="outlined"
            size="small"
          />
        )}
        {hasChangesSinceUpload && (
          <Chip
            label="Results changed since last upload - please re-upload"
            color="warning"
            variant="outlined"
            size="small"
          />
        )}
      </Box>
      {entryError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {entryError}
        </Alert>
      )}
      {uploadErrors.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Last upload returned {uploadErrors.length} warning(s):
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {uploadErrors.map((e, i) => (
              <li key={i}>
                {e.code} ({e.ref}): {e.message}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      <Paper sx={{ p: 3 }}>
        <Tabs
          value={selectedGradeTab}
          onChange={(_, value) => setSelectedGradeTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ mb: 3 }}
        >
          {gradeOptions.map((grade) => {
            const count = gradeCounts[grade] || 0
            return <Tab key={grade} label={`${grade}/${count}`} />
          })}
        </Tabs>

        {gradeEntries.length === 0 ? (
          <Alert severity="info">
            No riders entered in grade {currentGrade}
          </Alert>
        ) : (
          <Stack spacing={3}>
            {PLACE_NUMBERS.map((place) => {
              // Use editing value if user is typing, otherwise use the entry's number
              const displayValue =
                editingValues[place] ?? getAssignedNumberForPlace(place)
              const riderName = displayValue
                ? getRiderName(displayValue)
                : undefined
              const riderClub = displayValue
                ? getRiderClub(displayValue)
                : undefined
              return (
                <PlaceInputRow
                  key={place}
                  place={place}
                  value={displayValue}
                  riderName={riderName}
                  riderClub={riderClub}
                  onChange={(value) => handlePlaceChange(place, value)}
                  onBlur={() => handlePlaceBlur(place)}
                />
              )
            })}
          </Stack>
        )}
      </Paper>

      {/* Action Buttons */}
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center', mt: 4 }}>
        <Button onClick={() => navigate('/entries')} color="inherit">
          Back to Entries
        </Button>
      </Box>

      {/* Error Dialog */}
      <Dialog open={dialog.type === 'error'} onClose={closeDialog}>
        <DialogTitle>{dialog.title}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Typography>{dialog.message}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} variant="contained">
            OK
          </Button>
        </DialogActions>
      </Dialog>

      {/* Duplicate Place Dialog */}
      <Dialog open={dialog.type === 'duplicate'} onClose={closeDialog}>
        <DialogTitle>{dialog.title}</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Typography>{dialog.message}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button
            onClick={handleDuplicateConfirm}
            variant="contained"
            color="error"
          >
            Replace
          </Button>
        </DialogActions>
      </Dialog>
    </Container>
  )
}

export default ResultsPage
