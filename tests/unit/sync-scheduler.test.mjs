import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SyncScheduler } from '../../src/features/sync/scheduler.ts'

function clock(t, attempt) {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 0 })
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  t.after(() => { delete navigator.onLine })
  const scheduler = new SyncScheduler(attempt)
  t.after(() => scheduler.stop())
  return { scheduler, tick: async ms => { t.mock.timers.tick(ms); await Promise.resolve() } }
}

test('30 seconds of silence, or 180 seconds of continuous local commits', async t => {
  const calls = []
  const { scheduler, tick } = clock(t, async () => { calls.push(Date.now()); return true })
  scheduler.changed()
  await tick(20_000)
  scheduler.changed()
  await tick(29_999)
  assert.deepEqual(calls, [])
  await tick(1)
  scheduler.changed()
  for (let n = 0; n < 8; n++) {
    await tick(20_000)
    scheduler.changed()
  }
  await tick(19_999)
  assert.deepEqual(calls, [50_000])
  await tick(1)
  assert.deepEqual(calls, [50_000, 230_000])
})

test('overlapping triggers stay exclusive and an in-flight edit gets another round', async t => {
  let calls = 0, release
  const { scheduler, tick } = clock(t, () => { calls++; return new Promise(resolve => { release = resolve }) })
  scheduler.check()
  await tick(1)
  scheduler.check()
  await tick(1)
  scheduler.changed()
  await tick(30_000)
  assert.equal(calls, 1)
  release(true)
  await Promise.resolve()
  await tick(30_000)
  assert.equal(calls, 2)
  release(true)
})

test('offline waits for connectivity and failed requests back off up to five minutes', async t => {
  let calls = 0
  const { scheduler, tick } = clock(t, async () => { calls++; return false })
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: false })
  scheduler.check()
  await tick(500_000)
  assert.equal(calls, 0)
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true })
  scheduler.check()
  await tick(1)
  for (const [index, delay] of [5000,10000,20000,40000,80000,160000,300000,300000].entries()) {
    scheduler.check()
    await tick(delay-1)
    assert.equal(calls, index+1)
    await tick(1)
    assert.equal(calls, index+2)
  }
})

test('thrown and rejected attempts retry with backoff and a success resets the delay', async t => {
  let count = 0
  const { scheduler, tick } = clock(t, () => {
    count++
    if (count === 1) throw new Error('sync throw')
    if (count === 2 || count === 4) return Promise.reject(new Error('network rejection'))
    return Promise.resolve(true)
  })
  scheduler.check()
  await tick(1)
  for (const [i, delay] of [5000,10000].entries()) {
    await tick(delay-1)
    assert.equal(count,i+1)
    await tick(1)
    assert.equal(count,i+2)
  }
  scheduler.check()
  await tick(1)
  assert.equal(count,4)
  await tick(5000)
  assert.equal(count,5)
})
