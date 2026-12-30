/**
 * RaceEntryPage - manage race entries
 */

import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Container,
  Box,
  Typography,
  Button,
  Paper,
  Alert,
  List,
  ListItem,
  ListItemText,
  ListItemButton,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Stack,
  Chip,
  CircularProgress,
  Pagination,
  FormControlLabel,
  Checkbox,
  ToggleButtonGroup,
  ToggleButton,
  Grid,
  Tabs,
  Tab,
  MenuItem,
} from '@mui/material'
import DeleteIcon from '@mui/icons-material/Delete'
import EditIcon from '@mui/icons-material/Edit'
import PersonAddIcon from '@mui/icons-material/PersonAdd'
import { useRace } from '../hooks/useContexts'
import { useRider } from '../hooks/useContexts'
import { useClub } from '../hooks/useContexts'
import { useEntry } from '../hooks/useContexts'
import { Rider } from '../types/models'
import {
  isCurrentMember,
  getMembershipStatus,
  formatDateToString,
} from '../utils/membershipUtils'
import { generateTempRiderId, riderMatchesSearch } from '../utils/helpers'

const RaceEntryPage: React.FC = () => {
  const navigate = useNavigate()
  const { selectedRace } = useRace()
  const { riders, loading: ridersLoading } = useRider()
  const { clubs, loadClubs } = useClub()
  const {
    entries,
    addEntry,
    addNewRider,
    removeEntry,
    updateEntryNumber,
    updateRiderVerification,
  } = useEntry()

  const [riderSearch, setRiderSearch] = useState('')
  const [pendingRider, setPendingRider] = useState<Rider | null>(null)
  const [editingNumber, setEditingNumber] = useState<number | string | null>(
    null
  )
  const [editingNumberValue, setEditingNumberValue] = useState<string>('')
  const [editingNumberError, setEditingNumberError] = useState<string | null>(
    null
  )
  const [riderPage, setRiderPage] = useState(1)
  const [entryDialogOpen, setEntryDialogOpen] = useState(false)
  const [entryNumber, setEntryNumber] = useState('')
  const [entryGrade, setEntryGrade] = useState('')
  const [entryGradeChange, setEntryGradeChange] = useState(false)
  const [entryError, setEntryError] = useState<string | null>(null)
  const [selectedGradeTab, setSelectedGradeTab] = useState(0)
  const [entryPage, setEntryPage] = useState(1)
  const [newRiderDialogOpen, setNewRiderDialogOpen] = useState(false)
  const [newRiderFirstName, setNewRiderFirstName] = useState('')
  const [newRiderLastName, setNewRiderLastName] = useState('')
  const [newRiderLicense, setNewRiderLicense] = useState('')
  const [newRiderClubSlug, setNewRiderClubSlug] = useState('')
  const [newRiderMembershipCurrent, setNewRiderMembershipCurrent] =
    useState(false)
  const [entryMembershipCurrent, setEntryMembershipCurrent] = useState(false)
  const [newRiderNumber, setNewRiderNumber] = useState('')
  const [newRiderGrade, setNewRiderGrade] = useState('')
  const [newRiderError, setNewRiderError] = useState<string | null>(null)
  const [newRiderEmail, setNewRiderEmail] = useState('')
  const [newRiderPhone, setNewRiderPhone] = useState('')
  const [newRiderGender, setNewRiderGender] = useState('')
  const [newRiderDob, setNewRiderDob] = useState('')
  const raceNumberInputRef = useRef<HTMLInputElement | null>(null)

  const ridersPerPage = 10
  const entriesPerPage = 10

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

  const gradeOptions = selectedRace.grading
    .split(',')
    .map((grade) => grade.trim())
    .filter((grade) => grade.length > 0)

  const openEntryDialog = (rider: Rider) => {
    const defaultGrade =
      rider.grades?.[selectedRace.club.slug] || gradeOptions[0] || ''
    setEntryNumber('')
    setEntryGrade(defaultGrade)
    setEntryGradeChange(false)
    setEntryMembershipCurrent(isCurrentMember(rider))
    setEntryError(null)
    setPendingRider(rider)
    setEntryDialogOpen(true)
  }

  const openNewRiderDialog = async () => {
    if (clubs.length === 0) {
      try {
        await loadClubs()
      } catch {
        // Error handled in club context
      }
    }

    setNewRiderFirstName('')
    setNewRiderLastName('')
    setNewRiderLicense('')
    setNewRiderClubSlug(selectedRace.club.slug)
    setNewRiderMembershipCurrent(false)
    setNewRiderNumber('')
    setNewRiderGrade(gradeOptions[0] || '')
    setNewRiderError(null)
    setNewRiderDialogOpen(true)
  }

  const closeNewRiderDialog = () => {
    setNewRiderDialogOpen(false)
    setNewRiderError(null)
    setNewRiderFirstName('')
    setNewRiderLastName('')
    setNewRiderLicense('')
    setNewRiderClubSlug('')
    setNewRiderMembershipCurrent(false)
    setNewRiderNumber('')
    setNewRiderGrade('')
    setNewRiderEmail('')
    setNewRiderPhone('')
    setNewRiderGender('')
    setNewRiderDob('')
  }

  useEffect(() => {
    if (entryDialogOpen) {
      const focusTimer = window.setTimeout(() => {
        raceNumberInputRef.current?.focus()
      }, 0)
      return () => window.clearTimeout(focusTimer)
    }
    return undefined
  }, [entryDialogOpen, pendingRider])

  const handleAddRider = (rider: Rider) => {
    // Check if rider already entered
    const alreadyEntered = entries.some((entry) => entry.rider.id === rider.id)
    if (alreadyEntered) {
      return
    }

    openEntryDialog(rider)
  }

  const handleConfirmEntry = () => {
    if (!pendingRider) {
      return
    }

    if (!entryNumber.trim()) {
      setEntryError('Race number is required')
      return
    }

    if (!entryGrade.trim()) {
      setEntryError('Grade is required')
      return
    }

    const newNumber = entryNumber.trim()
    const newGrade = entryGrade.trim()
    const duplicateInGrade = entries.some(
      (entry) => entry.grade === newGrade && entry.number === newNumber
    )
    if (duplicateInGrade) {
      setEntryError(
        `Number ${newNumber} is already allocated in grade ${newGrade}`
      )
      return
    }

    const riderMembershipCurrent = isCurrentMember(pendingRider)
    if (!riderMembershipCurrent && !entryMembershipCurrent) {
      setEntryError(
        'Current membership must be verified before the rider can be entered'
      )
      return
    }

    const membershipDate = formatDateToString(new Date())
    const entryRider = isCurrentMember(pendingRider)
      ? pendingRider
      : {
          ...pendingRider,
          member_date: membershipDate,
          verifiedMemberDate: membershipDate,
        }

    if (!isCurrentMember(pendingRider)) {
      updateRiderVerification(pendingRider.id, membershipDate)
    }

    addEntry(entryRider, {
      number: newNumber,
      grade: newGrade,
      gradeChange: entryGradeChange,
    })

    // Close dialog and reset all form fields
    setEntryDialogOpen(false)
    setPendingRider(null)
    setEntryNumber('')
    setEntryGrade('')
    setEntryGradeChange(false)
    setEntryError(null)
    setEntryMembershipCurrent(false)
    setRiderSearch('')
    setRiderPage(1)
    setEntryPage(1)
  }

  const handleRemoveEntry = (riderId: number | string) => {
    removeEntry(riderId)
  }

  const handleCreateNewRider = () => {
    const firstName = newRiderFirstName.trim()
    const lastName = newRiderLastName.trim()
    const license = newRiderLicense.trim()
    const clubSlug = newRiderClubSlug.trim()
    const number = newRiderNumber.trim()
    const grade = newRiderGrade.trim()

    if (!firstName || !lastName) {
      setNewRiderError('First name and last name are required')
      return
    }

    if (!license) {
      setNewRiderError('License number is required')
      return
    }

    if (!newRiderMembershipCurrent) {
      setNewRiderError(
        'Membership must be current before the rider can be entered'
      )
      return
    }

    if (!number) {
      setNewRiderError('Race number is required')
      return
    }

    if (!grade) {
      setNewRiderError('Grade is required')
      return
    }

    if (!clubSlug) {
      setNewRiderError('Club is required')
      return
    }

    const duplicateInGrade = entries.some(
      (entry) => entry.grade === grade && entry.number === number
    )
    if (duplicateInGrade) {
      setNewRiderError(
        `Number ${number} is already allocated in grade ${grade}`
      )
      return
    }

    const selectedClub = clubs.find((club) => club.slug === clubSlug)
    if (!selectedClub) {
      setNewRiderError('Please select a valid club from the list')
      return
    }

    const tempId = generateTempRiderId()
    const membershipDate = formatDateToString(new Date())
    const newRider: Rider = {
      id: tempId,
      first_name: firstName,
      last_name: lastName,
      club: selectedClub.name,
      clubslug: clubSlug,
      licenceno: license,
      classification: 'unknown',
      member_category: 'race',
      member_date: membershipDate,
      verifiedMemberDate: membershipDate,
      grades: {
        [selectedRace.club.slug]: grade,
      },
      email: newRiderEmail || undefined,
      phone: newRiderPhone || undefined,
      gender: newRiderGender || undefined,
      dob: newRiderDob || undefined,
    }

    addNewRider(newRider)
    addEntry(newRider, {
      number,
      grade,
      gradeChange: false,
    })

    setNewRiderDialogOpen(false)
    setNewRiderError(null)
    setNewRiderFirstName('')
    setNewRiderLastName('')
    setNewRiderLicense('')
    setNewRiderClubSlug('')
    setNewRiderMembershipCurrent(false)
    setNewRiderNumber('')
    setNewRiderGrade('')
    setNewRiderEmail('')
    setNewRiderPhone('')
    setNewRiderGender('')
    setNewRiderDob('')
    setRiderSearch('')
    setRiderPage(1)
    setEntryPage(1)
  }

  const handleEditNumber = (riderId: number | string) => {
    const entry = entries.find((e) => e.rider.id === riderId)
    if (entry) {
      setEditingNumber(riderId)
      setEditingNumberValue(entry.number)
      setEditingNumberError(null)
    }
  }

  const handleSaveNumber = (riderId: number | string) => {
    const numberValue = editingNumberValue.trim()
    if (numberValue.length === 0) {
      setEditingNumberError('Start number is required')
      return
    }

    const currentEntry = entries.find((entry) => entry.rider.id === riderId)
    if (!currentEntry) {
      setEditingNumberError('Unable to find entry to update')
      return
    }

    const duplicateInGrade = entries.some(
      (entry) =>
        entry.rider.id !== riderId &&
        entry.grade === currentEntry.grade &&
        entry.number === numberValue
    )
    if (duplicateInGrade) {
      setEditingNumberError(
        `Number ${numberValue} is already allocated in grade ${currentEntry.grade}`
      )
      return
    }

    updateEntryNumber(riderId, numberValue)
    setEditingNumber(null)
    setEditingNumberValue('')
    setEditingNumberError(null)
  }

  const filteredRiders = riders.filter((rider) =>
    riderMatchesSearch(rider, riderSearch)
  )

  const enteredRiderIds = new Set(entries.map((e) => e.rider.id))
  const availableRiders = filteredRiders.filter(
    (r) => !enteredRiderIds.has(r.id)
  )
  const totalPages = Math.max(
    1,
    Math.ceil(availableRiders.length / ridersPerPage)
  )
  const currentPage = Math.min(riderPage, totalPages)
  const startIndex = (currentPage - 1) * ridersPerPage
  const pagedRiders = availableRiders.slice(
    startIndex,
    startIndex + ridersPerPage
  )

  const selectedGrade = gradeOptions[selectedGradeTab] || gradeOptions[0] || ''
  const entriesForGrade = entries.filter(
    (entry) => entry.grade === selectedGrade
  )
  const entryTotalPages = Math.max(
    1,
    Math.ceil(entriesForGrade.length / entriesPerPage)
  )
  const entryCurrentPage = Math.min(entryPage, entryTotalPages)
  const entryStartIndex = (entryCurrentPage - 1) * entriesPerPage
  const pagedEntries = entriesForGrade.slice(
    entryStartIndex,
    entryStartIndex + entriesPerPage
  )

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" sx={{ mb: 1 }}>
          {selectedRace.title}
        </Typography>
        <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
          <Chip label={selectedRace.category.display} />
          <Chip label={new Date(selectedRace.date).toLocaleDateString()} />
          <Chip label={selectedRace.location.name} />
        </Stack>
        <Typography variant="body2" color="textSecondary">
          Sign-on: {selectedRace.signontime} • Start: {selectedRace.starttime}
        </Typography>
      </Box>

      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} md={6}>
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              mb: 2,
            }}
          >
            <Typography variant="h6">Riders</Typography>
            <Button
              variant="outlined"
              size="small"
              startIcon={<PersonAddIcon />}
              onClick={openNewRiderDialog}
            >
              New Rider
            </Button>
          </Box>
          <Paper sx={{ p: 2 }}>
            <TextField
              fullWidth
              placeholder="Search by name or license number..."
              value={riderSearch}
              onChange={(e) => {
                setRiderSearch(e.target.value)
                setRiderPage(1)
              }}
              sx={{ mb: 2 }}
            />
            {ridersLoading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                <CircularProgress />
              </Box>
            ) : availableRiders.length === 0 ? (
              <Typography color="textSecondary">
                {riders.length === 0
                  ? 'No riders loaded. Please load riders first.'
                  : 'No available riders matching search.'}
              </Typography>
            ) : (
              <>
                <List sx={{ maxHeight: 520, overflow: 'auto' }}>
                  {pagedRiders.map((rider) => {
                    const isCurrent = isCurrentMember(rider)
                    return (
                      <ListItem key={rider.id} disablePadding>
                        <ListItemButton
                          onClick={() => handleAddRider(rider)}
                          sx={{ py: 0.5 }}
                        >
                          <ListItemText
                            primary={
                              <Typography variant="body2">
                                {`${rider.first_name || ''} ${rider.last_name || ''}`.trim()}{' '}
                                • {rider.club || 'Unknown Club'} •{' '}
                                <Box
                                  component="span"
                                  sx={{
                                    color: isCurrent
                                      ? 'success.main'
                                      : 'error.main',
                                    fontWeight: 600,
                                  }}
                                >
                                  {getMembershipStatus(rider)}
                                </Box>
                              </Typography>
                            }
                          />
                        </ListItemButton>
                      </ListItem>
                    )
                  })}
                </List>
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                  <Pagination
                    count={totalPages}
                    page={currentPage}
                    onChange={(_, page) => setRiderPage(page)}
                    size="small"
                  />
                </Box>
              </>
            )}
          </Paper>
        </Grid>

        <Grid item xs={12} md={6}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Entries ({entries.length})
          </Typography>
          <Paper sx={{ p: 2 }}>
            <Tabs
              value={selectedGradeTab}
              onChange={(_, value) => {
                setSelectedGradeTab(value)
                setEntryPage(1)
              }}
              variant="scrollable"
              scrollButtons="auto"
              sx={{ mb: 2 }}
            >
              {gradeOptions.map((grade) => {
                const count = entries.filter(
                  (entry) => entry.grade === grade
                ).length
                return <Tab key={grade} label={`${grade}/${count}`} />
              })}
            </Tabs>

            {entriesForGrade.length === 0 ? (
              <Typography color="textSecondary">
                No riders entered in this grade
              </Typography>
            ) : (
              <>
                <List sx={{ maxHeight: 520, overflow: 'auto' }}>
                  {pagedEntries.map((entry) => (
                    <ListItem
                      key={entry.rider.id}
                      secondaryAction={
                        <Box sx={{ display: 'flex', gap: 1 }}>
                          <IconButton
                            edge="end"
                            onClick={() => handleEditNumber(entry.rider.id)}
                            size="small"
                          >
                            <EditIcon />
                          </IconButton>
                          <IconButton
                            edge="end"
                            onClick={() => handleRemoveEntry(entry.rider.id)}
                            size="small"
                            color="error"
                          >
                            <DeleteIcon />
                          </IconButton>
                        </Box>
                      }
                      sx={{ py: 0.5 }}
                    >
                      <ListItemText
                        primary={
                          <Typography variant="body2">
                            {entry.number} •{' '}
                            {`${entry.rider.first_name || ''} ${
                              entry.rider.last_name || ''
                            }`.trim()}
                          </Typography>
                        }
                      />
                    </ListItem>
                  ))}
                </List>
                <Box sx={{ display: 'flex', justifyContent: 'center', mt: 2 }}>
                  <Pagination
                    count={entryTotalPages}
                    page={entryCurrentPage}
                    onChange={(_, page) => setEntryPage(page)}
                    size="small"
                  />
                </Box>
              </>
            )}
          </Paper>
        </Grid>
      </Grid>

      {/* Edit Number Dialog */}
      <Dialog
        open={editingNumber !== null}
        onClose={() => {
          setEditingNumber(null)
          setEditingNumberError(null)
        }}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Edit Start Number</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <TextField
            autoFocus
            fullWidth
            type="number"
            inputProps={{ min: 1 }}
            value={editingNumberValue}
            onChange={(e) => {
              setEditingNumberValue(e.target.value)
              setEditingNumberError(null)
            }}
            label="Start Number"
          />
          {editingNumberError && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {editingNumberError}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setEditingNumber(null)
              setEditingNumberError(null)
            }}
          >
            Cancel
          </Button>
          <Button
            onClick={() => editingNumber && handleSaveNumber(editingNumber)}
            variant="contained"
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Entry Details Dialog */}
      <Dialog
        open={entryDialogOpen}
        onClose={() => {
          setEntryDialogOpen(false)
          setPendingRider(null)
          setEntryError(null)
          setEntryMembershipCurrent(false)
        }}
        maxWidth="sm"
        fullWidth
      >
        {pendingRider && (
          <Box
            component="form"
            id="entry-details-form"
            onSubmit={(event) => {
              event.preventDefault()
              handleConfirmEntry()
            }}
          >
            <DialogTitle>
              Entry for{' '}
              {`${pendingRider.first_name || ''} ${pendingRider.last_name || ''}`.trim()}
            </DialogTitle>
            <DialogContent sx={{ pt: 2 }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Typography variant="subtitle2">
                  {pendingRider.club && `Club: ${pendingRider.club}`}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{
                    color: isCurrentMember(pendingRider)
                      ? 'success.main'
                      : 'error.main',
                    fontWeight: 'bold',
                  }}
                >
                  Membership: {getMembershipStatus(pendingRider)}
                </Typography>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={
                        isCurrentMember(pendingRider) || entryMembershipCurrent
                      }
                      disabled={isCurrentMember(pendingRider)}
                      onChange={(event) => {
                        setEntryMembershipCurrent(event.target.checked)
                        setEntryError(null)
                      }}
                    />
                  }
                  label="Current membership verified"
                />
                <TextField
                  fullWidth
                  label="Race Number"
                  value={entryNumber}
                  inputRef={raceNumberInputRef}
                  onChange={(e) => {
                    setEntryNumber(e.target.value)
                    setEntryError(null)
                  }}
                />
                <Box>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Grade
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    value={entryGrade}
                    onChange={(_, value) => {
                      if (value) {
                        setEntryGrade(value)
                        setEntryError(null)
                      }
                    }}
                    size="small"
                  >
                    {gradeOptions.map((grade) => (
                      <ToggleButton key={grade} value={grade}>
                        {grade}
                      </ToggleButton>
                    ))}
                  </ToggleButtonGroup>
                </Box>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={entryGradeChange}
                      onChange={(e) => setEntryGradeChange(e.target.checked)}
                    />
                  }
                  label="Permanent grade change"
                />
                {entryError && <Alert severity="error">{entryError}</Alert>}
              </Box>
            </DialogContent>
            <DialogActions>
              <Button
                onClick={() => {
                  setEntryDialogOpen(false)
                  setPendingRider(null)
                  setEntryError(null)
                  setEntryMembershipCurrent(false)
                }}
                color="inherit"
              >
                Cancel
              </Button>
              <Button type="submit" variant="contained">
                Add Rider
              </Button>
            </DialogActions>
          </Box>
        )}
      </Dialog>

      {/* New Rider Dialog */}
      <Dialog
        open={newRiderDialogOpen}
        onClose={closeNewRiderDialog}
        maxWidth="sm"
        fullWidth
      >
        <Box
          component="form"
          onSubmit={(event) => {
            event.preventDefault()
            handleCreateNewRider()
          }}
        >
          <DialogTitle>Create New Rider</DialogTitle>
          <DialogContent sx={{ pt: 2 }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                fullWidth
                label="First Name"
                value={newRiderFirstName}
                onChange={(e) => {
                  setNewRiderFirstName(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <TextField
                fullWidth
                label="Last Name"
                value={newRiderLastName}
                onChange={(e) => {
                  setNewRiderLastName(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <TextField
                fullWidth
                label="License Number"
                value={newRiderLicense}
                onChange={(e) => {
                  setNewRiderLicense(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <TextField
                fullWidth
                select
                label="Club"
                value={newRiderClubSlug}
                onChange={(e) => {
                  setNewRiderClubSlug(e.target.value)
                  setNewRiderError(null)
                }}
              >
                {clubs.map((club) => (
                  <MenuItem key={club.slug} value={club.slug}>
                    {club.name}
                  </MenuItem>
                ))}
              </TextField>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={newRiderMembershipCurrent}
                    onChange={(event) => {
                      setNewRiderMembershipCurrent(event.target.checked)
                      setNewRiderError(null)
                    }}
                  />
                }
                label="Membership is current"
              />
              <TextField
                fullWidth
                label="Race Number"
                value={newRiderNumber}
                onChange={(e) => {
                  setNewRiderNumber(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Grade
                </Typography>
                <ToggleButtonGroup
                  exclusive
                  value={newRiderGrade}
                  onChange={(_, value) => {
                    if (value) {
                      setNewRiderGrade(value)
                      setNewRiderError(null)
                    }
                  }}
                  size="small"
                >
                  {gradeOptions.map((grade) => (
                    <ToggleButton key={grade} value={grade}>
                      {grade}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </Box>
              <TextField
                fullWidth
                type="email"
                label="Email"
                value={newRiderEmail}
                onChange={(e) => {
                  setNewRiderEmail(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <TextField
                fullWidth
                label="Phone"
                value={newRiderPhone}
                onChange={(e) => {
                  setNewRiderPhone(e.target.value)
                  setNewRiderError(null)
                }}
              />
              <TextField
                fullWidth
                select
                label="Gender"
                value={newRiderGender}
                onChange={(e) => {
                  setNewRiderGender(e.target.value)
                  setNewRiderError(null)
                }}
              >
                <MenuItem value="">Select...</MenuItem>
                <MenuItem value="M">Male</MenuItem>
                <MenuItem value="F">Female</MenuItem>
              </TextField>
              <TextField
                fullWidth
                type="date"
                label="Date of Birth"
                value={newRiderDob}
                onChange={(e) => {
                  setNewRiderDob(e.target.value)
                  setNewRiderError(null)
                }}
                InputLabelProps={{ shrink: true }}
              />
              {newRiderError && <Alert severity="error">{newRiderError}</Alert>}
            </Box>
          </DialogContent>
          <DialogActions>
            <Button onClick={closeNewRiderDialog} color="inherit">
              Cancel
            </Button>
            <Button type="submit" variant="contained">
              Create Rider
            </Button>
          </DialogActions>
        </Box>
      </Dialog>

      {/* Action Buttons */}
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'center' }}>
        <Button onClick={() => navigate('/races')} color="inherit">
          Back to Races
        </Button>
      </Box>
    </Container>
  )
}

export default RaceEntryPage
