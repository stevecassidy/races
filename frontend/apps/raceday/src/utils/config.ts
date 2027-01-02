/**
 * Environment configuration
 */

// Same-origin by default: Django serves this app at /raceday/ and the API at
// /api/v1/, so relative URLs keep the httpOnly refresh-cookie flow
// same-origin. In dev the Vite server proxies /api to the Django dev server
// (see vite.config.ts). VITE_API_BASE_URL overrides for special setups.
export const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL || ''
