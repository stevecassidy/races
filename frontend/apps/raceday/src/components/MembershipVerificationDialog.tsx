/**
 * MembershipVerificationDialog - verify/update rider membership
 */

import React, { useState } from 'react'
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Box,
  TextField,
  Typography,
  Button,
  Alert,
} from '@mui/material'
import { Rider } from '../types/models'
import { isValidMemberDate, formatDateToString } from '../utils/membershipUtils'

interface MembershipVerificationDialogProps {
  open: boolean
  rider: Rider | null
  onConfirm: (memberDate: string) => void
  onCancel: () => void
}

const MembershipVerificationDialog: React.FC<
  MembershipVerificationDialogProps
> = ({ open, rider, onConfirm, onCancel }) => {
  const [memberDate, setMemberDate] = useState<string>('')
  const [error, setError] = useState<string | null>(null)

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
    setMemberDate(value)
    setError(null)
  }

  const handleConfirm = () => {
    if (!memberDate.trim()) {
      setError('Please enter a membership date')
      return
    }

    if (!isValidMemberDate(memberDate)) {
      setError(
        'Invalid date. Please use YYYY-MM-DD format and ensure date is today or later.'
      )
      return
    }

    onConfirm(memberDate)
    setMemberDate('')
    setError(null)
  }

  const handleCancel = () => {
    setMemberDate('')
    setError(null)
    onCancel()
  }

  const riderName = rider
    ? `${rider.first_name || ''} ${rider.last_name || ''}`.trim() ||
      `ID: ${rider.id}`
    : 'Unknown'

  return (
    <Dialog open={open} maxWidth="sm" fullWidth>
      <DialogTitle>Verify Membership</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <Alert severity="info">
            <Typography variant="body2">
              Rider <strong>{riderName}</strong> does not have current race
              membership. Please enter their membership expiry date from their
              membership card.
            </Typography>
          </Alert>

          <TextField
            fullWidth
            label="Membership Date"
            type="date"
            value={memberDate}
            onChange={handleDateChange}
            InputLabelProps={{ shrink: true }}
            inputProps={{ min: formatDateToString(new Date()) }}
            error={!!error}
            helperText={error || 'Format: YYYY-MM-DD (must be today or later)'}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button onClick={handleCancel} color="inherit">
          Cancel
        </Button>
        <Button onClick={handleConfirm} variant="contained">
          Verify & Add
        </Button>
      </DialogActions>
    </Dialog>
  )
}

export default MembershipVerificationDialog
