import { useEffect, useState } from 'react'
import { ChevronUp } from 'lucide-react'

const LINKS = ['Projects', 'Plans', 'Team', 'FAQs', 'Get in Touch']

export default function Navbar() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    const onKey = (e) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <header className="navbar">
        <div className="navbar-inner">
          <a href="#" className="logo" aria-label="Alwayzz home">
            Alwayzz<span className="logo-mark">®</span>
          </a>
          <button
            type="button"
            className={`menu-btn${open ? ' is-open' : ''}`}
            aria-expanded={open}
            aria-controls="nav-drawer"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? 'Close' : 'Menu'}
            <ChevronUp size={16} className="menu-icon" />
          </button>
        </div>
      </header>

      <div id="nav-drawer" className={`drawer${open ? ' is-open' : ''}`} aria-hidden={!open}>
        <nav className="drawer-nav">
          {LINKS.map((label, i) => (
            <a
              key={label}
              href={`#${label.toLowerCase().replace(/\s+/g, '-')}`}
              className="drawer-link"
              style={{ transitionDelay: open ? `${0.08 + i * 0.05}s` : '0s' }}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
            >
              {label}
            </a>
          ))}
        </nav>
        <footer className="drawer-footer">© {new Date().getFullYear()} Alwayzz®. All rights reserved.</footer>
      </div>
    </>
  )
}
