/**
 * Auth Context - manages the JWT session.
 *
 * v1 auth (checklist 2.3): login posts username+password to
 * /api/v1/auth/token/; the access token is held in memory only and the
 * refresh token is the server's httpOnly cookie. On reload the context
 * bootstraps by refreshing from the cookie and loading /api/v1/auth/me/.
 */

import React, { createContext, useState, useCallback, useEffect } from 'react'
import { ApiAuthProfile, Club, User } from '../types/models'
import {
  getApiClient,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '../utils/api'

export interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  loading: boolean
  error: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

interface AuthProviderProps {
  children: React.ReactNode
}

async function fetchProfile(): Promise<User> {
  const api = getApiClient()
  const me = await api.get<ApiAuthProfile>('/api/v1/auth/me/')
  // Resolve the club slug from the clubs catalogue (profile carries club_id)
  let clubSlug = ''
  try {
    const clubsResponse = await api.get<{ results: Club[] }>(
      '/api/v1/clubs/?page_size=1000'
    )
    const club = clubsResponse.data.results.find(
      (c) => c.id === me.data.club_id
    )
    clubSlug = club?.slug ?? ''
  } catch {
    // club resolution is best-effort; the club list is reloaded by ClubContext
  }
  const profile = me.data
  return {
    id: profile.id,
    username: profile.username,
    email: profile.email ?? '',
    first_name: profile.first_name ?? '',
    last_name: profile.last_name ?? '',
    club: clubSlug,
    official: profile.official,
  }
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null)
  // true while the initial cookie-refresh bootstrap runs
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Bootstrap the session from the httpOnly refresh cookie
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const token = await refreshAccessToken()
      if (cancelled) return
      if (token) {
        try {
          const profile = await fetchProfile()
          if (!cancelled) setUser(profile)
        } catch {
          if (!cancelled) setAccessToken(null)
        }
      }
      if (!cancelled) setLoading(false)
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(
    async (email: string, password: string): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const api = getApiClient()
        // usernames are email addresses in this system
        const response = await api.post<{ access: string }>(
          '/api/v1/auth/token/',
          {
            username: email,
            password,
          }
        )
        setAccessToken(response.data.access)
        const profile = await fetchProfile()
        setUser(profile)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Login failed. Please try again.'
        setError(message)
        setAccessToken(null)
        throw err
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const logout = useCallback(async (): Promise<void> => {
    try {
      if (getAccessToken()) {
        await getApiClient().post('/api/v1/auth/logout/', {})
      }
    } catch {
      // best-effort: clear local state regardless
    }
    setAccessToken(null)
    setUser(null)
    setError(null)
  }, [])

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user && !!getAccessToken(),
    loading,
    error,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
