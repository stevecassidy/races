/**
 * ActionSidebar - expandable sidebar for data actions
 */

import React, { useState } from 'react'
import {
  Drawer,
  Box,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  Divider,
  Typography,
  CircularProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Checkbox,
  FormControlLabel,
} from '@mui/material'
import MenuIcon from '@mui/icons-material/Menu'
import PeopleIcon from '@mui/icons-material/People'
import DeleteSweepIcon from '@mui/icons-material/DeleteSweep'
import CloudDownloadIcon from '@mui/icons-material/CloudDownload'
import CloudUploadIcon from '@mui/icons-material/CloudUpload'
import { useRider, useEntry, useRace } from '../hooks/useContexts'

const drawerWidth = 260
const collapsedWidth = 64

const ActionSidebar: React.FC = () => {
  const [open, setOpen] = useState(true)
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [fullRiderRefresh, setFullRiderRefresh] = useState(false)
  const { loadRiders, loading, error, riders, loadingCount, loadingTotal } =
    useRider()
  const {
    entries,
    clearEntries,
    downloadEntries,
    uploadEntries,
    loading: entryLoading,
    error: entryError,
    uploadErrors,
  } = useEntry()
  const { selectedRace } = useRace()

  const handleLoadRiders = async () => {
    try {
      await loadRiders(fullRiderRefresh)
    } catch {
      // Error handled in context
    }
  }

  const handleClearEntries = () => {
    if (entries.length === 0) {
      return
    }

    setClearDialogOpen(true)
  }

  const handleConfirmClear = () => {
    clearEntries(selectedRace?.id)
    setClearDialogOpen(false)
  }

  const handleCancelClear = () => {
    setClearDialogOpen(false)
  }

  const handleDownloadEntries = async () => {
    if (!selectedRace || riders.length === 0) {
      return
    }

    try {
      await downloadEntries(selectedRace.id, selectedRace.club.slug, riders)
    } catch {
      // Error handled by context
    }
  }

  const handleUploadEntries = async () => {
    if (!selectedRace) {
      return
    }

    try {
      await uploadEntries(selectedRace.id, selectedRace.club.slug)
    } catch {
      // Error handled by context
    }
  }

  return (
    <>
      <Dialog
        open={clearDialogOpen}
        onClose={handleCancelClear}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>Clear all entries?</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="textSecondary">
            This will remove all {entries.length}{' '}
            {entries.length === 1 ? 'entry' : 'entries'} from the current list.
            This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCancelClear}>Cancel</Button>
          <Button
            onClick={handleConfirmClear}
            color="error"
            variant="contained"
          >
            Clear Entries
          </Button>
        </DialogActions>
      </Dialog>

      <Drawer
        variant="permanent"
        open={open}
        sx={{
          width: open ? drawerWidth : collapsedWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: open ? drawerWidth : collapsedWidth,
            overflowX: 'hidden',
            boxSizing: 'border-box',
          },
        }}
      >
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: open ? 'space-between' : 'center',
            p: 1,
          }}
        >
          {open && <Typography variant="subtitle1">Actions</Typography>}
          <IconButton onClick={() => setOpen((prev) => !prev)} size="small">
            <MenuIcon />
          </IconButton>
        </Box>
        <Divider />
        <List>
          <ListItem disablePadding sx={{ display: 'block' }}>
            <Tooltip
              title="Load riders from API"
              placement="right"
              disableHoverListener={open}
            >
              <ListItemButton
                onClick={handleLoadRiders}
                disabled={loading}
                sx={{
                  minHeight: 48,
                  justifyContent: open ? 'initial' : 'center',
                  px: 2.5,
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    mr: open ? 2 : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  {loading ? <CircularProgress size={20} /> : <PeopleIcon />}
                </ListItemIcon>
                {open && (
                  <ListItemText
                    primary="Load Riders"
                    secondary={
                      loading
                        ? `Loading ${loadingCount}${loadingTotal ? ` / ${loadingTotal}` : ''}`
                        : `${riders.length} cached`
                    }
                  />
                )}
              </ListItemButton>
            </Tooltip>
            {open && (
              <Box sx={{ px: 2.5, pb: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={fullRiderRefresh}
                      onChange={(event) =>
                        setFullRiderRefresh(event.target.checked)
                      }
                      disabled={loading}
                    />
                  }
                  label="Full rider reload"
                />
              </Box>
            )}
          </ListItem>
          <Divider />
          <ListItem disablePadding sx={{ display: 'block' }}>
            <Tooltip
              title="Download entries from server"
              placement="right"
              disableHoverListener={open}
            >
              <ListItemButton
                onClick={handleDownloadEntries}
                disabled={!selectedRace || riders.length === 0 || entryLoading}
                sx={{
                  minHeight: 48,
                  justifyContent: open ? 'initial' : 'center',
                  px: 2.5,
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    mr: open ? 2 : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  {entryLoading ? (
                    <CircularProgress size={20} />
                  ) : (
                    <CloudDownloadIcon />
                  )}
                </ListItemIcon>
                {open && (
                  <ListItemText
                    primary="Download Entries"
                    secondary={
                      selectedRace
                        ? `Race ${selectedRace.id}`
                        : 'No race selected'
                    }
                  />
                )}
              </ListItemButton>
            </Tooltip>
          </ListItem>
          <ListItem disablePadding sx={{ display: 'block' }}>
            <Tooltip
              title="Upload entries and results to server"
              placement="right"
              disableHoverListener={open}
            >
              <ListItemButton
                onClick={handleUploadEntries}
                disabled={!selectedRace || entries.length === 0 || entryLoading}
                sx={{
                  minHeight: 48,
                  justifyContent: open ? 'initial' : 'center',
                  px: 2.5,
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    mr: open ? 2 : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  {entryLoading ? (
                    <CircularProgress size={20} />
                  ) : (
                    <CloudUploadIcon />
                  )}
                </ListItemIcon>
                {open && (
                  <ListItemText
                    primary="Upload Entries/Results"
                    secondary={
                      entries.length
                        ? `${entries.length} entries`
                        : 'No entries'
                    }
                  />
                )}
              </ListItemButton>
            </Tooltip>
          </ListItem>
          <Divider />
          <ListItem disablePadding sx={{ display: 'block' }}>
            <Tooltip
              title="Clear current entries"
              placement="right"
              disableHoverListener={open}
            >
              <ListItemButton
                onClick={handleClearEntries}
                disabled={entries.length === 0}
                sx={{
                  minHeight: 48,
                  justifyContent: open ? 'initial' : 'center',
                  px: 2.5,
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    mr: open ? 2 : 'auto',
                    justifyContent: 'center',
                  }}
                >
                  <DeleteSweepIcon />
                </ListItemIcon>
                {open && (
                  <ListItemText
                    primary="Clear Entries"
                    secondary={
                      entries.length
                        ? `${entries.length} in list`
                        : 'No entries'
                    }
                  />
                )}
              </ListItemButton>
            </Tooltip>
          </ListItem>
        </List>
        {open && error && (
          <Box sx={{ p: 2 }}>
            <Alert severity="error">{error}</Alert>
          </Box>
        )}
        {open && entryError && (
          <Box sx={{ p: 2 }}>
            <Alert severity="error">{entryError}</Alert>
          </Box>
        )}
        {open && uploadErrors.length > 0 && (
          <Box sx={{ p: 2 }}>
            <Alert severity="warning">
              Upload completed with {uploadErrors.length} warning(s):
              <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                {uploadErrors.map((e, i) => (
                  <li key={i}>
                    {e.code} ({e.ref}): {e.message}
                  </li>
                ))}
              </ul>
            </Alert>
          </Box>
        )}
      </Drawer>
    </>
  )
}

export default ActionSidebar
