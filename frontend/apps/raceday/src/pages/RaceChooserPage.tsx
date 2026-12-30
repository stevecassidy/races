/**
 * RaceChooserPage - list and select races
 */

import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Container,
  Box,
  Typography,
  Button,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Paper,
  CircularProgress,
  Alert,
  Chip,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material'
import { useRace } from '../hooks/useContexts'
import { useAuth } from '../hooks/useContexts'
import { useEntry } from '../hooks/useContexts'
import { RaceService } from '../services/RaceService'
import { Race } from '../types/models'

const RaceChooserPage: React.FC = () => {
  const navigate = useNavigate()
  const { races, selectedRace, loadRaces, selectRace, loading, error } =
    useRace()
  const { user } = useAuth()
  const { entries, clearEntries } = useEntry()
  const [pendingRace, setPendingRace] = useState<Race | null>(null)
  const [switchDialogOpen, setSwitchDialogOpen] = useState(false)

  useEffect(() => {
    if (user?.club && races.length === 0) {
      loadRaces(user.club)
    }
  }, [user?.club, races.length, loadRaces])

  const handleSelectRace = (race: Race) => {
    if (entries.length > 0 && selectedRace?.id !== race.id) {
      setPendingRace(race)
      setSwitchDialogOpen(true)
      return
    }

    selectRace(race)
    navigate('/entries')
  }

  const handleSwitchRace = (clearExisting: boolean) => {
    if (!pendingRace) {
      return
    }

    if (clearExisting) {
      clearEntries(selectedRace?.id)
    }

    selectRace(pendingRace)
    setSwitchDialogOpen(false)
    setPendingRace(null)
    navigate('/entries')
  }

  const handleCancelSwitch = () => {
    setSwitchDialogOpen(false)
    setPendingRace(null)
  }

  const upcomingRaces = RaceService.filterUpcoming(races)
  const pastRaces = RaceService.filterPast(races)

  if (loading) {
    return (
      <Container maxWidth="md" sx={{ py: 4 }}>
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
          <CircularProgress />
        </Box>
      </Container>
    )
  }

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Dialog
        open={switchDialogOpen}
        onClose={handleCancelSwitch}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Switch race?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="textSecondary">
            You already have entries loaded. What would you like to do with
            them?
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelSwitch} color="inherit">
            Cancel
          </Button>
          <Button onClick={() => handleSwitchRace(false)}>Keep Entries</Button>
          <Button
            onClick={() => handleSwitchRace(true)}
            color="error"
            variant="contained"
          >
            Clear Entries
          </Button>
        </DialogActions>
      </Dialog>

      <Typography variant="h4" sx={{ mb: 1 }}>
        Select a Race
      </Typography>
      <Typography color="textSecondary" sx={{ mb: 3 }}>
        Club: <strong>{user?.club}</strong>
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {races.length === 0 ? (
        <Paper sx={{ p: 3 }}>
          <Typography color="textSecondary">
            No races available for {user?.club}
          </Typography>
        </Paper>
      ) : (
        <>
          {upcomingRaces.length > 0 && (
            <Box sx={{ mb: 4 }}>
              <Typography variant="h5" sx={{ mb: 2 }}>
                Upcoming Races
              </Typography>
              <List sx={{ bgcolor: 'background.paper', borderRadius: 1 }}>
                {upcomingRaces.map((race) => (
                  <ListItem key={race.id} disablePadding>
                    <ListItemButton
                      onClick={() => handleSelectRace(race)}
                      selected={selectedRace?.id === race.id}
                    >
                      <ListItemText
                        disableTypography
                        primary={
                          <Stack
                            direction="row"
                            spacing={1}
                            alignItems="center"
                          >
                            <Typography variant="subtitle1" component="span">
                              {race.title}
                            </Typography>
                            <Chip
                              label={race.category.display}
                              size="small"
                              variant="outlined"
                            />
                          </Stack>
                        }
                        secondary={
                          <Stack spacing={0.5}>
                            <Typography
                              variant="body2"
                              color="textSecondary"
                              component="span"
                            >
                              {new Date(race.date).toLocaleDateString()} •{' '}
                              {race.location.name}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="textSecondary"
                              component="span"
                            >
                              Sign-on: {race.signontime} • Start:{' '}
                              {race.starttime}
                            </Typography>
                          </Stack>
                        }
                      />
                      <Button
                        variant="contained"
                        size="small"
                        onClick={() => handleSelectRace(race)}
                      >
                        Select
                      </Button>
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            </Box>
          )}

          {pastRaces.length > 0 && (
            <Box>
              <Typography variant="h5" sx={{ mb: 2 }}>
                Past Races
              </Typography>
              <List sx={{ bgcolor: 'background.paper', borderRadius: 1 }}>
                {pastRaces.slice(0, 10).map((race) => (
                  <ListItem key={race.id} disablePadding>
                    <ListItemButton
                      onClick={() => handleSelectRace(race)}
                      selected={selectedRace?.id === race.id}
                    >
                      <ListItemText
                        disableTypography
                        primary={
                          <Stack
                            direction="row"
                            spacing={1}
                            alignItems="center"
                          >
                            <Typography variant="subtitle1" component="span">
                              {race.title}
                            </Typography>
                            <Chip
                              label={race.category.display}
                              size="small"
                              variant="outlined"
                            />
                          </Stack>
                        }
                        secondary={
                          <Stack spacing={0.5}>
                            <Typography
                              variant="body2"
                              color="textSecondary"
                              component="span"
                            >
                              {new Date(race.date).toLocaleDateString()} •{' '}
                              {race.location.name}
                            </Typography>
                            <Typography
                              variant="caption"
                              color="textSecondary"
                              component="span"
                            >
                              Sign-on: {race.signontime} • Start:{' '}
                              {race.starttime}
                            </Typography>
                          </Stack>
                        }
                      />
                      <Button
                        variant="contained"
                        size="small"
                        onClick={() => handleSelectRace(race)}
                      >
                        Select
                      </Button>
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            </Box>
          )}
        </>
      )}
    </Container>
  )
}

export default RaceChooserPage
