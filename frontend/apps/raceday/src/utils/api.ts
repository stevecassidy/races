/**
 * API transport for the v1 contract.
 *
 * A same-origin axios instance; wire types come from the generated client
 * (@cabici/api-client) — no hand-written API shapes in the app.
 *
 * Auth (checklist 2.3 decision): the JWT access token lives in memory only;
 * the refresh token is the server's httpOnly cookie. A 401 triggers one
 * refresh via the cookie (CSRF-protected) and retries the request.
 */

import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios'
import type { components, paths } from '@cabici/api-client'
import { API_BASE_URL } from './config'

export type { components, paths }

/** Convenience alias for generated schema types. */
export type Schema<T extends keyof components['schemas']> =
  components['schemas'][T]

let accessToken: string | null = null
let refreshPromise: Promise<string | null> | null = null

export function setAccessToken(token: string | null): void {
  accessToken = token
}

export function getAccessToken(): string | null {
  return accessToken
}

/** The Django csrftoken cookie value, sent as X-CSRFToken on writes. */
export function getCsrfToken(): string | null {
  if (typeof document === 'undefined') return null
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : null
}

/** Reduce an absolute `next` link to a path usable with this client's baseURL. */
export function stripOrigin(url: string): string {
  if (!/^https?:\/\//i.test(url)) return url
  const parsed = new URL(url)
  return parsed.pathname + parsed.search
}

/** POST /api/v1/auth/token/refresh/ using the httpOnly cookie; returns the new access token. */
export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const client = axios.create({
          baseURL: baseUrlOverride ?? (API_BASE_URL || undefined),
          withCredentials: true,
        })
        const headers: Record<string, string> = {}
        const csrf = getCsrfToken()
        if (csrf) headers['X-CSRFToken'] = csrf
        const response = await client.post<Schema<'TokenRefresh'>>(
          '/api/v1/auth/token/refresh/',
          {},
          { headers }
        )
        accessToken = response.data.access
        return accessToken
      } catch {
        setAccessToken(null)
        return null
      } finally {
        refreshPromise = null
      }
    })()
  }
  return refreshPromise
}

interface RetriedConfig extends InternalAxiosRequestConfig {
  __retried?: boolean
}

function createClient(): AxiosInstance {
  const client = axios.create({
    baseURL: baseUrlOverride ?? (API_BASE_URL || undefined),
    withCredentials: true,
    headers: { 'Content-Type': 'application/json' },
  })

  client.interceptors.request.use((config) => {
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`
    }
    const method = (config.method || 'get').toLowerCase()
    const csrf = getCsrfToken()
    if (csrf && method !== 'get' && method !== 'head' && method !== 'options') {
      config.headers['X-CSRFToken'] = csrf
    }
    return config
  })

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const original = error.config as RetriedConfig | undefined
      const isAuthEndpoint =
        original?.url?.includes('/api/v1/auth/token/') ?? false
      if (
        error.response?.status === 401 &&
        original &&
        !original.__retried &&
        !isAuthEndpoint
      ) {
        original.__retried = true
        const newToken = await refreshAccessToken()
        if (newToken) {
          original.headers.Authorization = `Bearer ${newToken}`
          return client(original)
        }
      }
      if (error.response?.status === 401 && typeof window !== 'undefined') {
        setAccessToken(null)
        window.location.href = '/raceday/login'
      }
      return Promise.reject(error)
    }
  )

  return client
}

let apiClient: AxiosInstance | null = null
let baseUrlOverride: string | null = null

/** Test hook: point the singleton client at another base URL and reset it. */
export function setApiBaseUrl(url: string | null): void {
  baseUrlOverride = url
  apiClient = null
}

export function getApiClient(): AxiosInstance {
  if (!apiClient) {
    apiClient = createClient()
  }
  return apiClient
}
