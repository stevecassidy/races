import createClient from 'openapi-fetch'
import type { paths } from './api.gen'

/**
 * Factory for the typed v1 API client. Every method on the returned client
 * (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`) is keyed by the OpenAPI path literal,
 * so path typos, missing path params, wrong query params, request bodies and
 * response shapes are all compile-time errors — callers never annotate the
 * result by hand (checklist 3.2/4.7).
 *
 * ```ts
 * const api = createApiClient({ baseUrl: window.location.origin, credentials: 'include' })
 * const { data, error } = await api.GET('/api/v1/clubs/{club_slug}/races/', {
 *   params: { path: { club_slug: 'wmcc' }, query: { status: 'completed' } },
 * })
 * ```
 */
export const createApiClient = createClient<paths>
