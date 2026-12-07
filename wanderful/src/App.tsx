import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import { Lock } from 'lucide-react'

const VIDEO_SRC =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260510_060007_60275ce7-030c-4668-a160-8f364ec537d3.mp4'

const NAV_LINKS = ['JOURNEY', 'BENEFITS', 'JOURNAL', 'GUIDEBOOK']

export default function App() {
  const videoBgRef = useRef<HTMLDivElement>(null)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => setMounted(true))
    return () => cancelAnimationFrame(id)
  }, [])

  // Mouse parallax: lerp toward a target offset each frame.
  useEffect(() => {
    const videoBg = videoBgRef.current
    if (!videoBg) return

    let targetX = 0
    let targetY = 0
    let currentX = 0
    let currentY = 0
    let rafId = 0

    const onMouseMove = (e: MouseEvent) => {
      const cx = window.innerWidth / 2
      const cy = window.innerHeight / 2
      targetX = ((e.clientX - cx) / cx) * 20
      targetY = ((e.clientY - cy) / cy) * 20
    }

    const tick = () => {
      currentX += (targetX - currentX) * 0.06
      currentY += (targetY - currentY) * 0.06
      gsap.set(videoBg, { x: currentX, y: currentY })
      rafId = requestAnimationFrame(tick)
    }

    window.addEventListener('mousemove', onMouseMove)
    rafId = requestAnimationFrame(tick)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      cancelAnimationFrame(rafId)
    }
  }, [])

  const fade = mounted ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'

  return (
    <div
      className="min-h-screen bg-black text-white overflow-x-hidden"
      style={{ fontFamily: "'Inter', sans-serif" }}
    >
      {/* Video background */}
      <div className="fixed inset-0 z-0 overflow-hidden">
        <div ref={videoBgRef} className="absolute inset-0 scale-[1.08] origin-center">
          <video
            src={VIDEO_SRC}
            autoPlay
            muted
            loop
            playsInline
            className="w-full h-full object-cover"
            onLoadedMetadata={(e) => {
              e.currentTarget.playbackRate = 1.25
            }}
          />
        </div>
      </div>

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 px-10 py-8 flex justify-between items-center">
        <a href="#" className="text-[17px] font-semibold tracking-tight">
          Wanderful<sup>TM</sup>
        </a>

        <nav className="liquid-glass rounded-full px-2 py-2 flex items-center gap-1">
          {NAV_LINKS.map((label) => (
            <a
              key={label}
              href={`#${label.toLowerCase()}`}
              className="text-[11px] font-medium tracking-[0.12em] text-white/90 hover:text-white px-4 py-1.5 rounded-full transition-colors duration-200"
            >
              {label}
            </a>
          ))}
        </nav>

        <a
          href="#get-roaming"
          className="liquid-glass rounded-full px-5 py-2.5 text-[11px] font-medium tracking-[0.12em] text-white/90 hover:text-white transition-colors duration-200"
        >
          GET ROAMING
        </a>
      </header>

      {/* Headline */}
      <h1
        className={`fixed left-0 right-0 z-20 text-center px-6 transition-all duration-1000 ${fade}`}
        style={{
          top: 120,
          fontFamily: "'Inter', sans-serif",
          fontWeight: 400,
          fontSize: 'clamp(40px, 5.4vw, 72px)',
          lineHeight: 1.1,
          letterSpacing: '-0.02em',
        }}
      >
        <span className="block text-white">Venture without edges.</span>
        <span className="block" style={{ color: 'rgba(255,255,255,0.55)' }}>
          Uncover with keen instinct.
        </span>
      </h1>

      {/* Bottom block */}
      <div
        className={`fixed bottom-14 left-0 right-0 z-20 flex flex-col items-center gap-6 px-6 transition-all duration-1000 delay-300 ${fade}`}
      >
        <p className="max-w-[620px] text-[15px] leading-relaxed text-center">
          <span className="text-white">
            Our smart itineraries shape around you — your rhythm, your vibe, your hunger for
            adventure.
          </span>
          <span className="text-white/55"> Each getaway is tailored, seamless, and wholly yours.</span>
        </p>

        <button
          type="button"
          className="bg-white text-black text-[15px] font-medium rounded-full px-8 py-3.5 transition-all duration-300 hover:scale-[1.03] hover:shadow-[0_0_32px_4px_rgba(255,255,255,0.2)] active:scale-[0.97]"
        >
          Plan my escape today
        </button>

        <div className="flex items-center gap-2 text-[11px] font-medium tracking-[0.14em] text-white/70">
          <Lock size={13} strokeWidth={1.5} />
          <span>SECURE BY DESIGN. ZERO DATA LEAKS.</span>
        </div>
      </div>
    </div>
  )
}
