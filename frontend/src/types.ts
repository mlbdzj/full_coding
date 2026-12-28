export const CATEGORIES = ['旅行', '出差', '探亲', '其他'] as const
export type Category = (typeof CATEGORIES)[number]

export const TOTAL_PROVINCES = 34

export type City = {
  name: string
  adcode: number
  province: string
  lng: number
  lat: number
}

export type Visit = {
  id: number
  province: string
  city: string
  place: string
  visitedMonth: string
  category: Category
  rating: number | null
  note: string
  createdAt: string
  updatedAt: string
}

export type VisitInput = Omit<Visit, 'id' | 'createdAt' | 'updatedAt'>
export type VisitPatch = Partial<VisitInput>

export const RELEASE_NODE_STATUSES = [
  'pending',
  'complete',
  'verify',
  'launch',
] as const
export type ReleaseNodeStatus = (typeof RELEASE_NODE_STATUSES)[number]

export const RELEASE_NODE_PROGRESSES = ['normal', 'risk', 'delayed'] as const
export type ReleaseNodeProgress = (typeof RELEASE_NODE_PROGRESSES)[number]

export const RELEASE_ITEM_TYPES = ['development', 'operations'] as const
export type ReleaseItemType = (typeof RELEASE_ITEM_TYPES)[number]

export type ReleaseItem = {
  id: string
  title: string
  owner: string
  plannedDate: string | null
  status: ReleaseNodeStatus
  itemType: ReleaseItemType
  progress: ReleaseNodeProgress
  isToday: boolean
}

export type ReleaseReport = {
  weekStart: string
  items: ReleaseItem[]
  createdAt: string
  updatedAt: string
}

export type ReleaseReportUpdate = Pick<ReleaseReport, 'items'>

export type ReleaseReportSummary = {
  weekStart: string
  itemCount: number
  updatedAt: string
}

export type ReleaseReportCreate = {
  weekStart: string
  copyFromWeek: string | null
}
