import Marquee from './Marquee.jsx'

const LOGOS = [
  { name: 'Airbnb', font: "'Cedarville Cursive', cursive", weight: 700 },
  { name: 'Shopify', font: 'system-ui, sans-serif', weight: 800 },
  { name: 'Notion', font: 'Georgia, serif', weight: 500 },
  { name: 'Linear', font: "'Inter', sans-serif", weight: 600 },
  { name: 'Webflow', font: "'Inter', sans-serif", weight: 700 },
  { name: 'Figma', font: 'system-ui, sans-serif', weight: 600 },
  { name: 'Slack', font: 'Georgia, serif', weight: 700 },
  { name: 'Stripe', font: 'system-ui, sans-serif', weight: 800 },
  { name: 'Vercel', font: "'Inter', sans-serif", weight: 600 },
  { name: 'Framer', font: "'Source Serif 4', serif", weight: 600 },
]

export default function TrustedBy() {
  return (
    <section className="trusted">
      <p className="trusted-label">Partnered with top-tier companies globally</p>
      <Marquee
        className="trusted-marquee"
        items={LOGOS}
        renderItem={(logo, key) => (
          <span className="trusted-logo" key={key} style={{ fontFamily: logo.font, fontWeight: logo.weight }}>
            {logo.name}
          </span>
        )}
      />
    </section>
  )
}
