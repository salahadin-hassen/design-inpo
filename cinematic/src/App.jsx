import { useState } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Menu,
  Play,
  Search,
  Star,
  User,
  X,
} from 'lucide-react'

const VIDEO_URL =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260406_094145_4a271a6c-3869-4f1c-8aa7-aeb0cb227994.mp4'

const NAV_LINKS = ['Movies', 'TV Series', "Editor's Pick", 'Interviews', 'User Reviews']

const delay = (ms) => ({ animationDelay: `${ms}ms` })

function Navbar({ menuOpen, setMenuOpen }) {
  return (
    <nav className="relative z-50 flex items-center justify-between px-4 sm:px-6 md:px-12 py-4 md:py-6">
      <a
        href="#"
        className="animate-blur-fade-up flex items-center h-8 md:h-10 text-lg md:text-2xl font-semibold tracking-[0.25em]"
        style={delay(0)}
      >
        CINEMATIC
      </a>

      <ul className="hidden lg:flex items-center gap-8">
        {NAV_LINKS.map((link, i) => (
          <li key={link}>
            <a
              href="#"
              className="animate-blur-fade-up inline-block text-sm hover:text-gray-300 transition-colors"
              style={delay(100 + i * 50)}
            >
              {link}
            </a>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-3">
        <button
          type="button"
          className="animate-blur-fade-up liquid-glass hidden sm:flex items-center gap-2 rounded-full px-4 md:px-6 py-2 text-sm"
          style={delay(350)}
        >
          Search
          <Search size={18} />
        </button>
        <button
          type="button"
          aria-label="Profile"
          className="animate-blur-fade-up liquid-glass hidden sm:flex items-center justify-center w-10 h-10 rounded-full"
          style={delay(400)}
        >
          <User size={18} />
        </button>
        <button
          type="button"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((o) => !o)}
          className="animate-blur-fade-up liquid-glass lg:hidden flex items-center justify-center w-10 h-10 rounded-full"
          style={delay(350)}
        >
          <span className="relative w-[18px] h-[18px]">
            <Menu
              size={18}
              className={`absolute inset-0 transition-all duration-500 ease-out ${
                menuOpen ? 'rotate-180 opacity-0 scale-50' : 'rotate-0 opacity-100 scale-100'
              }`}
            />
            <X
              size={18}
              className={`absolute inset-0 transition-all duration-500 ease-out ${
                menuOpen ? 'rotate-0 opacity-100 scale-100' : '-rotate-180 opacity-0 scale-50'
              }`}
            />
          </span>
        </button>
      </div>
    </nav>
  )
}

function MobileMenu({ open, onNavigate }) {
  return (
    <div
      className={`lg:hidden absolute left-0 right-0 top-[72px] z-40 bg-gray-900/95 backdrop-blur-lg border-t border-b border-gray-800 shadow-2xl transition-all duration-500 ease-out ${
        open ? 'translate-y-0 opacity-100' : '-translate-y-4 opacity-0 pointer-events-none'
      }`}
    >
      <ul className="flex flex-col px-4 sm:px-6 py-4">
        {NAV_LINKS.map((link, i) => (
          <li
            key={link}
            className={`transition-all duration-500 ease-out ${
              open ? 'translate-x-0 opacity-100' : '-translate-x-4 opacity-0'
            }`}
            style={{ transitionDelay: open ? `${i * 50}ms` : '0ms' }}
          >
            <a
              href="#"
              onClick={onNavigate}
              className="block py-3 px-3 rounded-lg text-base hover:bg-gray-800/50 transition-colors"
            >
              {link}
            </a>
          </li>
        ))}
      </ul>

      <div
        className={`sm:hidden flex items-center gap-3 mx-4 py-4 border-t border-gray-800 transition-all duration-500 ease-out ${
          open ? 'translate-x-0 opacity-100' : '-translate-x-4 opacity-0'
        }`}
        style={{ transitionDelay: open ? `${NAV_LINKS.length * 50}ms` : '0ms' }}
      >
        <button
          type="button"
          className="liquid-glass flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm"
        >
          Search
          <Search size={18} />
        </button>
        <button
          type="button"
          aria-label="Profile"
          className="liquid-glass flex items-center justify-center w-10 h-10 rounded-full"
        >
          <User size={18} />
        </button>
      </div>
    </div>
  )
}

function HeroContent() {
  return (
    <div className="relative z-10 flex-1 flex flex-col justify-end px-4 sm:px-6 md:px-12 pb-8 md:pb-16">
      <div className="flex flex-col md:flex-row items-start md:items-end gap-8">
        <div className="flex-1">
          <div
            className="animate-blur-fade-up flex flex-wrap items-center gap-3 sm:gap-6 mb-6 md:mb-8 text-xs sm:text-sm"
            style={delay(300)}
          >
            <span className="flex items-center gap-2">
              <Star size={16} className="fill-white sm:w-5 sm:h-5" />
              <span className="font-medium">8.7/10 IMDB</span>
            </span>
            <span className="flex items-center gap-2">
              <Clock size={16} />
              132 min
            </span>
            <span className="flex items-center gap-2">
              <Calendar size={16} />
              April, 2025
            </span>
          </div>

          <h1
            className="animate-blur-fade-up text-3xl sm:text-5xl md:text-6xl lg:text-7xl font-normal mb-4 md:mb-6"
            style={{ ...delay(400), letterSpacing: '-0.04em' }}
          >
            Step Through. Work Smarter.
          </h1>

          <p
            className="animate-blur-fade-up text-base sm:text-lg md:text-xl text-gray-400 mb-6 md:mb-12 max-w-2xl"
            style={delay(500)}
          >
            A voyage through forgotten realms, where past and future intertwine.
          </p>

          <div className="flex flex-wrap gap-3 sm:gap-4">
            <button
              type="button"
              className="animate-blur-fade-up flex items-center gap-2 bg-white text-black rounded-full font-medium px-6 sm:px-8 py-2.5 sm:py-3 hover:bg-gray-200 transition-colors"
              style={delay(600)}
            >
              <Play size={18} className="fill-black" />
              Watch Now
            </button>
            <button
              type="button"
              className="animate-blur-fade-up liquid-glass rounded-full font-medium px-6 sm:px-8 py-2.5 sm:py-3"
              style={delay(700)}
            >
              Learn More
            </button>
          </div>
        </div>

        <div className="flex gap-3 w-full md:w-auto justify-start md:justify-end">
          <button
            type="button"
            className="animate-blur-fade-up liquid-glass flex items-center gap-2 rounded-full px-4 sm:px-6 py-2.5 sm:py-3 text-sm"
            style={delay(800)}
          >
            <ChevronLeft size={18} />
            Previous
          </button>
          <button
            type="button"
            className="animate-blur-fade-up liquid-glass flex items-center gap-2 rounded-full px-4 sm:px-6 py-2.5 sm:py-3 text-sm"
            style={delay(900)}
          >
            Next
            <ChevronRight size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <main className="relative h-dvh overflow-hidden bg-black text-white">
      <video
        className="fixed inset-0 z-0 w-full h-full object-cover"
        src={VIDEO_URL}
        autoPlay
        loop
        muted
        playsInline
      />

      <div className="bottom-blur-mask fixed inset-0 z-[1] pointer-events-none backdrop-blur-xl" />

      <div className="relative flex flex-col h-full">
        <Navbar menuOpen={menuOpen} setMenuOpen={setMenuOpen} />
        <MobileMenu open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        <HeroContent />
      </div>
    </main>
  )
}
