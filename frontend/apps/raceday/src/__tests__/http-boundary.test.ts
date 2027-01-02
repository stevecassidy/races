// @vitest-environment node
/**
 * HTTP-boundary regression tests for the race-day contract (checklist 4.7).
 *
 * These run the real openapi-fetch transport against a real local HTTP server —
 * no mocked service layer — so a wire-shape mismatch (the class of bug that
 * let D1/D2 survive both old test suites) fails here:
 *
 *   D1: uploads must send `newriders` / `updatedriders` keys natively
 *   D2: downloads must map entries by `rider_id`, never a display string
 *   D4: the server's coded `errors[]` must reach the caller
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createServer, Server } from 'node:http'
import { AddressInfo } from 'node:net'
import { setAccessToken, setApiBaseUrl } from '../utils/api'
import { EntryService } from '../services/EntryService'
import {
  buildUploadPayload,
  mapDownloadedEntries,
} from '../context/EntryContext'
import { Rider } from '../types/models'

const CLUB = 'WaratahMastersCC'
const RACE_ID = 3637

interface CapturedRequest {
  method: string
  url: string
  authorization: string | undefined
  body: Record<string, unknown>
}

const captured: CapturedRequest[] = []
let server: Server
let baseUrl: string

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', () => {
      const body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {}
      captured.push({
        method: req.method ?? '',
        url: req.url ?? '',
        authorization: req.headers.authorization,
        body,
      })
      res.setHeader('Content-Type', 'application/json')

      if (
        req.method === 'GET' &&
        req.url === `/api/v1/clubs/${CLUB}/races/${RACE_ID}/entries/`
      ) {
        res.end(
          JSON.stringify({
            race_id: RACE_ID,
            results_count: 2,
            results_uploaded_at: '2026-08-29T09:30:00Z',
            entries: [
              {
                rider_id: 101,
                rider_name: 'Alice Able',
                club_slug: CLUB,
                grade: 'A',
                usual_grade: 'B',
                grade_change: true,
                number: 11,
                place: 1,
                dnf: false,
              },
              {
                // a display string that must NOT be used as a key (D2)
                rider_id: 102,
                rider_name: 'Bob Baker',
                club_slug: CLUB,
                grade: 'A',
                usual_grade: 'A',
                grade_change: false,
                number: 22,
                place: null,
                dnf: true,
              },
            ],
          })
        )
        return
      }

      if (
        req.method === 'POST' &&
        req.url === `/api/v1/clubs/${CLUB}/races/${RACE_ID}/results/upload/`
      ) {
        res.end(
          JSON.stringify({
            ridermap: { ID1234567: 16567 },
            created: 1,
            deleted: 0,
            results_count: 3,
            results_uploaded_at: '2026-08-29T10:05:00Z',
            errors: [
              {
                code: 'unknown_club',
                message: "Unknown club 'XXX'",
                ref: 'ID1234567',
              },
            ],
          })
        )
        return
      }

      res.statusCode = 404
      res.end(JSON.stringify({ detail: 'not found' }))
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  baseUrl = `http://127.0.0.1:${port}`
  setApiBaseUrl(baseUrl)
  setAccessToken('test-access-token')
})

afterAll(async () => {
  setApiBaseUrl(null)
  setAccessToken(null)
  await new Promise((resolve) => server.close(resolve))
})

const riderA: Rider = {
  id: 101,
  first_name: 'Alice',
  last_name: 'Able',
  club: 'Waratah Masters CC',
  clubslug: CLUB,
  licenceno: 'LIC101',
  classification: 'A',
  member_category: 'Race',
  member_date: '2026-12-31',
  grades: { [CLUB]: 'B' },
}

const riderB: Rider = {
  id: 102,
  first_name: 'Bob',
  last_name: 'Baker',
  clubslug: CLUB,
  licenceno: 'LIC102',
  classification: 'A',
  grades: { [CLUB]: 'A' },
}

const newRider: Rider = {
  id: 'ID1234567',
  first_name: 'New',
  last_name: 'Rider',
  clubslug: 'XXX',
  licenceno: 'LICNEW',
  classification: 'unknown',
  member_category: 'Race',
  member_date: '2026-12-31',
  verifiedMemberDate: '2026-12-31',
  grades: { [CLUB]: 'A' },
}

describe('race-day contract over real HTTP', () => {
  it('download maps entries by rider_id through the wire (D2)', async () => {
    const download = await EntryService.downloadEntries(CLUB, RACE_ID)

    const req = captured.find((c) => c.method === 'GET')
    expect(req?.url).toBe(`/api/v1/clubs/${CLUB}/races/${RACE_ID}/entries/`)
    expect(req?.authorization).toBe('Bearer test-access-token')

    const entries = mapDownloadedEntries(download, [riderA, riderB])
    // both riders found via rider_id; names are display-only
    expect(entries.map((e) => e.rider.id)).toEqual([101, 102])
    expect(entries[0]).toMatchObject({
      number: '11',
      grade: 'A',
      gradeChange: true,
      place: 1,
    })
    expect(entries[1]).toMatchObject({ number: '22', gradeChange: false })
    expect(entries[1].place).toBeUndefined()
  })

  it('upload sends newriders/updatedriders natively and returns errors[] (D1, D4)', async () => {
    const payload = buildUploadPayload(
      [
        {
          rider: riderA,
          number: '11',
          grade: 'A',
          gradeChange: true,
          place: 1,
        },
        { rider: newRider, number: '12', grade: 'A', gradeChange: false },
      ],
      [newRider],
      [{ ...riderA, verifiedMemberDate: '2026-12-31' }],
      CLUB
    )

    const response = await EntryService.uploadEntries(CLUB, RACE_ID, payload)

    const req = captured.find((c) => c.method === 'POST')
    expect(req?.url).toBe(
      `/api/v1/clubs/${CLUB}/races/${RACE_ID}/results/upload/`
    )
    expect(req?.authorization).toBe('Bearer test-access-token')

    // D1: the v1 contract keys are newriders/updatedriders/entries
    expect(req?.body).not.toHaveProperty('riders')
    expect(req?.body).not.toHaveProperty('race')
    expect(req?.body).toHaveProperty('newriders')
    expect(req?.body).toHaveProperty('updatedriders')
    expect(req?.body).toHaveProperty('entries')

    const body = req?.body as {
      newriders: { temp_id: string }[]
      updatedriders: { id: number }[]
      entries: { rider: string }[]
    }
    expect(body.newriders[0].temp_id).toBe('ID1234567')
    expect(body.updatedriders[0].id).toBe(101)
    // entries reference the new rider by temp_id, existing riders by id
    expect(body.entries.map((e) => e.rider).sort()).toEqual([
      '101',
      'ID1234567',
    ])

    // D4: coded errors come back to the caller, not discarded
    expect(response.errors).toEqual([
      { code: 'unknown_club', message: "Unknown club 'XXX'", ref: 'ID1234567' },
    ])
    expect(response.ridermap).toEqual({ ID1234567: 16567 })
    expect(response.results_count).toBe(3)
  })
})
