import { test, expect } from '@playwright/test'
import { createElement, type SetStateAction } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useFocusRuntime } from '../../src/features/focus/useFocusRuntime'
import { activeFocusSession, taskFocusSeconds } from '../../src/domain/focus'
import { focusHistoryForTask } from '../../src/domain/focusHistorySelectors'
import { cascadeTrashTaskFocus } from '../../src/domain/taskFocusLifecycle'
import { createTaskFocusSession } from '../../src/domain/focusRuntime'
import type { FocusSession, Task, TaskStatus } from '../../src/types'
import { databaseCall, showToday, startV217 } from '../helpers/v217Harness'

const startedAt = '2026-10-25T04:00:00.000Z'
const endedAt = '2026-10-25T04:15:30.000Z'
const endMs = Date.parse(endedAt)
const task: Task = { id:'t', title:'专注联动', date:'2026-10-25', allDay:true, priority:1, status:'todo', createdAt:startedAt, updatedAt:startedAt }
const running = createTaskFocusSession({ id:'s', taskId:task.id, startedAt, tagIds:['default'] })

// Capture the real hook callbacks without mounting browser timers. Retain the
// original render so a second call also exercises stale event handlers.
function runtimeFor(session: FocusSession) {
  const captures: ReturnType<typeof useFocusRuntime>[] = []
  let rows = [session]
  const statuses: TaskStatus[] = []
  const noop = () => {}
  function setFocusSessions(update: SetStateAction<FocusSession[]>) {
    rows = typeof update === 'function' ? update(rows) : update
  }
  function Probe() {
    const runtime = useFocusRuntime({
      activeTasks:[task], tasks:[task], viewingTask:task, focusSessions:rows, focusHydrated:true,
      habits:[], notes:[], tags:[], maxFocusHours:2, keepScreenAwakeDuringFocus:false, timerNow:endMs,
      setRequestedHabitId:noop, setRequestedNoteId:noop, setTags:noop, setMainView:noop,
      setViewingTask:noop, setTimerNow:noop,
      setFocusSessions,
      setTaskStatus(item, status) {
        statuses.push(status)
        runtime.onTaskStatusChange(item, status, endMs)
      },
    })
    captures.push(runtime)
    return null
  }
  renderToStaticMarkup(createElement(Probe))
  return { runtime: captures[0], statuses, rows: () => rows }
}

for (const status of ['completed','abandoned'] as const) {
  test('task runtime ends once on ' + status, () => {
    const { runtime, rows } = runtimeFor(running)
    runtime.onTaskStatusChange(task, 'todo', endMs)
    expect(rows()).toEqual([running])
    runtime.onTaskStatusChange(task, status, endMs)
    runtime.onTaskStatusChange(task, status, endMs + 60000)
    runtime.stopTaskTimer(task, false, endMs + 120000)
    expect(rows()).toEqual([{ ...running, endedAt, updatedAt:endedAt, durationSeconds:930 }])
    expect(activeFocusSession(rows())).toBeNull()
    expect(taskFocusSeconds(task.id, rows(), endMs + 600000)).toBe(930)
  })
}

test('details completion delegates once, ordinary and capped stops leave status alone', () => {
  const details = runtimeFor(running)
  details.runtime.stopTaskTimer(task, true)
  expect(details.statuses).toEqual(['completed'])
  expect(details.rows()).toMatchObject([{ endedAt, durationSeconds:930 }])
  const manual = runtimeFor(running)
  manual.runtime.stopTaskTimer(task, false, endMs)
  expect(manual.statuses).toEqual([])
  expect(manual.rows()).toMatchObject([{ endedAt, durationSeconds:930 }])
  const capped = runtimeFor(running)
  capped.runtime.stopTaskTimer(task, false, Date.parse(startedAt) + 9000000)
  expect(capped.statuses).toEqual([])
  expect(capped.rows()).toMatchObject([{ endedAt:'2026-10-25T06:00:00.000Z', durationSeconds:7200 }])
})

test('terminal task transitions leave unrelated focus sessions running', () => {
  for (const context of [undefined, {kind:'note',noteId:'t'}, {kind:'habit',habitId:'t'}, {kind:'task',taskId:'other'}] as const) {
    const session = { ...running, context }
    const { runtime, rows } = runtimeFor(session)
    runtime.onTaskStatusChange(task, 'completed', endMs)
    runtime.onTaskStatusChange(task, 'abandoned', endMs)
    expect(activeFocusSession(rows())).toEqual(session)
  }
})

test.use({ timezoneId:'Asia/Shanghai' })
test('calendar completion persists the original timer and remains stopped after reload', async ({page}) => {
  await startV217(page, { tasks:[task], time:startedAt })
  await page.clock.setFixedTime(new Date(startedAt))
  await showToday(page)
  const drawer = page.locator('.day-drawer')
  await drawer.getByText(task.title, { exact:true }).click()
  await page.locator('.task-viewer .ui-focus-card-start').click()
  const sessions = () => databaseCall<FocusSession[]>(page, 'return db.loadFocusSessions()')
  await expect.poll(sessions).toMatchObject([{ startedAt, context:running.context }])
  const [original] = await sessions()
  await page.locator('.task-viewer .close-button').click()
  await page.clock.setFixedTime(new Date(endedAt))
  await drawer.getByRole('button', {name:'完成 ' + task.title, exact:true}).click()
  const tasks = () => databaseCall<Task[]>(page, 'return db.loadTasks()')
  await expect.poll(tasks).toMatchObject([{ id:task.id, status:'completed', completedAt:endedAt }])
  const expected = [{ ...original, endedAt, updatedAt:endedAt, durationSeconds:930 }]
  await expect.poll(sessions).toEqual(expected)
  await page.clock.setFixedTime(new Date(endMs + 600000))
  await page.reload()
  await showToday(page)
  expect(await tasks()).toMatchObject([{ status:'completed', completedAt:endedAt }])
  expect(await sessions()).toEqual(expected)
  await drawer.getByText(task.title, { exact:true }).click()
  await expect(page.locator('.task-viewer .ui-focus-card-running')).toHaveCount(0)
  await page.locator('.task-viewer .ui-focus-card-history').click()
  await expect(page.locator('.task-viewer .focus-history-item')).toHaveCount(1)
})

for (const entry of ['inbox', 'overdue', 'details'] as const) {
  test(entry + ' completion saves one finished session across reload', async ({page}) => {
    const date = entry === 'inbox' ? null : entry === 'overdue' ? '2026-10-24' : task.date
    await startV217(page, { tasks:[{ ...task, date }], time:startedAt })
    await page.clock.setFixedTime(new Date(startedAt))
    const trigger = page.getByRole('button', {name:entry === 'inbox' ? /^打开收集箱/ : /^打开已逾期任务/})
    if (entry === 'details') {
      await showToday(page)
      await page.locator('.day-drawer').getByText(task.title, { exact:true }).click()
    } else {
      await trigger.click()
      await page.locator('.overdue-inbox-panel .overdue-task-link').filter({hasText:task.title}).click()
    }
    const viewer = page.locator('.task-viewer')
    await viewer.locator('.ui-focus-card-start').click()
    await expect(viewer.locator('.task-timer-lock-note')).toBeVisible()
    await expect(viewer.locator('.task-view-delete')).toHaveCount(0)
    const sessions = () => databaseCall<FocusSession[]>(page, 'return db.loadFocusSessions()')
    await expect.poll(sessions).toMatchObject([{ startedAt, context:running.context }])
    const [original] = await sessions()
    await page.clock.setFixedTime(new Date(endedAt))
    if (entry === 'details') {
      await viewer.getByRole('button', {name:'完成任务', exact:true}).click()
    } else {
      await viewer.locator('.close-button').click()
      if (entry === 'overdue') {
        await page.locator('.day-drawer .drawer-header .close-button').click()
        await trigger.click()
      }
      await page.locator('.overdue-inbox-panel').getByRole('button', {name:'完成 ' + task.title}).click()
    }
    const tasks = () => databaseCall<Task[]>(page, 'return db.loadTasks()')
    const expected = [{ ...original, endedAt, updatedAt:endedAt, durationSeconds:930 }]
    await expect.poll(tasks).toMatchObject([{ id:task.id, status:'completed', completedAt:endedAt }])
    await expect.poll(sessions).toEqual(expected)
    await page.clock.setFixedTime(new Date(endMs + 600000))
    await page.reload()
    await expect(page.locator('.calendar-card')).toBeVisible()
    expect(await tasks()).toMatchObject([{ status:'completed', completedAt:endedAt }])
    const saved = await sessions()
    expect(saved).toEqual(expected)
    expect(activeFocusSession(saved)).toBeNull()
    expect(focusHistoryForTask(task, saved, endMs + 600000)).toEqual({ sessions:expected, seconds:930 })
  })
}

for (const legacy of [false, true]) {
  test('trash restore persists a closed ' + (legacy ? 'legacy' : 'new') + ' session after reload', async ({page}) => {
    const deleted = { ...task, trashedAt:endedAt, updatedAt:endedAt }
    const rows = legacy ? [{ ...running, trashedByTaskId:task.id, trashedAt:endedAt, updatedAt:endedAt }]
      : cascadeTrashTaskFocus([running], task.id, endedAt, 7200)
    await startV217(page, { tasks:[deleted], time:new Date(endMs + 600000).toISOString() })
    await databaseCall(page, 'await db.saveFocusSessions(' + JSON.stringify(rows) + ')')
    await page.reload()
    await page.getByRole('button', {name:/^打开回收站/}).click()
    await page.locator('.trash-inbox-item').filter({hasText:task.title}).getByRole('button',{name:'恢复',exact:true}).click()
    const sessions = () => databaseCall<FocusSession[]>(page, 'return db.loadFocusSessions()')
    await expect.poll(() => databaseCall(page, 'return (await db.loadTasks()).filter(t=>!t.trashedAt).map(t=>t.id)')).toEqual([task.id])
    await expect.poll(sessions).toMatchObject([{ id:running.id, endedAt, durationSeconds:930 }])
    await page.reload()
    await showToday(page)
    const saved = await sessions()
    expect(saved).toHaveLength(1)
    expect(saved[0].trashedAt).toBeUndefined()
    expect(saved[0].trashedByTaskId).toBeUndefined()
    expect(activeFocusSession(saved)).toBeNull()
    expect(focusHistoryForTask(task, saved, endMs + 600000).seconds).toBe(930)
    await page.locator('.day-drawer').getByText(task.title, {exact:true}).click()
    await expect(page.locator('.task-viewer .ui-focus-card-start')).toBeEnabled()
  })
}
