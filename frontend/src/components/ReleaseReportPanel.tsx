import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  createReleaseReport,
  errorMessage,
  getReleaseReport,
  listReleaseReports,
  removeReleaseReport,
  updateReleaseReport,
} from '../api'
import {
  RELEASE_ITEM_TYPES,
  RELEASE_NODE_PROGRESSES,
  RELEASE_NODE_STATUSES,
  type ReleaseItemType,
  type ReleaseItem,
  type ReleaseNodeProgress,
  type ReleaseNodeStatus,
  type ReleaseReport,
  type ReleaseReportSummary,
} from '../types'
import './ReleaseReportPanel.css'

type LoadStatus = 'loading' | 'ready' | 'error'

const STATUS_LABELS: Record<
  ReleaseItemType,
  Record<ReleaseNodeStatus, string>
> = {
  development: {
    pending: '待排期',
    complete: '① 预计开发完成',
    verify: '② 预计验证通过',
    launch: '③ 预计上线',
  },
  operations: {
    pending: '待排期',
    complete: '① 预计处理完成',
    verify: '② 预计运营确认',
    launch: '③ 预计交付完成',
  },
}

const ITEM_TYPE_LABELS: Record<ReleaseItemType, string> = {
  development: '研发需求',
  operations: '运营协助',
}

const STAGE_ORDER: Record<ReleaseNodeStatus, number> = {
  pending: 0,
  complete: 1,
  verify: 2,
  launch: 3,
}

const PROGRESS_LABELS: Record<ReleaseNodeProgress, string> = {
  normal: '正常',
  risk: '风险',
  delayed: '延期',
}

function localDateValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseDate(value: string): Date {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day)
}

function weekStartValue(date: Date): string {
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const offset = (monday.getDay() + 6) % 7
  monday.setDate(monday.getDate() - offset)
  return localDateValue(monday)
}

function addDays(value: string, days: number): string {
  const date = parseDate(value)
  date.setDate(date.getDate() + days)
  return localDateValue(date)
}

function shortDate(value: string): string {
  const [, month, day] = value.split('-')
  return month && day ? `${month}.${day}` : value
}

function weekLabel(weekStart: string): string {
  const date = parseDate(weekStart)
  const thursday = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + 3),
  )
  const year = thursday.getUTCFullYear()
  const januaryFourth = new Date(Date.UTC(year, 0, 4))
  const firstMondayOffset = (januaryFourth.getUTCDay() + 6) % 7
  const firstMonday = new Date(
    Date.UTC(year, 0, 4 - firstMondayOffset),
  )
  const week = 1 + Math.round((thursday.getTime() - firstMonday.getTime()) / 604800000)
  const sunday = addDays(weekStart, 6)
  return `${year} 年第 ${week} 周（${shortDate(weekStart)}–${shortDate(sunday)}）`
}

function nodeTone(
  item: ReleaseItem,
  today: string,
): 'launch' | 'complete' | 'verify' | 'today' | 'pending' {
  if (item.status === 'pending' || !item.plannedDate) return 'pending'
  if (item.isToday || item.plannedDate === today) return 'today'
  return item.status
}

function summaryFrom(report: ReleaseReport): ReleaseReportSummary {
  return {
    weekStart: report.weekStart,
    itemCount: report.items.length,
    updatedAt: report.updatedAt,
  }
}

function mergeSummary(
  summaries: ReleaseReportSummary[],
  report: ReleaseReport,
): ReleaseReportSummary[] {
  return [
    summaryFrom(report),
    ...summaries.filter((item) => item.weekStart !== report.weekStart),
  ].sort((a, b) => b.weekStart.localeCompare(a.weekStart))
}

function PencilIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0 0-3L17 5a2.1 2.1 0 0 0-3 0L3.5 15.5V20H4Zm9.5-13.5 4 4"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
    </svg>
  )
}

export default function ReleaseReportPanel() {
  const currentWeek = weekStartValue(new Date())
  const [summaries, setSummaries] = useState<ReleaseReportSummary[]>([])
  const [selectedWeek, setSelectedWeek] = useState(currentWeek)
  const [report, setReport] = useState<ReleaseReport | null>(null)
  const [loadStatus, setLoadStatus] = useState<LoadStatus>('loading')
  const [loadError, setLoadError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<ReleaseItem[]>([])
  const [saving, setSaving] = useState(false)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [creatorWeek, setCreatorWeek] = useState<string | null>(null)
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let cancelled = false

    listReleaseReports()
      .then(async (list) => {
        if (cancelled) return
        setSummaries(list)
        const exists = list.some((item) => item.weekStart === selectedWeek)
        const data = exists
          ? await getReleaseReport(selectedWeek)
          : null
        if (cancelled) return
        setReport(data)
        setCreatorWeek(exists ? null : selectedWeek)
        setLoadStatus('ready')
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(errorMessage(error))
        setLoadStatus('error')
      })

    return () => {
      cancelled = true
    }
  }, [selectedWeek, reloadKey])

  const dates = useMemo(() => {
    const values = new Set<string>()
    for (const item of report?.items ?? []) {
      if (item.plannedDate) values.add(item.plannedDate)
    }
    return [...values].sort()
  }, [report])

  const scheduleWarnings = useMemo(() => {
    if (!editing || !report) return []
    const originalById = new Map(
      report.items.map((item) => [item.id, item]),
    )
    const warnings: string[] = []
    draft.forEach((item, index) => {
      const original = originalById.get(item.id)
      if (
        !original?.plannedDate ||
        !item.plannedDate ||
        STAGE_ORDER[item.status] <= STAGE_ORDER[original.status] ||
        item.plannedDate >= original.plannedDate
      ) {
        return
      }
      warnings.push(
        `第 ${index + 1} 行「${item.title.trim() || '未命名需求'}」已推进到 ${STATUS_LABELS[item.itemType][item.status]}，但新日期早于原节点日期 ${shortDate(original.plannedDate)}`,
      )
    })
    return warnings
  }, [draft, editing, report])

  const weekOptions = useMemo(() => {
    const weeks = new Set([
      currentWeek,
      ...summaries.map((item) => item.weekStart),
      ...(creatorWeek ? [creatorWeek] : []),
    ])
    return [...weeks].sort((a, b) => b.localeCompare(a))
  }, [creatorWeek, currentWeek, summaries])

  const isCurrentWeek = selectedWeek === currentWeek
  const creatorExists = creatorWeek
    ? summaries.some((item) => item.weekStart === creatorWeek)
    : false
  const copySourceSummary = creatorWeek
    ? summaries.find((item) => item.weekStart < creatorWeek)
    : undefined
  const today = localDateValue(new Date())

  const selectWeek = (weekStart: string) => {
    if (editing || saving || creating || deleting) {
      return
    }
    setCreatorWeek(null)
    if (weekStart === selectedWeek) {
      setFormError('')
      return
    }
    setLoadStatus('loading')
    setLoadError('')
    setFormError('')
    setReport(null)
    setSelectedWeek(weekStart)
  }

  const beginCreate = () => {
    if (editing || saving || creating || deleting) return
    const occupied = new Set(summaries.map((item) => item.weekStart))
    const candidates = [
      addDays(currentWeek, -7),
      currentWeek,
      addDays(currentWeek, 7),
    ]
    const target =
      candidates.find((week) => !occupied.has(week)) ?? addDays(currentWeek, 7)
    setFormError('')
    setCreatorWeek(target)
  }

  const cancelCreate = () => {
    if (creating) return
    setFormError('')
    setCreatorWeek(null)
  }

  const createWeeklyReport = async (copyFromWeek: string | null) => {
    if (creating || deleting || !creatorWeek || creatorExists) return
    const targetWeek = creatorWeek
    setCreating(true)
    setFormError('')
    try {
      const created = await createReleaseReport({
        weekStart: targetWeek,
        copyFromWeek,
      })
      setSelectedWeek(targetWeek)
      setReport(created)
      setCreatorWeek(null)
      setSummaries((items) => mergeSummary(items, created))
      setDraft(created.items.map((item) => ({ ...item })))
      setEditing(true)
    } catch (error: unknown) {
      setFormError(errorMessage(error))
    } finally {
      setCreating(false)
    }
  }

  const beginEdit = () => {
    if (!report || deleting) return
    setDraft(report.items.map((item) => ({ ...item })))
    setFormError('')
    setEditing(true)
  }

  const cancelEdit = () => {
    if (saving) return
    setDraft([])
    setFormError('')
    setEditing(false)
  }

  const updateItem = (id: string, patch: Partial<ReleaseItem>) => {
    setDraft((items) =>
      items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    )
  }

  const changeStatus = (id: string, status: ReleaseNodeStatus) => {
    updateItem(id, {
      status,
      ...(status === 'pending'
        ? { plannedDate: null, progress: 'normal' as const, isToday: false }
        : {}),
    })
  }

  const addItem = () => {
    setDraft((items) => [
      ...items,
      {
        id: crypto.randomUUID(),
        title: '',
        owner: '',
        plannedDate: null,
        status: 'pending',
        itemType: 'development',
        progress: 'normal',
        isToday: false,
      },
    ])
    setFormError('')
  }

  const removeItem = (id: string) => {
    setDraft((items) => items.filter((item) => item.id !== id))
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!report || creatorWeek || deleting) return

    const items = draft.map((item) => ({
      ...item,
      title: item.title.trim(),
      owner: item.owner.trim(),
      plannedDate: item.status === 'pending' ? null : item.plannedDate,
    }))

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]
      if (!item.title || !item.owner) {
        setFormError(`第 ${index + 1} 行请填写需求和负责人`)
        return
      }
      if (item.status !== 'pending' && !item.plannedDate) {
        setFormError(`第 ${index + 1} 行「${item.title}」请选择预计日期`)
        return
      }
    }

    setSaving(true)
    setFormError('')
    try {
      const saved = await updateReleaseReport(report.weekStart, { items })
      setReport(saved)
      setSummaries((current) => mergeSummary(current, saved))
      setDraft([])
      setEditing(false)
    } catch (error: unknown) {
      setFormError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const requestRemoveWeeklyReport = () => {
    if (!report || deleting || saving || creating || editing) return
    setFormError('')
    setDeleteConfirmOpen(true)
  }

  const closeDeleteConfirm = () => {
    if (!deleting) setDeleteConfirmOpen(false)
  }

  const removeWeeklyReport = async () => {
    if (!report || deleting || saving || creating || editing) return
    const targetWeek = report.weekStart
    setDeleting(true)
    setFormError('')
    try {
      await removeReleaseReport(targetWeek)
      setDeleteConfirmOpen(false)
      const remaining = summaries.filter(
        (item) => item.weekStart !== targetWeek,
      )
      setSummaries(remaining)
      setDraft([])
      setEditing(false)
      const nextWeek = remaining.some(
        (item) => item.weekStart === currentWeek,
      )
        ? currentWeek
        : (remaining[0]?.weekStart ?? currentWeek)

      if (nextWeek === selectedWeek) {
        setReport(null)
        setCreatorWeek(nextWeek)
        setLoadStatus('ready')
      } else {
        setReport(null)
        setCreatorWeek(null)
        setLoadStatus('loading')
        setSelectedWeek(nextWeek)
      }
    } catch (error: unknown) {
      setDeleteConfirmOpen(false)
      setFormError(errorMessage(error))
    } finally {
      setDeleting(false)
    }
  }

  const retry = () => {
    setLoadStatus('loading')
    setLoadError('')
    setReloadKey((key) => key + 1)
  }

  return (
    <section className="release-report-card">
      <form className="release-report-form" onSubmit={save}>
        <div className="release-week-bar">
          <div className="release-week-picker">
            <label htmlFor="release-week-select">周报期次</label>
            <select
              id="release-week-select"
              value={creatorWeek ?? selectedWeek}
              disabled={
                editing || saving || creating || deleting || creatorWeek !== null
              }
              onChange={(event) => selectWeek(event.target.value)}
            >
              {weekOptions.map((week) => (
                <option key={week} value={week}>
                  {weekLabel(week)}
                  {week === currentWeek ? ' · 本周' : ''}
                  {!summaries.some((item) => item.weekStart === week)
                    ? ' · 未创建'
                    : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="release-week-actions">
            {loadStatus === 'ready' && report && !creatorWeek && (
              <span
                className={
                  isCurrentWeek
                    ? 'release-current-badge'
                    : 'release-history-badge'
                }
              >
                {isCurrentWeek ? '日历本周' : '历史周报 · 可编辑'}
              </span>
            )}
            {loadStatus === 'ready' && !editing && !creatorWeek && (
              <button
                type="button"
                className="release-new-button"
                disabled={deleting}
                onClick={beginCreate}
              >
                ＋ 新建周报
              </button>
            )}
          </div>
        </div>

        <header className="release-report-header">
          <div className="release-report-heading">
            <div className="release-report-title">
              <h2>需求上线节点</h2>
            </div>
            <p>
              按目前已明确的预计上线 / 完成日期展示。已上线事项不重复列入；待排期事项不虚构时间。
            </p>
          </div>

        </header>

        {loadStatus === 'loading' && (
          <p className="release-report-state">正在加载报表…</p>
        )}

        {loadStatus === 'error' && (
          <div className="release-report-error" role="alert">
            <span>无法加载报表：{loadError}</span>
            <button type="button" onClick={retry}>
              重试
            </button>
          </div>
        )}

        {loadStatus === 'ready' && creatorWeek && !editing && (
          <div className="release-create-empty">
            <h3>新建{weekLabel(creatorWeek)}</h3>
            <p>
              周报可以在下一周补写；报表按所选归属周期独立保存，不随创建日期改变。
            </p>
            <div className="release-period-field">
              <label htmlFor="release-new-period">报表归属周期</label>
              <input
                id="release-new-period"
                type="date"
                value={creatorWeek}
                disabled={creating}
                onChange={(event) => {
                  if (!event.target.value) return
                  setFormError('')
                  setCreatorWeek(
                    weekStartValue(parseDate(event.target.value)),
                  )
                }}
              />
              <span>选择该周任意一天，自动归到 {weekLabel(creatorWeek)}</span>
            </div>
            {creatorExists ? (
              <p className="release-copy-source">
                该周期已有报表，可直接打开继续编辑。
              </p>
            ) : copySourceSummary ? (
              <p className="release-copy-source">
                可复制 {weekLabel(copySourceSummary.weekStart)} 的内容作为起点。
              </p>
            ) : null}
            {formError && (
              <p className="release-form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="release-create-actions">
              {creatorExists ? (
                <button
                  type="button"
                  className="primary"
                  disabled={creating}
                  onClick={() => selectWeek(creatorWeek)}
                >
                  打开该周报表
                </button>
              ) : (
                <>
                  {copySourceSummary && (
                    <button
                      type="button"
                      className="primary"
                      disabled={creating}
                      onClick={() =>
                        createWeeklyReport(copySourceSummary.weekStart)
                      }
                    >
                      {creating ? '创建中…' : '复制上期并新建'}
                    </button>
                  )}
                  <button
                    type="button"
                    className={copySourceSummary ? '' : 'primary'}
                    disabled={creating}
                    onClick={() => createWeeklyReport(null)}
                  >
                    创建空白报表
                  </button>
                </>
              )}
              {report && (
                <button type="button" disabled={creating} onClick={cancelCreate}>
                  取消新建
                </button>
              )}
            </div>
          </div>
        )}

        {loadStatus === 'ready' && report && !editing && !creatorWeek && (
          <>
            {report.items.length === 0 ? (
              <p className="release-report-state">
                {isCurrentWeek ? '本周' : '该周'}
                暂无需求节点，点击「编辑表格」添加。
              </p>
            ) : (
              <div className="release-table-scroll">
                <table
                  className="release-table"
                  style={{ minWidth: `${520 + dates.length * 108}px` }}
                >
                  <colgroup>
                    <col className="release-col-requirement" />
                    {dates.map((date) => (
                      <col key={date} className="release-col-date" />
                    ))}
                    <col className="release-col-note" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col">需求 / 负责人</th>
                      {dates.map((date) => (
                        <th key={date} scope="col" className="release-date-head">
                          {shortDate(date)}
                        </th>
                      ))}
                      <th scope="col">节点说明</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.items.map((item) => {
                      const tone = nodeTone(item, today)
                      return (
                        <tr key={item.id}>
                          <td>
                            <div className="release-requirement">
                              {item.title}
                            </div>
                            <div className="release-owner">{item.owner}</div>
                          </td>
                          {dates.map((date) => (
                            <td key={date} className="release-date-cell">
                              {item.plannedDate === date && (
                                <span
                                  className={`release-dot release-dot--${tone}`}
                                  title={`${shortDate(date)} ${
                                    tone === 'today' ? '当日节点 · ' : ''
                                  }${STATUS_LABELS[item.itemType][item.status]}`}
                                />
                              )}
                            </td>
                          ))}
                          <td className="release-node-note">
                            {item.status === 'pending' ? (
                              <span className="release-pending">待排期</span>
                            ) : (
                              <div className="release-node-summary">
                                <span>
                                  {STATUS_LABELS[item.itemType][item.status]}
                                </span>
                                {(item.isToday ||
                                  item.progress !== 'normal') && (
                                  <div className="release-node-tags">
                                    {item.isToday && (
                                      <span className="release-node-tag release-node-tag--today">
                                        当日节点
                                      </span>
                                    )}
                                    {item.progress !== 'normal' && (
                                      <span
                                        className={`release-node-tag release-node-tag--${item.progress}`}
                                      >
                                        {PROGRESS_LABELS[item.progress]}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="release-legend" aria-label="节点图例">
              <span>
                <i className="release-dot release-dot--complete" />
                ① 开发完成 / 处理完成
              </span>
              <span>
                <i className="release-dot release-dot--verify" />
                ② 验证通过 / 运营确认
              </span>
              <span>
                <i className="release-dot release-dot--launch" />
                ③ 上线 / 交付完成
              </span>
              <span>
                <i className="release-dot release-dot--today" />
                当日节点
              </span>
              <span>
                <i className="release-progress-dot release-progress-dot--risk" />
                风险
              </span>
              <span>
                <i className="release-progress-dot release-progress-dot--delayed" />
                延期
              </span>
            </div>

            {formError && (
              <p className="release-form-error" role="alert">
                {formError}
              </p>
            )}

            <div className="release-report-footer">
              <button
                type="button"
                className="release-delete-report"
                disabled={deleting}
                onClick={requestRemoveWeeklyReport}
              >
                {deleting ? '删除中…' : '删除周报'}
              </button>
              <button
                type="button"
                className="release-edit-button"
                disabled={deleting}
                onClick={beginEdit}
              >
                <PencilIcon />
                编辑表格
              </button>
            </div>
          </>
        )}

        {loadStatus === 'ready' && report && editing && !creatorWeek && (
          <>
            <div className="release-edit-scroll">
              <table className="release-edit-table">
                <thead>
                  <tr>
                    <th scope="col">需求 / 负责人</th>
                    <th scope="col">预计日期</th>
                    <th scope="col">事项 / 节点类型</th>
                    <th scope="col">进度 / 标记</th>
                    <th scope="col">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.map((item, index) => {
                    const rowLabel = `第 ${index + 1} 行`
                    return (
                      <tr key={item.id}>
                        <td>
                          <input
                            aria-label={`${rowLabel}需求`}
                            value={item.title}
                            maxLength={200}
                            placeholder="需求内容"
                            disabled={saving}
                            onChange={(event) =>
                              updateItem(item.id, { title: event.target.value })
                            }
                          />
                          <input
                            aria-label={`${rowLabel}负责人`}
                            value={item.owner}
                            maxLength={50}
                            placeholder="负责人"
                            disabled={saving}
                            onChange={(event) =>
                              updateItem(item.id, { owner: event.target.value })
                            }
                          />
                        </td>
                        <td>
                          <input
                            type="date"
                            aria-label={`${rowLabel}预计日期`}
                            value={item.plannedDate ?? ''}
                            disabled={saving || item.status === 'pending'}
                            onChange={(event) =>
                              updateItem(item.id, {
                                plannedDate: event.target.value || null,
                              })
                            }
                          />
                        </td>
                        <td>
                          <div className="release-edit-types">
                            <select
                              aria-label={`${rowLabel}事项类型`}
                              value={item.itemType}
                              disabled={saving}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  itemType: event.target
                                    .value as ReleaseItemType,
                                })
                              }
                            >
                              {RELEASE_ITEM_TYPES.map((value) => (
                                <option key={value} value={value}>
                                  {ITEM_TYPE_LABELS[value]}
                                </option>
                              ))}
                            </select>
                            <select
                              aria-label={`${rowLabel}节点类型`}
                              value={item.status}
                              disabled={saving}
                              onChange={(event) =>
                                changeStatus(
                                  item.id,
                                  event.target.value as ReleaseNodeStatus,
                                )
                              }
                            >
                              {RELEASE_NODE_STATUSES.map((value) => (
                                <option key={value} value={value}>
                                  {STATUS_LABELS[item.itemType][value]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </td>
                        <td>
                          <div className="release-edit-flags">
                            <select
                              aria-label={`${rowLabel}进度标记`}
                              value={item.progress}
                              disabled={saving || item.status === 'pending'}
                              onChange={(event) =>
                                updateItem(item.id, {
                                  progress: event.target
                                    .value as ReleaseNodeProgress,
                                })
                              }
                            >
                              {RELEASE_NODE_PROGRESSES.map((value) => (
                                <option key={value} value={value}>
                                  {PROGRESS_LABELS[value]}
                                </option>
                              ))}
                            </select>
                            <label className="release-today-check">
                              <input
                                type="checkbox"
                                checked={item.isToday}
                                disabled={saving || item.status === 'pending'}
                                onChange={(event) =>
                                  updateItem(item.id, {
                                    isToday: event.target.checked,
                                  })
                                }
                              />
                              当日节点
                            </label>
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="release-delete-button"
                            disabled={saving}
                            onClick={() => removeItem(item.id)}
                          >
                            删除
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              {draft.length === 0 && (
                <p className="release-report-state">
                  暂无需求节点，点击下方按钮添加。
                </p>
              )}
            </div>

            {scheduleWarnings.length > 0 && (
              <div
                className="release-date-warnings"
                role="status"
                aria-live="polite"
              >
                <strong>日期顺序提醒</strong>
                <ul>
                  {scheduleWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            {formError && (
              <p className="release-form-error" role="alert">
                {formError}
              </p>
            )}

            <button
              type="button"
              className="release-add-button"
              disabled={saving}
              onClick={addItem}
            >
              ＋ 添加需求
            </button>

            <div className="release-report-footer">
              <div className="release-report-actions">
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={saving}
                >
                  取消
                </button>
                <button type="submit" className="primary" disabled={saving}>
                  {saving ? '保存中…' : '保存修改'}
                </button>
              </div>
            </div>
          </>
        )}
      </form>

      {deleteConfirmOpen && report && (
        <div
          className="release-modal-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) closeDeleteConfirm()
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeDeleteConfirm()
          }}
        >
          <div
            className="release-confirm-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="release-delete-title"
            aria-describedby="release-delete-description"
          >
            <div className="release-confirm-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="21" height="21">
                <path
                  d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.7"
                />
              </svg>
            </div>
            <div className="release-confirm-content">
              <h3 id="release-delete-title">删除这份周报？</h3>
              <p id="release-delete-description">
                <strong>{weekLabel(report.weekStart)}</strong>{' '}
                的整份周报将被永久删除，删除后无法恢复。
              </p>
            </div>
            <div className="release-confirm-actions">
              <button
                type="button"
                autoFocus
                disabled={deleting}
                onClick={closeDeleteConfirm}
              >
                取消
              </button>
              <button
                type="button"
                className="release-confirm-delete"
                disabled={deleting}
                onClick={removeWeeklyReport}
              >
                {deleting ? '删除中…' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
