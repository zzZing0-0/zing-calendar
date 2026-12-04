import { Button } from '../../components/ui/Button'

export type CalendarSyncState = 'saved' | 'pending' | 'working' | 'offline' | 'error' | 'paused' | 'unconfigured'

export interface CalendarSyncButtonProps {
  state: CalendarSyncState
  status: string
  disabled: boolean
  onClick: () => void
}

export function CalendarSyncButton({ state, status, disabled, onClick }: CalendarSyncButtonProps) {
  return <Button className="header-sync-status calendar-sync-button" data-sync-state={state} disabled={disabled} onClick={onClick}
    aria-label={`同步状态：${status}`} aria-description="检查同步变化，确认后写入；未配置时打开同步设置" title={status}>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18h-1a4.5 4.5 0 0 1-.6-8.96 6.5 6.5 0 0 1 12.55 1.2A4 4 0 0 1 18 18h-1" />
      {state==='saved' && <path d="m9 15 2 2 4-4" />}
      {state==='pending' && <path d="M12 19v-7m-3 3 3-3 3 3" />}
      {state==='working' && <g className="sync-cloud-spinner"><path d="M12 12a4 4 0 1 1-4 4"/><path d="M9 12h3v3"/></g>}
      {state==='error' && <><path d="M12 12v4"/><path d="M12 19h.01"/></>}
      {state==='paused' && <path d="M10 12v7m4-7v7" />}
      {state==='offline' && <path d="m3 3 18 18" />}
      {state==='unconfigured' && <><path d="M12 12v6m-3-3h6"/></>}
    </svg>
  </Button>
}
