import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeNotes, notesInNotebook, activeNotes, reorderActiveNotes, setNoteState, trashNote, restoreNote } from '../../src/domain/notes.ts'
const old = { id:'old', notebookId:'book', title:'legacy', content:'text', tagIds:['tag'], attachments:[{id:'img',storageKey:'key'}], active:false, createdAt:'01', updatedAt:'01' }
const active = {...old,id:'active',active:true,activeOrder:1}
const archive = setNoteState(old,'archived',[old,active],'02')

test('legacy normal, active, and archived transitions preserve note data and advance clocks',()=>{
  assert.ok(!normalizeNotes([old],new Set(['book']))[0].archived)
  const moved=setNoteState(active,'archived',[active],'03')
  assert.deepEqual(moved,{...active,active:false,activeOrder:undefined,archived:true,archivedAt:'03',updatedAt:'03'})
  const normal=setNoteState(moved,'normal',[moved],'04')
  assert.deepEqual([normal.active,normal.archived,normal.updatedAt],[false,false,'04'])
  const activated=setNoteState(archive,'active',[archive,active],'05')
  assert.deepEqual([activated.active,activated.archived,activated.archivedAt,activated.activeOrder,activated.updatedAt],[true,false,undefined,2,'05'])
  assert.equal(normalizeNotes([{...archive,active:true}],new Set(['book']))[0].active,false)
})

test('editing, notebook partition, manual order, search and trash retain archive semantics',()=>{
  const edited={...archive,id:'edited',content:'find this',updatedAt:'99'}
  const rows=[old,active,edited,{...archive,id:'earlier'},{...archive,id:'other',notebookId:'other'},{...active,id:'first',activeOrder:0}]
  assert.deepEqual(notesInNotebook(rows,'book').map(n=>n.id),['first','active','old','edited','earlier'])
  assert.deepEqual(activeNotes(reorderActiveNotes(rows,['active','first'],'06')).map(n=>n.id),['active','first'])
  const trashed=trashNote(edited,'07')
  assert.deepEqual(notesInNotebook([trashed],'book'),[])
  assert.deepEqual(restoreNote(trashed,'08'),{...edited,trashedAt:undefined,updatedAt:'08'})
})
