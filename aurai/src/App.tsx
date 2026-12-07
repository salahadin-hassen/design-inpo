import { useState, type FormEvent } from 'react'
import { Menu, X } from 'lucide-react'

// Pexels video 7222195 by cottonbro studio (Pexels license, free for commercial use)
const VIDEO_URL = `${import.meta.env.BASE_URL}hero.mp4`
const POSTER_URL = `${import.meta.env.BASE_URL}hero-poster.jpg`

const FEATURES = ['Smart Therapy', 'Real-time Healing', 'Insights into outcomes']
const LINKS = ['Story', 'Benefits', 'Connect']

function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" fill="currentColor" className={className} aria-hidden="true">
      <path d="M 228 0 C 172.772 0 128 44.772 128 100 L 128 0 L 0 0 L 0 28 C 0 83.228 44.772 128 100 128 L 0 128 L 0 256 L 28 256 C 83.228 256 128 211.228 128 156 L 128 256 L 256 256 L 256 228 C 256 172.772 211.228 128 156 128 L 256 128 L 256 0 Z" />
    </svg>
  )
}

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [email, setEmail] = useState('')

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    alert(`Thanks for joining! We'll reach you at: ${email}`)
    setEmail('')
  }

  return (
    <section className="relative h-screen w-full overflow-hidden bg-black font-inter">
      <video
        className="absolute inset-0 h-full w-full object-cover object-[80%_center] md:object-right lg:object-center"
        src={VIDEO_URL}
        poster={POSTER_URL}
        autoPlay
        loop
        muted
        playsInline
      />

      <div className="absolute inset-0 z-10 flex flex-col px-4 sm:px-10 lg:px-12 py-4 sm:py-8">
        <nav className="flex items-center justify-between">
          <div className="flex items-center bg-black/20 backdrop-blur-md rounded-2xl border border-white/10 px-4 py-2.5 sm:px-6 sm:py-4">
            <div className="flex items-center gap-2 sm:gap-3">
              <Logo className="w-5 h-5 sm:w-7 sm:h-7 text-white" />
              <span className="font-askan text-white text-base sm:text-xl tracking-wide">Aurai</span>
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="ml-4 sm:ml-32 md:ml-64 lg:ml-96 text-white"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="w-5 h-5 sm:w-6 sm:h-6" /> : <Menu className="w-5 h-5 sm:w-6 sm:h-6" />}
            </button>
          </div>

          <button
            type="button"
            className="hidden sm:block bg-white text-gray-900 font-medium text-sm px-6 py-3 rounded-full hover:bg-white/90 transition-colors"
          >
            Join the list
          </button>
        </nav>

        {menuOpen && (
          <div className="sm:hidden absolute top-[4.5rem] left-4 right-4 bg-black/30 backdrop-blur-xl rounded-2xl p-5 border border-white/10">
            <ul className="flex flex-col gap-4">
              {LINKS.map((link) => (
                <li key={link}>
                  <a href={`#${link.toLowerCase()}`} onClick={() => setMenuOpen(false)} className="text-white text-base">
                    {link}
                  </a>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-5 w-full bg-white text-gray-900 font-medium text-sm px-6 py-3 rounded-full"
            >
              Join the list
            </button>
          </div>
        )}

        <div className="flex-1 sm:hidden" />

        <div className="flex flex-col sm:flex-1 sm:flex-row sm:items-end pb-4 sm:pb-12 lg:pb-16 sm:mt-auto">
          <div className="flex flex-col gap-4 sm:gap-6 sm:flex-1">
            <h1 className="font-askan text-white text-[2rem] sm:text-[3.5rem] md:text-[4.5rem] lg:text-[5.5rem] leading-[1.05] tracking-tight max-w-[700px]">
              Your calm is always within.
            </h1>
            <p className="text-white/70 text-xs sm:text-base md:text-lg max-w-[520px] leading-relaxed">
              Aurai is your always-on wellness companion. Built by leading therapists, it brings you the care and
              clarity right when you need it.
            </p>

            <form
              onSubmit={handleSubmit}
              className="relative w-full max-w-[460px] bg-black/30 backdrop-blur-md rounded-full border border-white/10"
            >
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Your email address"
                aria-label="Email address"
                className="w-full bg-transparent text-white placeholder:text-white/50 outline-none px-4 sm:px-6 py-3 sm:py-4 pr-32 sm:pr-44 text-sm"
              />
              <button
                type="submit"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 bg-white text-gray-900 text-xs sm:text-sm font-medium px-3 sm:px-6 py-2 sm:py-3 rounded-full hover:bg-white/90 transition-colors"
              >
                Join the list
              </button>
            </form>

            <div className="flex sm:hidden flex-wrap gap-2 mt-2">
              {FEATURES.map((f) => (
                <span
                  key={f}
                  className="bg-black/30 backdrop-blur-md text-white text-xs px-3 py-1.5 rounded-full border border-white/10"
                >
                  {f}
                </span>
              ))}
            </div>
          </div>

          <div className="hidden sm:flex flex-col items-end gap-2 self-end">
            {FEATURES.map((f) => (
              <span
                key={f}
                className="bg-black/30 backdrop-blur-md text-white text-xs sm:text-sm px-4 py-2 rounded-full border border-white/10"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
