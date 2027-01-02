/**
 * Membership utilities for rider validation
 */

import { Rider } from '../types/models'

/**
 * Check if a rider has current race membership
 * @param rider - The rider to check
 * @param today - Reference date (defaults to current date)
 * @returns true if member_category is 'race' and member_date >= today
 */
export function isCurrentMember(
  rider: Rider,
  today: Date = new Date()
): boolean {
  const effectiveDate = getEffectiveMemberDate(rider)
  if (!effectiveDate) {
    return false
  }

  const memberDate = new Date(effectiveDate)
  const todayNormalized = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  )
  const memberDateNormalized = new Date(
    memberDate.getFullYear(),
    memberDate.getMonth(),
    memberDate.getDate()
  )

  return memberDateNormalized >= todayNormalized
}

/**
 * Check if a rider needs membership verification
 * @param rider - The rider to check
 * @param today - Reference date (defaults to current date)
 * @returns true if rider is not a current member
 */
export function needsMembershipVerification(
  rider: Rider,
  today: Date = new Date()
): boolean {
  return !isCurrentMember(rider, today)
}

/**
 * Get membership status display
 * @param rider - The rider to check
 * @param today - Reference date (defaults to current date)
 * @returns "Current" or "Not Current"
 */
export function getMembershipStatus(
  rider: Rider,
  today: Date = new Date()
): string {
  return isCurrentMember(rider, today) ? 'Current' : 'Not Current'
}

/**
 * Validate a date string in YYYY-MM-DD format
 * @param dateString - Date string to validate
 * @returns true if valid date in past or present
 */
export function isValidMemberDate(dateString: string): boolean {
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/
  if (!dateRegex.test(dateString)) {
    return false
  }

  const date = new Date(dateString)
  if (isNaN(date.getTime())) {
    return false
  }

  // Must be in the future or today
  const today = new Date()
  const todayNormalized = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  )
  const dateNormalized = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  )

  return dateNormalized >= todayNormalized
}

/**
 * Format date to YYYY-MM-DD
 * @param date - Date object
 * @returns Formatted date string
 */
export function formatDateToString(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Get the effective member date for a rider (considering verification)
 * @param rider - The rider to check
 * @returns member_date or verifiedMemberDate if set, or undefined
 */
export function getEffectiveMemberDate(rider: Rider): string | undefined {
  return rider.verifiedMemberDate || rider.member_date
}
