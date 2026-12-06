import { expect, test } from '@playwright/test'
import { safetyHarness, databaseCall } from '../helpers/safetyHarness'
import { makeZip, readZingZip, parseBackupEntries } from '../../src/domain/backup'

const note = {id:'n', notebookId:'notebook:default',title:'归档样例',content:'内容',active:true,activeOrder:0,createdAt:'2026-01-01T00:00:00.000Z',updatedAt:'2026-01-01T00:00:00.000Z'}

test('archive section, focus guard, editor, persistence and mobile hit area',async({page})=>{
  await safetyHarness(page)
  await databaseCall(page,`await db.saveNotes([${JSON.stringify({...note,tagIds:["topic"]})}]);await db.saveTags([{id:"topic",name:"专题",scope:"note",color:"#123456"}])`)
  await page.setViewportSize({width:320,height:760})
  await page.goto('/')
  const openNotes=()=>page.locator('.bottom-nav').getByRole('button',{name:'笔记',exact:true}).click()
  await openNotes()
  const card=page.locator('[data-note-id="n"]')
  const handle=card.locator('.note-drag-handle')
  await expect(handle).toBeVisible()
  await page.locator('.notes-tag-filter button').filter({hasText:'专题'}).click()
  await expect(card).toHaveAttribute('draggable','false')
  await expect(handle).toHaveCount(0)
  await page.locator('.notes-tag-filter button').filter({hasText:'全部'}).click()
  await page.getByRole('button',{name:'笔记本',exact:true}).click()
  await page.locator('.notebook-row button').filter({hasText:'默认'}).click()
  await expect(card).toHaveAttribute('draggable','false')
  await expect(handle).toHaveCount(0)
  await page.getByRole('button',{name:/返回已激活笔记/}).click()
  await expect(card).toHaveAttribute('draggable','true')
  await card.click()
  await page.getByRole('button',{name:/开始笔记专注/}).click()
  // The picker is the ordinary entry point for note focus.
  await page.getByRole('dialog',{name:'选择笔记专注标签'}).locator('.focus-tag-select-list button').first().click()
  await page.getByRole('button',{name:'归档',exact:true}).click()
  await expect(page.getByRole('status').filter({hasText:'请先结束笔记专注'})).toBeVisible()
  await page.getByRole('button',{name:/结束专注/}).click()
  const archive=page.getByRole('button',{name:'归档',exact:true})
  const actions=page.locator('.note-editor-topbar .note-editor-actions')
  await expect(actions.getByRole('button',{name:'归档',exact:true})).toBeVisible()
  await expect(page.locator('.note-media-toggle-row .note-archive-action')).toHaveCount(0)
  const actionLabels=await actions.getByRole('button').allTextContents()
  expect(actionLabels.map(label=>label.trim())).toEqual(['● 已激活','归档','删除','完成'])
  for(const button of await actions.getByRole('button').all()) {
    const bounds=await button.boundingBox()
    expect(bounds).not.toBeNull()
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(320)
  }
  const box=await archive.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual(320)
  await archive.click()
  await page.getByLabel('笔记标题').fill('编辑后的归档')
  await page.getByRole('button',{name:'完成',exact:true}).click()
  await page.getByRole('button',{name:/返回已激活笔记/}).click()
  await expect(card).toHaveCount(0)
  await expect(page.getByRole('button',{name:/已归档（/})).toHaveCount(0)
  const openBook=async()=>{
    await page.getByRole('button',{name:'笔记本',exact:true}).click()
    await page.locator('.notebook-row button').filter({hasText:'默认'}).click()
  }
  await openBook()
  const section=page.getByRole('button',{name:/已归档（1）/})
  await expect(section).toHaveAttribute('aria-expanded','false')
  await expect(section.locator('.note-archive-icon')).toBeVisible()
  await expect(section.locator('.note-archive-count')).toHaveText('1')
  await expect(section.locator('.note-archive-chevron')).toBeVisible()
  await expect(section).toHaveCSS('border-top-width','0px')
  const headerBounds=await section.boundingBox()
  const parentBounds=await page.locator('.note-archive-section').boundingBox()
  expect(headerBounds).not.toBeNull();expect(parentBounds).not.toBeNull()
  expect(Math.abs(headerBounds!.width-parentBounds!.width)).toBeLessThanOrEqual(1)
  await section.focus()
  await section.press('Enter')
  await expect(section).toHaveAttribute('aria-expanded','true')
  await expect(card).toContainText('编辑后的归档')
  await expect(card.locator('.note-drag-handle')).toHaveCount(0)
  await page.reload();await openNotes();await openBook()
  await expect(section).toHaveAttribute('aria-expanded','true')
  await card.click()
  await page.getByRole('button',{name:'取消归档',exact:true}).click()
  await page.getByRole('button',{name:'完成',exact:true}).click()
  await expect(section).toHaveCount(0)
  await expect(card).toBeVisible()
  expect(await databaseCall(page,'return (await db.loadFocusSessions()).some(s=>s.context?.noteId==="n")')).toBe(true)
})

test('archived note upsert crosses isolated devices through mock GitHub with no deletion tombstone',async({browser})=>{
  const a=await browser.newContext(), b=await browser.newContext()
  let content:string|undefined
  try {
    for(const [index,ctx] of [a,b].entries()){
      const page=await ctx.newPage()
      await safetyHarness(page)
      await page.route('**/api/github-sync',route=>{
        const envelope=route.request().postDataJSON()
        if(envelope.method==='GET') return content?route.fulfill({json:{type:'file',sha:'fixture',encoding:'base64',content}}):route.fulfill({status:404})
        content=JSON.parse(envelope.body).content
        return route.fulfill({status:201,json:{}})
      })
      if(!index) await databaseCall(page,`const before=${JSON.stringify(note)};await db.saveNotes([before]);await db.saveEntityWithSync('note',[{...before,archived:true,active:false,activeOrder:undefined,archivedAt:'2026-02-01',updatedAt:'2026-02-01'}],[before])`)
      await databaseCall(page,"await db.syncWithGitHub({owner:'fixture',repo:'archive-test',token:'mock'})")
      expect(await databaseCall(page,'return (await db.loadNotes())[0]')).toMatchObject({id:'n',archived:true,active:false,content:'内容'})
      expect(await databaseCall(page,'return db.loadSyncTombstones()')).toEqual([])
    }
  } finally {await a.close();await b.close()}
})

test('backup ZIP preserves archived and legacy rows and note focus history',async()=>{
  const notes=[{...note,active:false,archived:true,archivedAt:note.updatedAt},{...note,id:'legacy'}]
  const focus=[{id:'f',context:{kind:'note',noteId:'n'},durationSeconds:90}]
  const data:Record<string,unknown>={'manifest.json':{format:'zing-calendar-backup',schemaVersion:1,counts:{notes:2,focusSessions:1},attachments:[]},'data/settings.json':{},'data/notes.json':notes,'data/focus.json':focus}
  for(const name of ['tasks','journals','moods','tags','anniversaries']) data[`data/${name}.json`]=[]
  const zip=makeZip(Object.entries(data).map(([path,rows])=>({path,bytes:new TextEncoder().encode(JSON.stringify(rows))})))
  const restored=parseBackupEntries(await readZingZip(new File([zip],'archive.zip')))
  expect(restored.notes).toEqual(notes)
  expect(restored.focusSessions).toEqual(focus)
})

test('global text and tag search both retain archived note identity',async()=>{
  const {buildSearchResults}=await import('../../src/domain/search')
  const archived={...note,active:false,archived:true,tagIds:['topic']}
  const input={searchFilter:'note' as const,activeNotes:[archived],activeTasks:[],activeJournalEntries:[],activeAnniversaries:[],managedTags:[{id:'topic',name:'专题',color:'#000000',scope:'note' as const}],tagUsage:new Map(),today:new Date()}
  for(const normalizedSearch of ['内容','#专题 内容']) {
    const results=buildSearchResults({...input,normalizedSearch})
    expect(results.map(row=>row.id)).toEqual(['n'])
    expect(results[0].item).toMatchObject({archived:true,active:false})
  }
})

test('global search opens the archived editor and notebook tag filtering respects its section',async({page})=>{
  await safetyHarness(page)
  const archived={...note,active:false,archived:true,tagIds:['topic']}
  await databaseCall(page,`await db.saveNotes([${JSON.stringify(archived)}]);await db.saveTags([{id:'topic',name:'专题',scope:'note',color:'#123456'}])`)
  await page.setViewportSize({width:1280,height:860})
  await page.goto('/')
  await page.getByLabel('全局搜索',{exact:true}).fill('归档样例')
  await page.locator('.search-result').filter({hasText:'归档样例'}).click()
  await expect(page.getByRole('button',{name:'取消归档',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'完成',exact:true}).click()
  await page.locator('.notes-tag-filter button').filter({hasText:'专题'}).click()
  await page.getByRole('button',{name:/已归档（1）/}).click()
  await expect(page.locator('.note-archive-section [data-note-id="n"]')).toBeVisible()
})
