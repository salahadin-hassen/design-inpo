export default function Marquee({ items, renderItem, className = '', copies = 4 }) {
  return (
    <div className={`marquee ${className}`}>
      <div className="marquee-track">
        {Array.from({ length: copies }).map((_, c) => (
          <div className="marquee-row" key={c} aria-hidden={c > 0}>
            {items.map((item, i) => renderItem(item, `${c}-${i}`))}
          </div>
        ))}
      </div>
    </div>
  )
}
