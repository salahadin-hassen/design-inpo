import { useEffect, useRef } from 'react'

const VIDEO_SRC =
  'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260826_041744_63efcd78-bf7d-4039-99e2-2461e8a61903.mp4'
const SENSITIVITY = 0.8

export default function ScrubVideo() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const targetTime = useRef(0)
  const seeking = useRef(false)

  const seekTo = (video: HTMLVideoElement, time: number) => {
    seeking.current = true
    video.currentTime = time
  }

  useEffect(() => {
    let prevX: number | null = null

    const onMouseMove = (e: MouseEvent) => {
      const video = videoRef.current
      const currentX = e.clientX
      if (prevX === null) {
        prevX = currentX
        return
      }
      const delta = currentX - prevX
      prevX = currentX

      if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return

      const offset = (delta / window.innerWidth) * SENSITIVITY * video.duration
      targetTime.current = Math.min(video.duration, Math.max(0, targetTime.current + offset))

      if (!seeking.current) seekTo(video, targetTime.current)
    }

    window.addEventListener('mousemove', onMouseMove)
    return () => window.removeEventListener('mousemove', onMouseMove)
  }, [])

  const onSeeked = () => {
    const video = videoRef.current
    seeking.current = false
    // If the target moved while we were seeking, queue one more seek.
    if (video && Math.abs(video.currentTime - targetTime.current) > 0.01) {
      seekTo(video, targetTime.current)
    }
  }

  return (
    <video
      ref={videoRef}
      src={VIDEO_SRC}
      muted
      playsInline
      preload="auto"
      onSeeked={onSeeked}
      className="fixed inset-0 z-0 h-full w-full object-cover"
      style={{ objectPosition: '70% center' }}
    />
  )
}
