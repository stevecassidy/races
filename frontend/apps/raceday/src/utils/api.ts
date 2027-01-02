/**
 * API transport for the v1 contract, built on openapi-fetch: the typed client
 * from @cabici/api-client. Path literals, path/query params, request bodies
 * and response shapes are all compile-time checked against the generated
 * OpenAPI schema — callers never annotate a response by hand.
 *
 * Auth (checklist 2.3 decision): the JWT access token lives in memory only;
 * the refresh token is the server's httpOnly cookie. A 401 triggers one
 * refresh via the cookie (CSRF-protected) and retries the request through
 * client middleware (openapi-fetch's `onResponse` may return a replacement
 * Response).
 */

import { createApiClient } from '@cabici/api-client'
import type { components, paths } from '@cabici/api-client'
import { API_BASE_URL } from './config'

export type { components, paths }

/** Convenience alias for generated schema types. */
export type Schema<T extends keyof components['schemas']> =
  components['schemas'][T]

type ApiClient = ReturnType<typeof createApiClient>

/** Error thrown when the API answers with a non-2xx status. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly body: unknown
  ) {
    super(`API request failed with status ${status}`)
  }
}

/**
 * Unwrap a typed client result into its response data, throwing ApiError on a
 * non-2xx answer. openapi-fetch 0.17 has no `throwOnError`, so this is the
 * single place the `{data, error}` union is narrowed — the returned type is
 * the generated response schema for the called path.
 */
export function unwrap<R>(result: {
  data?: R
  error?: unknown
  response: Response
}): R {
  if (result.error !== undefined || result.data === undefined) {
    throw new ApiError(result.response.status, result.error)
  }
  return result.data
}

let accessToken: string | null = null
let refreshPromise: Promise<string | null> | null = null
let apiClient: ApiClient | null = null
let baseUrlOverride: string | null = null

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

function resolveBaseUrl(): string {
  return (
    baseUrlOverride ??
    API_BASE_URL ??
    (typeof window !== 'undefined' ? window.location.origin : '')
  )
}

/** POST /api/v1/auth/token/refresh/ using the httpOnly cookie; returns the new access token. */
export async function refreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        }
        const csrf = getCsrfToken()
        if (csrf) headers['X-CSRFToken'] = csrf
        const response = await fetch(
          `${resolveBaseUrl()}/api/v1/auth/token/refresh/`,
          {
            method: 'POST',
            credentials: 'include',
            headers,
            body: '{}',
          }
        )
        if (!response.ok)
          throw new ApiError(response.status, await response.text())
        const data = (await response.json()) as Schema<'TokenRefresh'>
        accessToken = data.access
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

function buildClient(): ApiClient {
  const client = createApiClient({
    baseUrl: resolveBaseUrl(),
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
  })

  client.use({
    onRequest({ request }) {
      if (accessToken) {
        request.headers.set('Authorization', `Bearer ${accessToken}`)
      }
      const method = request.method.toUpperCase()
      const csrf = getCsrfToken()
      if (
        csrf &&
        method !== 'GET' &&
        method !== 'HEAD' &&
        method !== 'OPTIONS'
      ) {
        request.headers.set('X-CSRFToken', csrf)
      }
      return request
    },
    async onResponse({ request, response }) {
      const isTokenEndpoint = request.url.includes('/api/v1/auth/token/')
      const alreadyRetried = request.headers.has('X-Retry')
      if (response.status === 401 && !isTokenEndpoint && !alreadyRetried) {
        const newToken = await refreshAccessToken()
        if (newToken) {
          const retry = request.clone()
          retry.headers.set('Authorization', `Bearer ${newToken}`)
          retry.headers.set('X-Retry', '1')
          return fetch(retry)
        }
      }
      if (response.status === 401 && typeof window !== 'undefined') {
        setAccessToken(null)
        window.location.href = '/raceday/login'
      }
      return response
    },
  })

  return client
}

/** Test hook: point the singleton client at another base URL and reset it. */
export function setApiBaseUrl(url: string | null): void {
  baseUrlOverride = url
  apiClient = null
}

export function getApi(): ApiClient {
  if (!apiClient) {
    apiClient = buildClient()
  }
  return apiClient
}

// --- Pagination helpers -----------------------------------------------------
//
// The v1 list envelope is {count, next, previous, results} where `next` is an
// absolute URL. Generated path keys are literals, so following `next` needs a
// runtime path + query — the only place the generated types are cast.

interface PaginatedEnvelope<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface PageRequest {
  path?: Record<string, string | number>
  query?: Record<string, string | number | undefined>
}

// openapi-fetch's GET is generic over the path literal; this is the erased
// shape used when the path is only known at runtime (pagination cursors).
type ErasedGet = (
  path: keyof paths,
  init?: { params?: PageRequest }
) => Promise<{ data?: unknown; error?: unknown; response: Response }>

/**
 * One typed-or-erased GET. Throws ApiError on a non-2xx response, so callers
 * get a narrowed `data` after the `error` check.
 */
export async function getPage<R>(
  path: keyof paths,
  request: PageRequest = {},
  api: ApiClient = getApi()
): Promise<R> {
  const { data, error, response } = await (api.GET as ErasedGet)(path, {
    params: request,
  })
  if (error !== undefined || data === undefined) {
    throw new ApiError(response.status, error)
  }
  return data as R
}

/**
 * Split an absolute `next` link from a paginated response into a generated
 * path key plus its query params.
 */
export function parseNextPage(next: string): {
  path: keyof paths
  query: Record<string, string>
} {
  const parsed = new URL(stripOrigin(next), 'http://cabici.invalid')
  return {
    path: parsed.pathname as keyof paths,
    query: Object.fromEntries(parsed.searchParams.entries()),
  }
}

/**
 * Fetch every page of a paginated list endpoint and return all results.
 * The first request uses `path`/`request`; later pages follow `next` links.
 */
export async function getAllPages<T>(
  path: keyof paths,
  request: PageRequest = {},
  api: ApiClient = getApi()
): Promise<T[]> {
  const all: T[] = []
  let currentPath: keyof paths = path
  let currentRequest: PageRequest = request
  for (;;) {
    const page = await getPage<PaginatedEnvelope<T>>(
      currentPath,
      currentRequest,
      api
    )
    all.push(...page.results)
    if (!page.next) return all
    const parsed = parseNextPage(page.next)
    currentPath = parsed.path
    currentRequest = { query: parsed.query }
  }
}
