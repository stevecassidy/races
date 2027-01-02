/**
 * Entry Service - race-day download/upload against the v1 race-day contract
 * (docs/api-contract.md § Race-day contract):
 *
 *   GET  /api/v1/clubs/{club_slug}/races/{race_id}/entries/
 *   POST /api/v1/clubs/{club_slug}/races/{race_id}/results/upload/
 *
 * Entries are keyed by `rider_id` on download (D2) and uploads use the
 * `newriders`/`updatedriders` keys natively (D1); server `errors[]` are
 * returned to the caller to surface (D4).
 */

import {
  ApiRaceEntries,
  ApiResultUpload,
  ApiResultUploadResponse,
} from '../types/models'
import { getApiClient } from '../utils/api'

export class EntryService {
  static async downloadEntries(
    clubSlug: string,
    raceId: number
  ): Promise<ApiRaceEntries> {
    const api = getApiClient()
    const response = await api.get<ApiRaceEntries>(
      `/api/v1/clubs/${encodeURIComponent(clubSlug)}/races/${raceId}/entries/`
    )
    return response.data
  }

  static async uploadEntries(
    clubSlug: string,
    raceId: number,
    payload: ApiResultUpload
  ): Promise<ApiResultUploadResponse> {
    const api = getApiClient()
    const response = await api.post<ApiResultUploadResponse>(
      `/api/v1/clubs/${encodeURIComponent(clubSlug)}/races/${raceId}/results/upload/`,
      payload
    )
    return response.data
  }
}
