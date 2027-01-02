/**
 * Helper functions for business logic
 */

import { Rider } from '../types/models'

/**
 * Check if a rider is financial (membership not expired)
 */
export function isFinancial(rider: Rider): boolean {
  if (!rider.member_date) return false
  const today = new Date()
  const memberDate = new Date(rider.member_date)
  return memberDate >= today
}

/**
 * Get the grade for a rider in a specific club
 */
export function usualGrade(rider: Rider, clubslug: string): string {
  return rider.grades?.[clubslug] || 'unknown'
}

/**
 * Generate a temporary ID for new riders
 */
export function generateTempRiderId(): string {
  return 'ID' + Math.floor(1000000 + Math.random() * 9000000)
}

/**
 * Format a date to ISO string
 */
export function toISODate(date: Date): string {
  return date.toISOString().split('T')[0]
}

/**
 * Parse ISO date string to Date
 */
export function parseISODate(dateString: string): Date {
  return new Date(dateString + 'T00:00:00')
}

function searchTerms(value: string): string[] {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
}

/**
 * Match all search terms while allowing partial name terms and middle names.
 */
export function riderMatchesSearch(rider: Rider, search: string): boolean {
  const terms = searchTerms(search)
  if (terms.length === 0) return true

  const nameTerms = searchTerms(
    `${rider.first_name || ''} ${rider.last_name || ''}`
  )
  const license = searchTerms(rider.licenceno).join('')

  return terms.every(
    (term) =>
      nameTerms.some((nameTerm) => nameTerm.startsWith(term)) ||
      license.includes(term)
  )
}
