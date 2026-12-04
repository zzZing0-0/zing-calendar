// A failed transaction remains at the head. Each caller's promise resolves
// only after its own original write commits, including after a later retry.
export class PersistenceQueue {
  private writes: Array<() => Promise<void>> = []
  private active?: Promise<void>
  private retry?: ReturnType<typeof setTimeout>
  private delay = 1000
  private failed = false
  private listeners = new Set<() => void>()

  hasFailure = () => this.failed
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private setFailed(value: boolean) {
    if (this.failed === value) return
    this.failed = value
    for (const listener of this.listeners) listener()
  }

  enqueue<T>(write: () => Promise<T>): Promise<T> {
    const committed = new Promise<T>(resolve => {
      this.writes.push(async () => { resolve(await write()) })
    })
    if (!this.retry) void this.drain().catch(() => {}) // drain retains and retries the head
    return committed
  }

  drain(): Promise<void> {
    if (this.active) return this.active
    clearTimeout(this.retry)
    this.retry = undefined
    this.active = Promise.resolve().then(async () => {
      try {
        while (this.writes.length) {
          await this.writes[0]()
          this.writes.shift()
        }
        this.setFailed(false)
        this.delay = 1000
      } catch (error) {
        this.setFailed(true)
        this.retry = setTimeout(() => { void this.drain().catch(() => {}) }, this.delay)
        this.delay = Math.min(60_000, this.delay * 2)
        throw error
      } finally {
        this.active = undefined
      }
    })
    return this.active
  }
}
