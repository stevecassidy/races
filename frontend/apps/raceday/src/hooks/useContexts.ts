/**
 * Custom hooks for using context
 */

import { useContext } from 'react'
import { AuthContext, AuthContextType } from '../context/AuthContext'
import { RaceContext, RaceContextType } from '../context/RaceContext'
import { RiderContext, RiderContextType } from '../context/RiderContext'
import { ClubContext, ClubContextType } from '../context/ClubContext'
import { EntryContext, EntryContextType } from '../context/EntryContext'

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export function useRace(): RaceContextType {
  const context = useContext(RaceContext)
  if (!context) {
    throw new Error('useRace must be used within a RaceProvider')
  }
  return context
}

export function useRider(): RiderContextType {
  const context = useContext(RiderContext)
  if (!context) {
    throw new Error('useRider must be used within a RiderProvider')
  }
  return context
}

export function useClub(): ClubContextType {
  const context = useContext(ClubContext)
  if (!context) {
    throw new Error('useClub must be used within a ClubProvider')
  }
  return context
}

export function useEntry(): EntryContextType {
  const context = useContext(EntryContext)
  if (!context) {
    throw new Error('useEntry must be used within an EntryProvider')
  }
  return context
}
