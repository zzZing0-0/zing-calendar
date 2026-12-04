import { expect, test, type Page } from '@playwright/test'
import { databaseCall, safetyHarness, seedTask } from '../helpers/safetyHarness'

const stamp='2026-10-18T10:00:00.000Z'
const config="{owner:'isolated',repo:'mock-ledger',branch:'main',token:'mock-token'}"
const taskRecord=()=>({entityType:'task',entityId:'original',updatedAt:stamp,payload:{id:'original',title:'远程修改',date:'2026-10-18',updatedAt:stamp}})
const bundle=(records:any[]=[taskRecord()])=>({protocolVersion:1,exportedAt:stamp,deviceId:'mock',records,tombstones:[]})

async function mockGitHub(page:Page, remote:any, onPut?:(request:any)=>Promise<{status:number;body?:string}>) {
  let writes=0
  await page.route('**/api/github-sync',async route=>{
    const envelope=route.request().postDataJSON()
    if(envelope.method==='GET') return route.fulfill({json:{type:'file',sha:'a'.repeat(40),encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')}})
    writes++
    const result=onPut?await onPut(JSON.parse(envelope.body)): {status:201,body:'{}'}
    return route.fulfill({status:result.status,body:result.body??'failed'})
  })
  return ()=>writes
}

test.beforeEach(async({page})=>{await safetyHarness(page);await seedTask(page)})

for(const status of [401,429,500]) {
  test(`GitHub upload HTTP ${status} preserves local records and the last successful checkpoint`,async({page})=>{
    await mockGitHub(page,bundle(),async()=>({status}))
    const result=await databaseCall<any>(page,`const before=await db.loadTasks();const state=await db.loadSyncState();let failed=false;try{await db.syncWithGitHub(${config})}catch{failed=true}return {failed,before,after:await db.loadTasks(),state,afterState:await db.loadSyncState(),recovery:await db.loadSyncRecoveryBundle()}`)
    expect(result.failed).toBe(true)
    expect(result.after).toEqual(result.before)
    expect(result.afterState).toEqual(result.state)
    expect(result.recovery).toBeUndefined()
  })
}

test('a lost network response leaves local records intact and the next explicit retry converges',async({page})=>{
  await page.route('**/api/github-sync', route=>route.abort('connectionreset'))
  const failed=await databaseCall<any>(page,`let failed=false;try{await db.syncWithGitHub(${config})}catch{failed=true}return {failed,rows:await db.loadTasks()}`)
  expect(failed.failed).toBe(true);expect(failed.rows[0].title).toBe('原始数据')
  await page.unroute('**/api/github-sync')
  await mockGitHub(page,bundle())
  await databaseCall(page,`await db.syncWithGitHub(${config});`)
  expect((await databaseCall<any[]>(page,'return db.loadTasks()'))[0].title).toBe('远程修改')
})

test('repeated SHA conflicts never apply an unacknowledged remote merge locally',async({page})=>{
  const writes=await mockGitHub(page,bundle(),async()=>({status:409}))
  const result=await databaseCall<any>(page,`let error='';try{await db.syncWithGitHub(${config})}catch(e){error=e.message}return {error,rows:await db.loadTasks()}`)
  expect(writes()).toBe(3)
  expect(result.error).toContain('冲突')
  expect(result.rows[0].title).toBe('原始数据')
})

for(const invalid of ['unknown-type','mismatched-id','duplicate','invalid-time']) {
  test(`malformed remote ${invalid} is rejected without a local write or cloud PUT`,async({page})=>{
    const remote=bundle()
    if(invalid==='unknown-type') remote.records[0].entityType='untrusted-store'
    if(invalid==='mismatched-id') remote.records[0].payload.id='other'
    if(invalid==='duplicate') remote.records.push({...remote.records[0]})
    if(invalid==='invalid-time') remote.records[0].updatedAt='not-a-date'
    const writes=await mockGitHub(page,remote)
    const result=await databaseCall<any>(page,`let failed=false;try{await db.syncWithGitHub(${config})}catch{failed=true}return {failed,rows:await db.loadTasks()}`)
    expect(result.failed).toBe(true);expect(writes()).toBe(0);expect(result.rows[0].title).toBe('原始数据')
  })
}

test('edits committed while upload is in flight survive the acknowledged merge',async({page})=>{
  await mockGitHub(page,bundle(),async()=>{
    await databaseCall(page,`await db.saveTasks([{id:'original',title:'上传期间编辑',date:'2026-10-18',updatedAt:'2026-10-18T11:00:00.000Z'}]);`)
    return {status:201}
  })
  await databaseCall(page,`await db.syncWithGitHub(${config});`)
  expect((await databaseCall<any[]>(page,'return db.loadTasks()'))[0].title).toBe('上传期间编辑')
})

test('successful replacement preserves a credential-free local pre-merge recovery bundle',async({page})=>{
  await mockGitHub(page,bundle())
  const result=await databaseCall<any>(page,`await db.saveGitHubDeviceCredential('isolated-secret');await db.syncWithGitHub(${config});return {recovery:await db.loadSyncRecoveryBundle(),rows:await db.loadTasks(),state:await db.loadSyncState()}`)
  expect(result.rows[0].title).toBe('远程修改')
  expect(result.recovery.records.find((r:any)=>r.entityId==='original').payload.title).toBe('原始数据')
  expect(JSON.stringify(result.recovery)).not.toContain('isolated-secret')
  expect(result.state.lastSuccessfulSyncAt).toBeTruthy()
})

test('attachment upload failure retains local bytes and references and reports a warning',async({page})=>{
  const key='attachment:12345678-1234-1234-1234-123456789abc'
  const remote=bundle();remote.records[0].payload.attachments=[{id:'a',storageKey:key,type:'image',filename:'test.webp',mimeType:'image/webp',size:4,createdAt:stamp}]
  await mockGitHub(page,remote)
  await page.route('**/api/b2-sign?**',route=>route.fulfill({json:{url:'https://b2.mock.invalid/only-test'}}))
  await page.route('https://b2.mock.invalid/**',route=>route.fulfill({status:route.request().method()==='GET'?404:503,body:'mock failure'}))
  const result=await databaseCall<any>(page,`await db.putAttachmentBlob('${key}',new Blob(['keep'],{type:'image/webp'}));const result=await db.syncWithGitHub(${config});return {result,bytes:await (await db.getAttachmentBlob('${key}')).text(),rows:await db.loadTasks()}`)
  expect(result.result.attachmentWarning).toContain('503')
  expect(result.bytes).toBe('keep')
  expect(result.rows[0].attachments[0].storageKey).toBe(key)
})

test('an unchanged ledger skips PUT across export dates and devices', async ({page}) => {
  const remote = await databaseCall<any>(page, 'return db.createSyncBundle()')
  for (const row of remote.records) row.payload = Object.fromEntries(Object.entries(row.payload).reverse())
  const writes = await mockGitHub(page, {...remote, exportedAt:stamp, deviceId:'other-device'})
  const result = await databaseCall<any>(page, `return await db.syncWithGitHub(${config})`)
  expect(writes()).toBe(0)
  expect(result.wroteRemote).toBe(false)
})

test('local CRUD during PUT and a subsequent stale UI snapshot preserve remote-only rows', async ({page}) => {
  const original = (await databaseCall<any[]>(page,'return db.loadTasks()'))[0]
  const edited = {...original, id:'edit', title:'before'}
  const added = {...original, id:'add'}
  const baseline = [original, edited]
  const next = [{...edited,title:'after'}, added]
  await databaseCall(page,`await db.saveTasks(${JSON.stringify(baseline)})`)
  const remote = bundle([taskRecord(), {...taskRecord(),entityId:'remote',payload:{...taskRecord().payload,id:'remote'}}])
  const writes = await mockGitHub(page,remote,async () => {
    await databaseCall(page,`await db.saveEntityWithSync('task',${JSON.stringify(next)},${JSON.stringify(baseline)})`)
    return {status:201}
  })
  await databaseCall(page,`await db.syncWithGitHub(${config})`)
  expect(writes()).toBe(1)
  const latest = [...next, {...original,id:'later'}]
  await databaseCall(page,`await db.saveEntityWithSync('task',${JSON.stringify(latest)},${JSON.stringify(next)})`)
  const rows = await databaseCall<any[]>(page,'return db.loadTasks()')
  expect(rows.map(row=>row.id).sort()).toEqual(['add','edit','later','remote'])
  expect(rows.find(row=>row.id==='edit').title).toBe('after')
  expect(await databaseCall(page,'return (await db.loadSyncTombstones()).map(row=>row.key)')).toEqual(['task:original'])
})

test('automatic attachment failure is visible in the header without a full success timestamp', async ({page}) => {
  const remote = bundle()
  remote.records[0].payload.attachments = [{id:'a', storageKey:'attachment:12345678-1234-1234-1234-123456789abc', type:'image', filename:'fixture.webp', mimeType:'image/webp',size:4,createdAt:stamp}]
  await mockGitHub(page,remote)
  await page.route('**/api/b2-sign?**',route=>route.fulfill({status:503,body:'fixture offline'}))
  await databaseCall(page,"await db.saveGitHubDeviceCredential('fixture-token')")
  await page.goto('/')
  await expect(page.getByRole('button',{name:/同步状态：结构数据已同步 · 附件同步失败/})).toBeVisible()
  expect(await page.evaluate(()=>localStorage.getItem('zing:lastGithubSyncAt'))).toBeNull()
  const feedback = page.locator('.sync-feedback')
  await expect(feedback).toContainText('附件同步未完成')
  await feedback.getByRole('button',{name:'关闭同步提示'}).click()
  await expect(feedback).toHaveCount(0)
})

test('manual preview excludes automatic requests until cancelled or confirmed', async ({page}) => {
  let gets = 0, puts = 0
  await databaseCall(page, "await db.saveGitHubDeviceCredential('preview-fixture')")
  await page.route('**/api/github-sync',route => {
    if (route.request().postDataJSON().method === 'GET') gets++
    else puts++
    return route.fulfill({status:gets === 1 ? 503 : 404,body:'fixture'})
  })
  await page.goto('/')
  await expect(page.getByRole('button',{name:/同步状态：同步失败/})).toBeVisible()
  await page.clock.install()
  const sync = page.getByRole('button',{name:/同步状态/})
  await sync.evaluate(button => { (button as HTMLButtonElement).click(); (button as HTMLButtonElement).click() })
  await expect(page.getByRole('dialog',{name:'确认同步'})).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await page.clock.fastForward(300_000)
  expect(gets).toBe(2)
  expect(puts).toBe(0)
  await page.getByRole('button',{name:'取消',exact:true}).click()
  expect(puts).toBe(0)
})

for (const width of [320,390,430,700,900,1440]) {
  test(`calendar-only sync action stays clear of page controls at ${width}px`,async({page})=>{
    await page.setViewportSize({width,height:780})
    await databaseCall(page,`await db.saveTasks([
      {id:'inbox',title:'隔离收集箱',date:null,status:'todo',priority:1,allDay:true,updatedAt:'2020-01-01T00:00:00Z'},
      {id:'overdue',title:'隔离逾期',date:'2020-01-01',status:'todo',priority:1,allDay:true,updatedAt:'2020-01-01T00:00:00Z'}
    ])`)
    await page.evaluate(()=>localStorage.setItem('zing:mobileNavigation',JSON.stringify({itemCount:5,middleItems:['notes','habits','anniversaries']})))
    await page.goto('/')
    const toolbar=page.locator('.calendar-status-controls')
    const icon=toolbar.locator('.header-sync-status')
    const refresh=toolbar.getByRole('button',{name:'检查并刷新程序'})
    const inbox=toolbar.getByRole('button',{name:/打开收集箱，共 1 条/})
    const overdue=toolbar.getByRole('button',{name:/打开已逾期任务，共 1 条/})
    await expect(icon).toBeVisible()
    await expect(inbox).toBeVisible()
    await expect(overdue).toBeVisible()
    await expect(icon.locator('svg')).toBeVisible()
    await expect(refresh).toHaveText('↻')
    await expect(inbox).toContainText('1')
    await expect(overdue).toContainText('1')
    if(width<=700) {
      await expect(inbox.locator('.calendar-action-label')).toBeHidden()
      await expect(overdue.locator('.calendar-action-label')).toBeHidden()
    } else {
      await expect(inbox.locator('.calendar-action-label')).toBeVisible()
      await expect(overdue.locator('.calendar-action-label')).toBeVisible()
    }
    for (const offset of [0,360]) {
      await page.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),offset)
      await icon.scrollIntoViewIfNeeded()
      const geometry=await icon.evaluate(el=>{
        const r=el.getBoundingClientRect()
        const toolbar=el.closest('.calendar-status-controls')!
        const refresh=toolbar.querySelector('.program-refresh-button')!.getBoundingClientRect()
        const overlap=[...toolbar.querySelectorAll('button,label')].filter(other=>{
          if(other===el || !other.checkVisibility()) return false
          const b=other.getBoundingClientRect()
          return b.width>0 && b.height>0 && r.left<b.right && b.left<r.right && r.top<b.bottom && b.top<r.bottom
        }).map(other=>other.outerHTML.slice(0,100))
        return {overlap,inside:r.left>=0 && r.right<=innerWidth,adjacent:el.previousElementSibling?.classList.contains('program-refresh-button')===true,rightOfRefresh:r.left>=refresh.right && Math.abs(r.top-refresh.top)<10}
      })
      expect(geometry.overlap).toEqual([])
      expect(geometry.inside).toBe(true)
      expect(geometry.adjacent).toBe(true)
      expect(geometry.rightOfRefresh).toBe(true)
    }
    const nav=page.locator(width<=700?'.bottom-nav':'.desktop-navigation-sidebar')
    for(const destination of ['笔记','习惯','纪念日',...(width>700?['统计']:[]),'设置']) {
      await nav.getByRole('button',{name:destination,exact:true}).click()
      await expect(page.locator('.header-sync-status')).toHaveCount(0)
    }
    await nav.getByRole('button',{name:'日历',exact:true}).click()
    await expect(icon).toBeVisible()
  })
}

test('header reflects connectivity immediately and opens setup without issuing a request',async({page,context})=>{
  let requests = 0
  await page.route('**/api/github-sync',route=>{requests++;return route.fulfill({status:503})})
  await page.goto('/')
  const icon=page.locator('.header-sync-status')
  await expect(icon).toHaveAttribute('title','未配置同步')
  await context.setOffline(true)
  await expect(icon).toHaveAttribute('title',/离线/)
  await context.setOffline(false)
  await expect(icon).toHaveAttribute('title','未配置同步')
  await icon.click()
  await expect(page.getByRole('dialog',{name:'GitHub Sync'})).toBeVisible()
  expect(requests).toBe(0)
})

test('a confirmed header sync becomes pending again after a durable task edit', async ({page}) => {
  let remote = bundle()
  let putCount = 0
  const writes = () => putCount
  await page.route('**/api/github-sync',async route=>{
    const envelope=route.request().postDataJSON()
    if(envelope.method==='GET') return route.fulfill({json:{type:'file',sha:'a'.repeat(40),encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')}})
    putCount++
    remote=JSON.parse(Buffer.from(JSON.parse(envelope.body).content,'base64').toString('utf8'))
    return route.fulfill({status:201,body:'{}'})
  })
  await databaseCall(page,"await db.saveGitHubDeviceCredential('header-fixture')")
  await page.evaluate(()=>localStorage.setItem('zing:localRestore','1'))
  await page.goto('/')
  const icon = page.locator('.header-sync-status')
  await expect(icon).toHaveAttribute('title',/备份已恢复/)
  await expect.poll(()=>databaseCall(page,'return (await db.loadNotebooks()).length')).toBeGreaterThan(0)
  await icon.click()
  const preview = page.getByRole('dialog',{name:'确认同步'})
  await expect(preview).toBeVisible()
  expect(writes()).toBe(0)
  await preview.getByRole('button',{name:'确认同步',exact:true}).click()
  await expect(icon).toHaveAttribute('title',/^已同步/)
  expect(writes()).toBeGreaterThan(0)
  const feedback=page.locator('.sync-feedback')
  await expect(feedback).toContainText('手动同步')
  await expect(feedback).toContainText('同步成功')
  await expect(feedback).toHaveCount(0,{timeout:4500})
  await page.locator('.continuous-calendar .day-cell.today').first().click()
  await page.locator('.day-drawer').getByRole('button',{name:'＋ 添加任务',exact:true}).click()
  const editor = page.getByRole('dialog',{name:'添加任务'})
  await editor.getByPlaceholder('要做什么？').fill('isolated pending edit')
  await editor.getByRole('button',{name:'保存任务',exact:true}).click()
  await expect(icon).toHaveAttribute('title','本地修改等待同步')
})


test('automatic feedback works off-calendar, and a later identical ledger check stays silent', async ({page}) => {
  let remote: any = null
  let gets=0, writes=0
  let releaseFirst!: () => void
  const firstRead = new Promise<void>(resolve=>{releaseFirst=resolve})
  await databaseCall(page,"await db.saveGitHubDeviceCredential('auto-ui-fixture')")
  await page.route('**/api/github-sync',async route=>{
    const envelope=route.request().postDataJSON()
    if(envelope.method==='GET') {
      if(++gets===1) await firstRead
      if(!remote) return route.fulfill({status:404,body:'fixture missing'})
      return route.fulfill({json:{type:'file',sha:'a'.repeat(40),encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')}})
    }
    writes++
    remote=JSON.parse(Buffer.from(JSON.parse(envelope.body).content,'base64').toString('utf8'))
    return route.fulfill({status:201,body:'{}'})
  })
  try {
    await page.goto('/')
    await expect.poll(()=>gets).toBe(1)
    await page.locator('.bottom-nav').getByRole('button',{name:'习惯',exact:true}).click()
    await expect(page.locator('.header-sync-status')).toHaveCount(0)
  } finally { releaseFirst() }
  const feedback=page.locator('.sync-feedback')
  await expect(feedback).toContainText('自动同步')
  await expect(feedback).toContainText('同步成功')
  await feedback.getByRole('button',{name:'关闭同步提示'}).click()
  await expect(feedback).toHaveCount(0)
  await page.locator('.bottom-nav').getByRole('button',{name:'日历',exact:true}).click()
  const icon=page.locator('.header-sync-status')
  await expect(icon).toHaveAttribute('title',/^已同步/)
  // Use the exact committed local ledger in the fake cloud; nothing in this test
  // accesses an actual GitHub repository or a personal browser profile.
  remote=await databaseCall(page,'return db.createSyncBundle()')
  const initialGets=gets, initialWrites=writes
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await expect.poll(()=>gets).toBeGreaterThan(initialGets)
  await expect(icon).toHaveAttribute('title',/^已同步/)
  expect(writes).toBe(initialWrites)
  await expect(feedback).toHaveCount(0)
})
