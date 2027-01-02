/**
 * Entry Service - upload/download race entries
 */

import { Entry, UploadPayload, RiderIdMapping } from '../types/models'
import { getApiClient } from '../utils/api'

interface UploadResponse {
  message?: string
  errors?: unknown[]
  ridermap?: RiderIdMapping
  mapping?: RiderIdMapping
}

export class EntryService {
  static async downloadEntries(raceId: number): Promise<Entry[]> {
    const api = getApiClient()
    const response = await api.get<Entry[]>('/api/raceresults/', {
      params: { race: raceId },
    })
    return response.data
  }

  static async uploadEntries(
    payload: UploadPayload
  ): Promise<RiderIdMapping | null> {
    const api = getApiClient()
    const response = await api.post<UploadResponse>(
      '/api/raceresults/',
      payload
    )

    const data = response.data
    if (!data || typeof data === 'string') {
      return null
    }

    if (data.ridermap && typeof data.ridermap === 'object') {
      return data.ridermap
    }

    if (data.mapping && typeof data.mapping === 'object') {
      return data.mapping
    }

    return null
  }
}
