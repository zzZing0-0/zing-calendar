import { useLayoutEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { saveEntityWithSync, type SyncEntityType } from '../../db/calendar'

import { PersistenceQueue } from './persistenceQueue'

export const persistenceQueue = new PersistenceQueue()
export let persistenceGeneration = 0

export function queuePersistence<T>(write: () => Promise<T>) {
  persistenceGeneration++
  return persistenceQueue.enqueue(write)
}

export const drainPersistence = () => persistenceQueue.drain()

const hydrationSources = new WeakMap<any[], any[]>()
export function fromStorage<T>(rows: T[], source: T[]) {
  hydrationSources.set(rows, source)
  return rows
}

export function useEntityPersistence(entityType: SyncEntityType, rows: any[], hydrated: boolean, setRevision: Dispatch<SetStateAction<number>>) {
  const previous = useRef<any[] | undefined>(undefined)
  useLayoutEffect(() => {
    if (!hydrated || previous.current === rows) return
    const notify = previous.current !== undefined
    const baseline = hydrationSources.get(rows) ?? previous.current ?? rows
    previous.current = rows
    if (baseline === rows) return
    void queuePersistence(() => saveEntityWithSync(entityType, rows, baseline)).then(changed => {
      if (changed && notify) setRevision(value => value + 1)
    }).catch(error => console.error(`Failed to persist ${entityType} with its sync journal`, error))
  }, [entityType, rows, hydrated, setRevision])
}
