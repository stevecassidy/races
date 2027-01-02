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

import type {
  ApiRaceEntries,
  ApiResultUpload,
  ApiResultUploadResponse,
} from '../types/models'
import { getApi, unwrap } from '../utils/api'

export class EntryService {
  static async downloadEntries(
    clubSlug: string,
    raceId: number
  ): Promise<ApiRaceEntries> {
    return unwrap(
      await getApi().GET('/api/v1/clubs/{club_slug}/races/{race_pk}/entries/', {
        params: { path: { club_slug: clubSlug, race_pk: raceId } },
      })
    )
  }

  static async uploadEntries(
    clubSlug: string,
    raceId: number,
    payload: ApiResultUpload
  ): Promise<ApiResultUploadResponse> {
    return unwrap(
      await getApi().POST(
        '/api/v1/clubs/{club_slug}/races/{race_pk}/results/upload/',
        {
          params: { path: { club_slug: clubSlug, race_pk: raceId } },
          body: payload,
        }
      )
    )
  }
}
