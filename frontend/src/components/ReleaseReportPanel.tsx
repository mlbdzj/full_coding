import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  createReleaseReport,
  errorMessage,
  getReleaseReport,
  listReleaseReports,
  updateReleaseReport,
} from '../api'
import {
  RELEASE_NODE_STATUSES,
  type ReleaseItem,
  type ReleaseNodeStatus,
  type ReleaseReport,
  type ReleaseReportSummary,
} from '../types'
import './ReleaseReportPanel.css'

type LoadStatus = 'loading' | 'ready' | 'error'

const STATUS_LABELS: Record<ReleaseNodeStatus, string> = {
  launch: '预计上线',
  complete: '预计完成',
  pending: '待排期',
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
): 'launch' | 'complete' | 'today' | 'pending' {
  if (item.status === 'pending' || !item.plannedDate) return 'pending'
  if (item.plannedDate === today) return 'today'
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
  const [formError, setFormError] = useState('')

  useEffect(() => {
    let cancelled = false

    listReleaseReports()
      .then(async (list) => {
        if (cancelled) return
        setSummaries(list)
        const data = list.some((item) => item.weekStart === selectedWeek)
          ? await getReleaseReport(selectedWeek)
          : null
        if (cancelled) return
        setReport(data)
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

  const weekOptions = useMemo(() => {
    const weeks = new Set([currentWeek, ...summaries.map((item) => item.weekStart)])
    return [...weeks].sort((a, b) => b.localeCompare(a))
  }, [currentWeek, summaries])

  const previousSummary = summaries.find((item) => item.weekStart < currentWeek)
  const isCurrentWeek = selectedWeek === currentWeek
  const today = localDateValue(new Date())

  const selectWeek = (weekStart: string) => {
    if (
      weekStart === selectedWeek ||
      editing ||
      saving ||
      creating
    ) {
      return
    }
    setLoadStatus('loading')
    setLoadError('')
    setFormError('')
    setReport(null)
    setSelectedWeek(weekStart)
  }

  const createWeeklyReport = async (copyFromWeek: string | null) => {
    if (creating) return
    setCreating(true)
    setFormError('')
    try {
      const created = await createReleaseReport({
        weekStart: currentWeek,
        copyFromWeek,
      })
      setReport(created)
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
    if (!report || !isCurrentWeek) return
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
      ...(status === 'pending' ? { plannedDate: null } : {}),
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
      },
    ])
    setFormError('')
  }

  const removeItem = (id: string) => {
    setDraft((items) => items.filter((item) => item.id !== id))
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!report || !isCurrentWeek) return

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
              value={selectedWeek}
              disabled={editing || saving || creating}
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

          {loadStatus === 'ready' && !isCurrentWeek && (
            <span className="release-history-badge">历史周报 · 只读</span>
          )}
          {loadStatus === 'ready' && isCurrentWeek && report && (
            <span className="release-current-badge">本周</span>
          )}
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

          {loadStatus === 'ready' &&
            report &&
            (editing ? (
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
            ) : isCurrentWeek ? (
              <button
                type="button"
                className="release-edit-button"
                onClick={beginEdit}
              >
                <PencilIcon />
                编辑表格
              </button>
            ) : null)}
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

        {loadStatus === 'ready' && !report && isCurrentWeek && (
          <div className="release-create-empty">
            <h3>本周还没有上线报表</h3>
            <p>每周报表独立保存；新建或复制都不会修改历史周报。</p>
            {previousSummary && (
              <p className="release-copy-source">
                可复制 {weekLabel(previousSummary.weekStart)} 的内容作为起点。
              </p>
            )}
            {formError && (
              <p className="release-form-error" role="alert">
                {formError}
              </p>
            )}
            <div className="release-create-actions">
              {previousSummary && (
                <button
                  type="button"
                  className="primary"
                  disabled={creating}
                  onClick={() => createWeeklyReport(previousSummary.weekStart)}
                >
                  {creating ? '创建中…' : '复制上期并新建'}
                </button>
              )}
              <button
                type="button"
                className={previousSummary ? '' : 'primary'}
                disabled={creating}
                onClick={() => createWeeklyReport(null)}
              >
                创建空白报表
              </button>
            </div>
          </div>
        )}

        {loadStatus === 'ready' && report && !editing && (
          <>
            {report.items.length === 0 ? (
              <p className="release-report-state">
                {isCurrentWeek
                  ? '本周暂无需求节点，点击「编辑表格」添加。'
                  : '该周没有需求节点。'}
              </p>
            ) : (
              <div className="release-table-scroll">
                <table
                  className="release-table"
                  style={{ minWidth: `${470 + dates.length * 108}px` }}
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
                                  title={`${shortDate(date)} ${STATUS_LABELS[item.status]}`}
                                />
                              )}
                            </td>
                          ))}
                          <td className="release-node-note">
                            {item.status === 'pending' ? (
                              <span className="release-pending">待排期</span>
                            ) : (
                              STATUS_LABELS[item.status]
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
                <i className="release-dot release-dot--launch" />
                预计上线
              </span>
              <span>
                <i className="release-dot release-dot--complete" />
                预计完成 / 验证
              </span>
              <span>
                <i className="release-dot release-dot--today" />
                当日节点
              </span>
            </div>
          </>
        )}

        {loadStatus === 'ready' && report && editing && (
          <>
            <div className="release-edit-scroll">
              <table className="release-edit-table">
                <thead>
                  <tr>
                    <th scope="col">需求 / 负责人</th>
                    <th scope="col">预计日期</th>
                    <th scope="col">节点状态</th>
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
                          <select
                            aria-label={`${rowLabel}节点状态`}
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
                                {STATUS_LABELS[value]}
                              </option>
                            ))}
                          </select>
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
          </>
        )}
      </form>
    </section>
  )
}
