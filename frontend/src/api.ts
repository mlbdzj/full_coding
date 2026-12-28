import type {
  ReleaseReport,
  ReleaseReportCreate,
  ReleaseReportSummary,
  ReleaseReportUpdate,
  Visit,
  VisitInput,
  VisitPatch,
} from './types'

const BASE = '/api/visits'
const REPORT_BASE = '/api/release-reports'
export const AUTH_REQUIRED_EVENT = 'personal-tool-auth-required'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init)
  if (!response.ok) {
    if (response.status === 401 && !url.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event(AUTH_REQUIRED_EVENT))
    }
    let message = `请求失败（${response.status}）`
    try {
      const body = (await response.json()) as { detail?: unknown }
      if (typeof body.detail === 'string') message = body.detail
    } catch {
      // 非 JSON 错误体，保留默认提示
    }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const listVisits = () => request<Visit[]>(BASE)

export const createVisit = (input: VisitInput) =>
  request<Visit>(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })

export const updateVisit = (id: number, patch: VisitPatch) =>
  request<Visit>(`${BASE}/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })

export const removeVisit = (id: number) =>
  request<void>(`${BASE}/${id}`, { method: 'DELETE' })

export const listReleaseReports = () =>
  request<ReleaseReportSummary[]>(REPORT_BASE)

export const getReleaseReport = (weekStart: string) =>
  request<ReleaseReport>(`${REPORT_BASE}/${weekStart}`)

export const createReleaseReport = (input: ReleaseReportCreate) =>
  request<ReleaseReport>(REPORT_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })

export const updateReleaseReport = (
  weekStart: string,
  input: ReleaseReportUpdate,
) =>
  request<ReleaseReport>(`${REPORT_BASE}/${weekStart}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })

export const removeReleaseReport = (weekStart: string) =>
  request<void>(`${REPORT_BASE}/${weekStart}`, { method: 'DELETE' })

export const getAuthStatus = () =>
  request<{ authenticated: boolean }>('/api/auth/status')

export const loginWithPassword = (password: string) =>
  request<void>('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  })

export const logoutSession = () =>
  request<void>('/api/auth/logout', { method: 'POST' })

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '请求失败'
}
