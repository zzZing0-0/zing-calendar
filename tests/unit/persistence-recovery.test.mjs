import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PersistenceQueue } from '../../src/features/sync/persistenceQueue.ts'

test('repeated failures block all drains and preserve every subsequent operation in order', async () => {
  const queue = new PersistenceQueue()
  const changes = []
  let writable = false, attempts = 0
  const first = queue.enqueue(async () => {
    attempts++
    if (!writable) throw new Error('quota')
    changes.push('add')
    return 1
  })
  const second = queue.enqueue(async () => { changes.push('edit'); return 2 })
  const third = queue.enqueue(async () => { changes.push('delete'); return 3 })
  await assert.rejects(queue.drain(), /quota/)
  await assert.rejects(queue.drain(), /quota/)
  assert.equal(queue.hasFailure(),true)
  assert.deepEqual(changes,[])
  writable = true
  await Promise.all([queue.drain(),queue.drain()])
  assert.deepEqual(await Promise.all([first,second,third]),[1,2,3])
  assert.deepEqual(changes,['add','edit','delete'])
  assert.equal(attempts,3)
  assert.equal(queue.hasFailure(),false)
})

test('quiet queue retries failed writes even without GitHub credentials or a new edit', async t => {
  t.mock.timers.enable({apis:['setTimeout']})
  const queue = new PersistenceQueue(), states = []
  queue.subscribe(()=>states.push(queue.hasFailure()))
  let attempts = 0
  const saved = queue.enqueue(async () => {
    if (++attempts === 1) throw new Error('temporary failure')
    return 'committed'
  })
  await assert.rejects(queue.drain())
  t.mock.timers.tick(1000)
  assert.equal(await saved,'committed')
  await queue.drain()
  assert.deepEqual(states,[true,false])
})
