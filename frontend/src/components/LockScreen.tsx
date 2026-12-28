import { useState } from 'react'
import type { FormEvent } from 'react'
import { errorMessage, loginWithPassword } from '../api'
import './LockScreen.css'

type Props = {
  onUnlocked: () => void
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="27" height="27" aria-hidden="true">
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
      <circle cx="12" cy="15" r="1.4" fill="currentColor" />
    </svg>
  )
}

export default function LockScreen({ onUnlocked }: Props) {
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!password || submitting) return
    setSubmitting(true)
    setError('')
    try {
      await loginWithPassword(password)
      onUnlocked()
    } catch (err: unknown) {
      setError(errorMessage(err))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="lock-screen">
      <form className="lock-card" onSubmit={submit}>
        <div className="lock-icon">
          <LockIcon />
        </div>
        <p className="lock-eyebrow">PERSONAL TOOL</p>
        <h1>个人工具</h1>
        <p className="lock-subtitle">输入访问密码后继续使用</p>

        <div className="lock-form">
          <label htmlFor="app-password">访问密码</label>
          <div className="lock-password-field">
            <input
              id="app-password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              maxLength={256}
              autoComplete="current-password"
              autoFocus
              disabled={submitting}
              placeholder="请输入密码"
              onChange={(event) => {
                setPassword(event.target.value)
                if (error) setError('')
              }}
            />
            <button
              type="button"
              className="lock-password-toggle"
              disabled={submitting}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? '隐藏' : '显示'}
            </button>
          </div>

          {error && (
            <p className="lock-error" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="primary lock-submit"
            disabled={submitting || !password}
          >
            {submitting ? '解锁中…' : '解锁'}
          </button>
        </div>
      </form>
      <p className="lock-footnote">单密码保护 · 仅限本人使用</p>
    </main>
  )
}
