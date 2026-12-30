/**
 * API client with token injection
 */

import axios, { AxiosInstance, AxiosError } from 'axios'
import { API_BASE_URL, AUTH_HEADER_PREFIX } from './config'
import { localStorage } from './storage'

let apiClient: AxiosInstance | null = null

export function createApiClient(): AxiosInstance {
  const client = axios.create({
    baseURL: API_BASE_URL,
    headers: {
      'Content-Type': 'application/json',
    },
  })

  // Add request interceptor to inject auth token
  client.interceptors.request.use((config) => {
    const user = localStorage.user.get()
    if (user?.token) {
      config.headers.Authorization = `${AUTH_HEADER_PREFIX} ${user.token}`
    }
    return config
  })

  // Add response interceptor for error handling
  client.interceptors.response.use(
    (response) => response,
    (error: AxiosError) => {
      if (error.response?.status === 401) {
        // Clear auth and redirect to login
        localStorage.user.clear()
        window.location.href = '/login'
      }
      return Promise.reject(error)
    }
  )

  return client
}

export function getApiClient(): AxiosInstance {
  if (!apiClient) {
    apiClient = createApiClient()
  }
  return apiClient
}
