import { useEffect, useRef, useState } from 'react'

type Feedback = { title: string; message: string; duration: number; theme: 'dark' | 'light' }

export function useSyncFeedback(theme: 'dark' | 'light' | 'random') {
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const failed = useRef(false)
  const show = (title: string, message: string, duration: number) => {
    setFeedback({ title, message, duration, theme: theme === 'random' ? (Math.random() < .5 ? 'dark' : 'light') : theme })
  }
  const success = (automatic: boolean, changed: boolean) => {
    const recovered = failed.current
    failed.current = false
    if (!automatic || changed || recovered) show(automatic ? '✓ 自动同步' : '✓ 手动同步', recovered ? '同步已恢复' : '同步成功', automatic ? 2000 : 3000)
  }
  const failure = (automatic: boolean, message: string) => {
    if (!automatic || !failed.current) show('⚠ 同步失败', message, 5000)
    failed.current = true
  }
  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(null), feedback.duration)
    return () => window.clearTimeout(timer)
  }, [feedback])
  return { feedback, success, failure, dismiss: () => setFeedback(null) }
}
