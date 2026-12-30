/**
 * Auth Context - manages user authentication and session
 */

import React, { createContext, useState, useCallback } from 'react'
import { User } from '../types/models'
import { getApiClient } from '../utils/api'
import { localStorage } from '../utils/storage'

export interface AuthContextType {
  user: User | null
  isAuthenticated: boolean
  loading: boolean
  error: string | null
  login: (email: string, password: string) => Promise<void>
  logout: () => void
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined)

interface AuthProviderProps {
  children: React.ReactNode
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    return localStorage.user.get()
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const login = useCallback(
    async (email: string, password: string): Promise<void> => {
      setLoading(true)
      setError(null)
      try {
        const api = getApiClient()
        const response = await api.post<User>('/api/token-auth/', {
          email,
          password,
        })
        const userData = response.data
        setUser(userData)
        localStorage.user.set(userData)
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Login failed. Please try again.'
        setError(message)
        throw err
      } finally {
        setLoading(false)
      }
    },
    []
  )

  const logout = useCallback(() => {
    setUser(null)
    localStorage.user.clear()
    setError(null)
  }, [])

  const value: AuthContextType = {
    user,
    isAuthenticated: !!user,
    loading,
    error,
    login,
    logout,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
