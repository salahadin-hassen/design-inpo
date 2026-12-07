import { useEffect, useState, type FocusEvent, type MouseEvent } from 'react'
import { aria, mouthFor } from '../character/bus'
import { useTypewriter } from '../hooks/useTypewriter'

const MESSAGE = 'Glad you stopped in. Good taste tends to find us. Now, what are we building?'
const EMAIL = 'hello@mainframe.co'
const ACTIONS = ['Pitch us an idea', 'Come work here', 'Send a brief hello', 'See how we operate']

const pillBase =
  'inline-flex items-center justify-center rounded-full border text-[13px] sm:text-[15px] px-4 sm:px-5 py-[0.3em] mx-[0.2em] mb-[0.4em] whitespace-nowrap transition-colors duration-200'

const textStyle = { fontSize: 'clamp(18px, 4vw, 26px)', fontWeight: 400, color: '#fff' } as const

function CopyIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export default function Hero() {
  const { displayed, done } = useTypewriter(MESSAGE)
  const [showActions, setShowActions] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setShowActions(true), 400)
    return () => clearTimeout(t)
  }, [])

  // A.R.I.A mouths each letter as it types out
  useEffect(() => {
    aria.talk = done ? 0 : mouthFor(displayed[displayed.length - 1] ?? '')
  }, [displayed, done])

  const lookAt = (e: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    aria.focus = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    aria.joy = 1
  }
  const lookAway = () => {
    aria.focus = null
    aria.joy = 0
  }

  const copyEmail = () => {
    navigator.clipboard?.writeText(EMAIL).catch(() => {})
    aria.nodAt = performance.now()
  }

  return (
    <section className="relative z-[1] flex h-screen flex-col justify-end overflow-hidden px-5 pb-12 sm:px-8 md:justify-center md:px-10 md:pb-0">
      {/* phones: the copy sits over his chest, so fade the hoodie down behind it */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[46%] bg-gradient-to-t from-black/75 via-black/45 to-transparent md:hidden" />
      <div className="relative z-10 max-w-xl">
        <div
          className="pointer-events-none mb-5 select-none sm:mb-6"
          style={{ ...textStyle, lineHeight: 1.3, filter: 'blur(4px)' }}
        >
          Hey there, meet A.R.I.A,
          <br />
          Mainframe&apos;s Adaptive Response Interface Agent
        </div>

        <p className="mb-5 text-white sm:mb-6" style={{ ...textStyle, lineHeight: 1.35, minHeight: 54 }}>
          {displayed}
          {!done && <span className="animate-blink ml-[2px] inline-block h-[1.1em] w-[2px] bg-white align-middle" />}
        </p>

        <div
          className="flex flex-wrap gap-y-1"
          style={{
            opacity: showActions ? 1 : 0,
            transform: showActions ? 'translateY(0)' : 'translateY(8px)',
            transition: 'opacity 0.4s ease, transform 0.4s ease',
          }}
        >
          {ACTIONS.map((label) => (
            <button
              key={label}
              type="button"
              onMouseEnter={lookAt}
              onMouseLeave={lookAway}
              onFocus={lookAt}
              onBlur={lookAway}
              className={`${pillBase} border-black/10 bg-white text-black hover:bg-black hover:text-white`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={copyEmail}
            onMouseEnter={lookAt}
            onMouseLeave={lookAway}
            onFocus={lookAt}
            onBlur={lookAway}
            aria-label={`Copy ${EMAIL} to clipboard`}
            className={`${pillBase} gap-2 border-white bg-transparent text-white hover:bg-white hover:text-black sm:gap-3`}
          >
            <span>
              Reach us: <span className="underline underline-offset-1">{EMAIL}</span>
            </span>
            <CopyIcon />
          </button>
        </div>
      </div>
    </section>
  )
}
