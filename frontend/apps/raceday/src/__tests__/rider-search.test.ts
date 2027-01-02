import { describe, expect, it } from 'vitest'
import { Rider } from '../types/models'
import { riderMatchesSearch } from '../utils/helpers'

const rider: Rider = {
  id: 1,
  first_name: 'Ian J',
  last_name: 'Thomas',
  licenceno: 'NSW-12345',
  classification: 'A',
  grades: {},
}

describe('riderMatchesSearch', () => {
  it('matches all query terms across a name with a middle initial', () => {
    expect(riderMatchesSearch(rider, 'Ian Thomas')).toBe(true)
  })

  it('rejects riders that only match one of multiple terms', () => {
    expect(riderMatchesSearch(rider, 'Ian Smith')).toBe(false)
  })

  it('matches partial terms only at the start of name words', () => {
    expect(riderMatchesSearch(rider, 'ian tho')).toBe(true)
    expect(riderMatchesSearch(rider, 'ori')).toBe(false)
  })

  it('supports partial licence numbers', () => {
    expect(riderMatchesSearch(rider, '12345')).toBe(true)
    expect(riderMatchesSearch(rider, 'NSW 234')).toBe(true)
  })

  it('matches names without regard to case or accents', () => {
    expect(riderMatchesSearch({ ...rider, first_name: 'José' }, 'JOSE')).toBe(
      true
    )
  })
})
