export class SyncScheduler {
  private timer?: ReturnType<typeof setTimeout>
  private firstWrite?: number
  private writeDue = 0
  private retryDelay = 5000
  private retryAfter = 0
  private running = false
  private stopped = false

  private reportError: (message: string) => void
  private attempt: () => Promise<boolean>

  constructor(attempt: () => Promise<boolean>, reportError: (message: string) => void = () => {}) {
    this.attempt = attempt
    this.reportError = reportError
  }

  changed() {
    const now = Date.now()
    this.firstWrite ??= now
    this.writeDue = Math.min(now + 30_000, this.firstWrite + 180_000)
    this.schedule(this.writeDue)
  }

  check() { this.schedule(Date.now()) }

  private schedule(at: number) {
    clearTimeout(this.timer)
    if (!this.stopped) this.timer = setTimeout(() => void this.run(), Math.max(0, Math.max(at, this.retryAfter) - Date.now()))
  }

  private async run() {
    if (this.running || this.stopped) return
    if (!navigator.onLine) return
    this.running = true
    this.firstWrite = undefined
    try {
      let succeeded = false
      try {
        succeeded = await this.attempt()
      } catch (error) {
        this.reportError(`同步失败 · ${error instanceof Error ? error.message : String(error)}`)
      }
      if (succeeded) {
        this.retryAfter = 0
        this.retryDelay = 5000
      } else {
        this.retryAfter = Date.now() + this.retryDelay
        this.retryDelay = Math.min(300_000, this.retryDelay * 2)
        this.schedule(this.retryAfter)
      }
    } finally {
      this.running = false
      if (this.firstWrite !== undefined) {
        this.schedule(this.writeDue)
      }
    }
  }

  stop() {
    this.stopped = true
    clearTimeout(this.timer)
  }
}

// Coordinate GitHub requests and destructive local transactions across tabs.
// Older engines still use App's synchronous lock within the mounted instance.
export function acquireDeviceSync(): Promise<() => void> {
  if (!navigator.locks) return Promise.resolve(() => {})
  return new Promise((acquired, reject) => {
    void navigator.locks.request('zing:github-sync', { ifAvailable: true }, lock => {
      if (!lock) throw new Error('其他页面正在同步或恢复数据，请稍后再试')
      return new Promise<void>(release => acquired(release))
    }).catch(reject)
  })
}
