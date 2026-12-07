import Marquee from './Marquee.jsx'

const SERVICES = ['Brand Identity', 'App Development', 'Visual Design', 'Creative Video', 'Iconography']
const LINE_COUNT = 20

function CurvedLines({ side }) {
  return (
    <div className={`curves curves--${side}`} aria-hidden="true">
      {Array.from({ length: LINE_COUNT }).map((_, i) => {
        const size = 60 + i * 10
        const style =
          side === 'top'
            ? { height: `${size}px`, animationDelay: `${i * 0.25}s` }
            : { width: `${size}px`, animationDelay: `${i * 0.25}s` }
        return <span key={i} className="curve" style={style} />
      })}
    </div>
  )
}

export default function Hero() {
  return (
    <section className="hero">
      <CurvedLines side="left" />
      <CurvedLines side="right" />
      <CurvedLines side="top" />

      <div className="hero-content">
        <Marquee
          className="ticker"
          items={SERVICES}
          renderItem={(s, key) => (
            <span className="ticker-item" key={key}>
              {s}
            </span>
          )}
        />

        <h1 className="hero-title">
          Premium creative <span className="serif-italic">alwayzz</span>
          <sup className="hero-reg">®</sup> on demand.
        </h1>

        <p className="hero-subtitle">
          A flexible design partnership for founders, brands, and agencies who want top craft delivered on their
          timeline.
        </p>

        <div className="cta-row">
          <a href="#plans" className="btn-primary">
            View Plans
          </a>
          <a href="#book" className="btn-book">
            <img
              className="book-avatar"
              src="https://framerusercontent.com/images/hfneFL6CHBi5BnNvCeOaqU9HqE4.png"
              alt=""
              width="40"
              height="40"
            />
            <span className="book-text">
              <span className="book-primary">Chat for 15 minutes</span>
              <span className="book-secondary">
                <span className="green-dot" />
                Pick a slot
              </span>
            </span>
          </a>
        </div>
      </div>

      <div className="progressive-blur" aria-hidden="true" />
    </section>
  )
}
