import { finishedFocusSession, focusTiming } from './focus'
import type { FocusSession, Task } from '../types'

function finishAtDeletion(session: FocusSession, deletedMs: number, maxSeconds: number) {
  if (session.endedAt || !Number.isFinite(deletedMs)) return session
  const startMs = Date.parse(session.startedAt)
  if (!Number.isFinite(startMs) || startMs > deletedMs) return session
  const { dueAtMs } = focusTiming(session, deletedMs, maxSeconds)
  return finishedFocusSession(session, Math.min(deletedMs, dueAtMs ?? deletedMs))
}

export function cascadeTrashTaskFocus(sessions: FocusSession[], taskId: string, trashedAt: string, maxSeconds = Infinity) {
  return sessions.map(session => {
    if (session.trashedAt || session.context?.kind !== 'task' || session.context.taskId !== taskId) return session
    const finished = finishAtDeletion(session, Date.parse(trashedAt), maxSeconds)
    return { ...finished, trashedAt, trashedByTaskId: taskId, updatedAt: trashedAt }
  })
}

export function cascadeRestoreTaskFocus(sessions: FocusSession[], taskId: string, restoredAt: string, maxSeconds = Infinity) {
  return sessions.map(session => {
    if (session.trashedByTaskId !== taskId || session.context?.kind !== 'task' || session.context.taskId !== taskId) return session
    let finished = session
    if (!session.endedAt) {
      // Legacy cascades may lack an end. Never count time in trash or invent a missing timestamp.
      const deletedMs = Date.parse(session.trashedAt ?? '')
      if (!(deletedMs <= Date.parse(restoredAt))) return session
      finished = finishAtDeletion(session, deletedMs, maxSeconds)
      if (!finished.endedAt) return session
    }
    const { trashedAt: _trashedAt, trashedByTaskId: _trashedByTaskId, ...rest } = finished
    return { ...rest, updatedAt: restoredAt }
  })
}

export function permanentlyDeleteTaskFocus(sessions: FocusSession[], taskId: string) {
  return sessions.filter(session => session.context?.kind !== 'task' || session.context.taskId !== taskId)
}

export function purgeTrashWithTaskFocus(sessions: FocusSession[], tasks: Task[]) {
  const trashedTaskIds = new Set(tasks.filter(task => task.trashedAt).map(task => task.id))
  return sessions.filter(session => {
    if (session.trashedAt) return false
    return session.context?.kind !== 'task' || !trashedTaskIds.has(session.context.taskId)
  })
}

// Backward-compatible export for existing Task lifecycle callers/tests; the implementation now covers all Focus contexts.
export { focusSessionParticipatesInStats } from './focusContextLifecycle'
