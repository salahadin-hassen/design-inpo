/** 83.456 -> "1:23.45" */
export function formatTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const cs = Math.floor(s * 100 + 1e-6);
  const m = Math.floor(cs / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const frac = cs % 100;
  return `${m}:${String(sec).padStart(2, '0')}.${String(frac).padStart(2, '0')}`;
}
