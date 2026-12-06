export type TaskPriority = 0 | 1 | 2 | 3
export type TaskStatus = 'todo' | 'completed' | 'abandoned'
export type RecurrenceUnit = 'day' | 'week' | 'month' | 'year'
export type RecurrenceEnd = { type: 'date'; date: string } | { type: 'count'; count: number }
export type RecurrenceRule = { unit: RecurrenceUnit; interval: number; weekdays?: number[]; end?: RecurrenceEnd }
export type PostponeEvent = { from: string; to: string; at: string }
export type Attachment = { id: string; type: 'image' | 'audio'; filename: string; mimeType: string; size: number; storageKey: string; createdAt: string; duration?: number }
export type FocusContext = { kind: 'task'; taskId: string } | { kind: 'note'; noteId: string } | { kind: 'habit'; habitId: string }
export type FocusSession = { id:string; tagIds:string[]; mode:'stopwatch'|'countdown'; plannedSeconds?:number; startedAt:string; endedAt?:string; durationSeconds?:number; createdAt:string; updatedAt:string; trashedAt?:string; trashedByTaskId?:string; trashedByNoteId?:string; trashedByHabitId?:string; context?: FocusContext }
export type RecurrenceException = { deleted?: boolean; trashedAt?: string; status?: TaskStatus; completedAt?: string; title?: string; date?: string; endDate?: string; priority?: TaskPriority; allDay?: boolean; time?: string; deadline?: string; notes?: string; tagIds?: string[]; postponeHistory?: PostponeEvent[]; attachments?: Attachment[]; updatedAt: string }

export type CalendarDay = {
  date: Date
  inCurrentMonth: boolean
}

export type AttachmentLinkTombstones = Record<string, string>

export type Task = {
  id: string
  title: string
  date: string | null
  endDate?: string
  priority: TaskPriority
  status: TaskStatus
  allDay: boolean
  time?: string
  deadline?: string
  notes?: string
  createdAt: string
  updatedAt: string
  completedAt?: string
  originalDate?: string
  postponeHistory?: PostponeEvent[]
  attachments?: Attachment[]
  attachmentLinkTombstones?: AttachmentLinkTombstones
  tagIds?: string[]
  recurrence?: RecurrenceRule
  recurrenceExceptions?: Record<string, RecurrenceException>
  seriesId?: string
  occurrenceDate?: string
  trashedAt?: string
  trashFuture?: { from: string; trashedAt: string }
}

export type MoodLevel = 1 | 2 | 3 | 4 | 5
export type JournalImpact = -2 | -1 | 0 | 1 | 2
export type EmotionGroup = 'negative' | 'neutral' | 'positive'
export type EmotionOption = { id: string; name: string; group: EmotionGroup; order: number; builtin?: boolean; archived?: boolean; updatedAt: string; deletedAt?: string }

export type DailyMood = {
  date: string
  level: MoodLevel
  updatedAt: string
}

export type EnergyLevel = 1 | 2 | 3 | 4 | 5
export type DailyEnergy = {
  date: string
  level: EnergyLevel
  updatedAt: string
}
export type EnvironmentOption = {
  id: string
  name: string
  emoji?: string
  order: number
  builtin?: boolean
  archived?: boolean
  updatedAt: string
  deletedAt?: string
}
export type DailyEnvironment = {
  date: string
  weatherOptionId?: string
  thermalOptionId?: string
  locationCity?: string
  locationCountry?: string
  updatedAt: string
}
export type MenstrualDayLog = {
  date: string
  notes?: string
}
export type MenstrualPeriod = {
  id: string
  startDate: string
  endDate?: string
  dayLogs: MenstrualDayLog[]
  createdAt: string
  updatedAt: string
}


export type Notebook = { id:string; name:string; order:number; system?:boolean; createdAt:string; updatedAt:string; deletedAt?:string }
export type Note = {
  id:string; notebookId:string; title:string; content:string; active:boolean; activeOrder?:number; archived?:boolean; archivedAt?:string;
  tagIds?:string[]; attachments?:Attachment[]; attachmentLinkTombstones?:AttachmentLinkTombstones;
  createdAt:string; updatedAt:string; trashedAt?:string
}

export type JournalMessage = {
  id: string
  content: string
  createdAt: string
}

export type JournalEntry = {
  id: string
  date: string
  time?: string // legacy v2.2 and earlier; retained only for backward-compatible reads
  title: string
  content: string
  impact: JournalImpact
  emotionIds?: string[]
  messages?: JournalMessage[]
  createdAt: string
  updatedAt: string
  tagIds?: string[]
  attachments?: Attachment[]
  attachmentLinkTombstones?: AttachmentLinkTombstones
  trashedAt?: string
}

export type AnniversaryType = 'birthday' | 'anniversary' | 'important' | 'other'
export type AnniversaryCalendar = 'solar' | 'lunar'
export type Anniversary = {
  id: string
  title: string
  type: AnniversaryType
  calendar: AnniversaryCalendar
  year?: number
  month: number
  day: number
  isLeapMonth?: boolean
  repeatYearly: boolean
  notes?: string
  createdAt: string
  updatedAt: string
  trashedAt?: string
}
export type AnniversaryDraft = {
  title: string
  type: AnniversaryType
  calendar: AnniversaryCalendar
  year: string
  month: number
  day: number
  isLeapMonth: boolean
  repeatYearly: boolean
  notes: string
}

export type TagScope = 'task' | 'focus' | 'journal' | 'note' | 'habit' | 'both'
export type Tag = { id: string; name: string; color: string; scope: TagScope; sortOrder?: number; archived?: boolean; archivedAt?: string; system?: boolean; systemKind?: 'default' | 'import-source'; sourceKey?: string; updatedAt: string }

export type JournalDraft = {
  date: string
  title: string
  content: string
  impact: JournalImpact
  emotionIds: string[]
  tagIds: string[]
  attachments: Attachment[]
}

export type TaskDraft = {
  title: string
  date: string
  endDate: string
  priority: TaskPriority
  allDay: boolean
  time: string
  deadline: string
  notes: string
  tagIds: string[]
  attachments: Attachment[]
  repeatPreset: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'
  repeatInterval: number
  repeatUnit: RecurrenceUnit
  repeatWeekdays: number[]
  repeatEndMode: 'never' | 'date' | 'count'
  repeatEndDate: string
  repeatEndCount: number
}



export type EncouragementMessage = {
  id: string
  text: string
  updatedAt: string
  deletedAt?: string
}

export type EncouragementStyle = 'dark' | 'light' | 'random'

export type SyncedUserSettings = {
  daySectionOrder?: import('./domain/layoutPreferences').DaySectionKey[]
  settingsGroupOrder?: import('./domain/layoutPreferences').SettingsGroupKey[]
  modulePriority?: import('./domain/modulePriority').ModuleKey[]
  defaultMobileNavigation?: import('./features/navigation/navigationConfig').MobileNavConfig
  id: 'settings'
  updatedAt: string
  greeting: string
  weekStart: 'monday' | 'sunday'
  dateFormat: 'dmy' | 'mdy'
  defaultPriority: TaskPriority
  showEndedTasks: boolean
  showAllRecurringTasks: boolean
  excludeDefaultFocusStats: boolean
  wordCloudIgnored: string[]
  wordCloudIgnoredAddedAt?: Record<string, string>
  wordCloudIgnoredRemovedAt?: Record<string, string>
  encouragementMessages?: EncouragementMessage[]
  encouragementStyle?: EncouragementStyle
  maxFocusHours?: number
  habitDayStart?: string
  keepScreenAwakeDuringFocus?: boolean
  weatherOptions?: EnvironmentOption[]
  thermalOptions?: EnvironmentOption[]
  emotionOptions?: EmotionOption[]
  randomPoolGroups?: RandomPoolGroup[]
  randomPoolItems?: RandomPoolItem[]
  mixedPoolItemIds?: string[]
}

export type BackupPreview = {
  file: File
  manifest: any
  tasks: Task[]
  journals: JournalEntry[]
  notes: Note[]
  notebooks: Notebook[]
  moods: DailyMood[]
  energies: DailyEnergy[]
  environments: DailyEnvironment[]
  periods: MenstrualPeriod[]
  tags: Tag[]
  anniversaries: Anniversary[]
  focusSessions: FocusSession[]
  habits: import('./features/habits/habitDomain').Habit[]
  habitCheckIns: import('./features/habits/habitDomain').HabitCheckIn[]
  settings: {
    greeting?: string
    weekStart?: 'monday' | 'sunday'
    dateFormat?: 'dmy' | 'mdy'
    defaultPriority?: TaskPriority
    showEndedTasks?: boolean
    showAllRecurringTasks?: boolean
    excludeDefaultFocusStats?: boolean
    wordCloudIgnored?: string[]
    encouragementMessages?: EncouragementMessage[]
    encouragementStyle?: EncouragementStyle
    maxFocusHours?: number
  habitDayStart?: string
  keepScreenAwakeDuringFocus?: boolean
    weatherOptions?: EnvironmentOption[]
    thermalOptions?: EnvironmentOption[]
    emotionOptions?: EmotionOption[]
    randomPoolGroups?: RandomPoolGroup[]
    randomPoolItems?: RandomPoolItem[]
  mixedPoolItemIds?: string[]
    daySectionOrder?: import('./domain/layoutPreferences').DaySectionKey[]
  settingsGroupOrder?: import('./domain/layoutPreferences').SettingsGroupKey[]
  modulePriority?: import('./domain/modulePriority').ModuleKey[]
  defaultMobileNavigation?: import('./features/navigation/navigationConfig').MobileNavConfig
  }
  attachments: {
    storageKey: string
    path: string
    filename: string
    mimeType: string
    size: number
    type: 'image' | 'audio'
    duration?: number
    createdAt: string
    bytes: Uint8Array
  }[]
}

export type RandomPoolGroup = { id:string; name:string; createdAt:string; updatedAt:string }
export type RandomPoolItem = { id:string; groupId:string; name:string; amount?:number; unit?:string; weight:number; enabled:boolean; createdAt:string; updatedAt:string }
