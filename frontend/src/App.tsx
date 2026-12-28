import { useEffect, useMemo, useState } from 'react'
import ChinaMap from './components/ChinaMap'
import LockScreen from './components/LockScreen'
import ProvincePanel from './components/ProvincePanel'
import ReleaseReportPanel from './components/ReleaseReportPanel'
import {
  AUTH_REQUIRED_EVENT,
  createVisit,
  errorMessage,
  getAuthStatus,
  listVisits,
  logoutSession,
  removeVisit,
  updateVisit,
} from './api'
import { CITIES_BY_PROVINCE, CITY_INDEX } from './cities'
import { formatMonth, shortCity, shortProvince, sortVisits } from './format'
import {
  TOTAL_PROVINCES,
  type City,
  type Visit,
  type VisitInput,
} from './types'
import './App.css'

type Status = 'loading' | 'ready' | 'error'
type Selection = { province: string; city: string | null }
type View = 'map' | 'report'
type AuthState = 'checking' | 'locked' | 'unlocked'

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
      <rect
        x="5"
        y="10"
        width="14"
        height="10"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path
        d="M8 10V7a4 4 0 0 1 8 0v3"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
    </svg>
  )
}

export default function App() {
  const [authState, setAuthState] = useState<AuthState>('checking')

  useEffect(() => {
    let cancelled = false

    getAuthStatus()
      .then((result) => {
        if (!cancelled) {
          setAuthState(result.authenticated ? 'unlocked' : 'locked')
        }
      })
      .catch(() => {
        if (!cancelled) setAuthState('locked')
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const requireLock = () => setAuthState('locked')
    window.addEventListener(AUTH_REQUIRED_EVENT, requireLock)
    return () => window.removeEventListener(AUTH_REQUIRED_EVENT, requireLock)
  }, [])

  const lock = async () => {
    try {
      await logoutSession()
    } finally {
      setAuthState('locked')
    }
  }

  if (authState === 'checking') {
    return (
      <main className="auth-checking">
        <p>正在检查登录状态…</p>
      </main>
    )
  }

  if (authState === 'locked') {
    return <LockScreen onUnlocked={() => setAuthState('unlocked')} />
  }

  return <Workspace onLock={lock} />
}

function Workspace({ onLock }: { onLock: () => Promise<void> }) {
  const [view, setView] = useState<View>('report')
  const [locking, setLocking] = useState(false)
  const [visits, setVisits] = useState<Visit[]>([])
  const [selection, setSelection] = useState<Selection | null>(null)
  const [status, setStatus] = useState<Status>('loading')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    listVisits()
      .then((list) => {
        if (cancelled) return
        setVisits(sortVisits(list))
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(errorMessage(err))
        setStatus('error')
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const groups = useMemo(() => {
    const map = new Map<string, Visit[]>()
    for (const visit of visits) {
      const list = map.get(visit.province)
      if (list) {
        list.push(visit)
      } else {
        map.set(visit.province, [visit])
      }
    }
    return map
  }, [visits])

  const cityPoints = useMemo(() => {
    const points = new Map<string, { city: City; count: number }>()
    for (const visit of visits) {
      if (!visit.city) continue
      const city = CITY_INDEX.get(`${visit.province}|${visit.city}`)
      if (!city) continue
      const key = `${city.province}|${city.name}`
      const existing = points.get(key)
      if (existing) {
        existing.count += 1
      } else {
        points.set(key, { city, count: 1 })
      }
    }
    return [...points.values()]
  }, [visits])

  const visitedProvinces = useMemo(
    () =>
      [...groups.entries()]
        .map(([province, list]) => ({
          province,
          count: list.length,
          cities: new Set(
            list
              .map((visit) => visit.city)
              .filter((city): city is string => Boolean(city)),
          ).size,
        }))
        .sort(
          (a, b) =>
            b.count - a.count ||
            a.province.localeCompare(b.province, 'zh-CN'),
        ),
    [groups],
  )

  const save = async (input: VisitInput, editing: Visit | null) => {
    setBusy(true)
    try {
      const saved = editing
        ? await updateVisit(editing.id, input)
        : await createVisit(input)
      setVisits((previous) =>
        sortVisits(
          editing
            ? previous.map((visit) => (visit.id === saved.id ? saved : visit))
            : [...previous, saved],
        ),
      )
    } finally {
      setBusy(false)
    }
  }

  const remove = async (visit: Visit) => {
    setBusy(true)
    try {
      await removeVisit(visit.id)
      setVisits((previous) => previous.filter((item) => item.id !== visit.id))
    } finally {
      setBusy(false)
    }
  }

  const retry = () => {
    setStatus('loading')
    setError('')
    setReloadKey((key) => key + 1)
  }

  const selectedProvince = selection?.province ?? null
  const selectedCity = selection?.city ?? null
  const provinceVisits = selectedProvince
    ? (groups.get(selectedProvince) ?? [])
    : []
  const provinceCities = selectedProvince
    ? (CITIES_BY_PROVINCE.get(selectedProvince) ?? [])
    : []

  const selectProvince = (province: string) =>
    setSelection({ province, city: null })

  const selectCity = (city: City) =>
    setSelection({ province: city.province, city: city.name })

  const selectCityInProvince = (city: string | null) => {
    if (!selectedProvince) return
    setSelection({ province: selectedProvince, city })
  }

  const openVisit = (visit: Visit) =>
    setSelection({ province: visit.province, city: visit.city || null })

  const lock = async () => {
    if (locking) return
    setLocking(true)
    try {
      await onLock()
    } finally {
      setLocking(false)
    }
  }

  return (
    <div className="app">
      <div className="app-topbar">
        <nav className="app-nav" aria-label="功能导航">
        <button
          type="button"
          className={view === 'map' ? 'active' : ''}
          aria-current={view === 'map' ? 'page' : undefined}
          onClick={() => setView('map')}
        >
          人生轨迹地图
        </button>
        <button
          type="button"
          className={view === 'report' ? 'active' : ''}
          aria-current={view === 'report' ? 'page' : undefined}
          onClick={() => setView('report')}
        >
          需求上线报表
        </button>
        </nav>
        <button
          type="button"
          className="app-lock-button"
          disabled={locking}
          onClick={lock}
        >
          <LockIcon />
          {locking ? '锁定中…' : '锁定'}
        </button>
      </div>

      {view === 'report' ? (
        <main className="report-page">
          <ReleaseReportPanel />
        </main>
      ) : (
        <>
          <header className="app-header">
            <div>
              <h1>人生轨迹地图</h1>
              <p className="subtitle">点亮去过的省份和城市，记下当时的故事。</p>
            </div>
            <p className="stats">
              <span>
                <strong>{groups.size}</strong> / {TOTAL_PROVINCES} 个省级行政区
              </span>
              <span>
                <strong>{cityPoints.length}</strong> 个城市
              </span>
              <span>
                <strong>{visits.length}</strong> 条记录
              </span>
            </p>
          </header>

          {status === 'error' && (
            <div className="banner">
              <span>无法加载记录：{error}</span>
              <button type="button" onClick={retry}>
                重试
              </button>
            </div>
          )}

          <main className="layout">
        <section className="map-card">
          <ChinaMap
            visitsByProvince={groups}
            cityPoints={cityPoints}
            selectedProvince={selectedProvince}
            selectedCity={selectedCity}
            onSelectProvince={selectProvince}
            onSelectCity={selectCity}
          />
        </section>
        
        <aside className="panel-card">
          {selectedProvince ? (
            <ProvincePanel
              key={`${selectedProvince}|${selectedCity ?? ''}`}
              province={selectedProvince}
              city={selectedCity}
              visits={provinceVisits}
              cities={provinceCities}
              busy={busy}
              onSave={save}
              onDelete={remove}
              onSelectCity={selectCityInProvince}
              onBack={() => setSelection(null)}
            />
          ) : (
            <section className="overview">
              <h2>我的足迹</h2>
              {status === 'loading' ? (
                <p className="muted">加载中…</p>
              ) : status === 'error' ? (
                <p className="muted">记录加载失败，请点击上方「重试」。</p>
              ) : visits.length === 0 ? (
                <p className="muted">
                  还没有记录。点击地图上的省份，开始点亮你的第一站。
                </p>
              ) : (
                <>
                  <p className="muted">
                    点击地图上的省份或城市圆点，查看或添加记录。
                  </p>
                  <h3>去过的省份</h3>
                  <ul className="recent">
                    {visitedProvinces.map((item) => (
                      <li key={item.province}>
                        <button
                          type="button"
                          onClick={() => selectProvince(item.province)}
                        >
                          <span className="recent-place">
                            {shortProvince(item.province)}
                          </span>
                          <span className="recent-meta">
                            {item.count} 条记录
                            {item.cities > 0 ? ` · ${item.cities} 个城市` : ''}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <h3>最近到访</h3>
                  <ul className="recent">
                    {visits.slice(0, 5).map((visit) => (
                      <li key={visit.id}>
                        <button type="button" onClick={() => openVisit(visit)}>
                          <span className="recent-place">{visit.place}</span>
                          <span className="recent-meta">
                            {visit.city
                              ? shortCity(visit.city)
                              : shortProvince(visit.province)}
                            {' · '}
                            {formatMonth(visit.visitedMonth)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          )}
        </aside>
          </main>
        </>
      )}
    </div>
  )
}
