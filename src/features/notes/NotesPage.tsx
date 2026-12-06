import { Archive, ChevronDown, ChevronRight } from 'lucide-react'
import { immutableAttachmentKey } from '../../domain/attachmentIntegrity'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MarkdownEditorAdapter } from '../../components/markdown/MarkdownEditorAdapter'
import { MarkdownRenderer } from '../../components/markdown/MarkdownRenderer'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field } from '../../components/ui/Field'
import { FocusCard } from '../../components/ui/FocusCard'
import { PageHeading } from '../../components/ui/PageHeading'
import { activeNotes, DEFAULT_NOTEBOOK_ID, nextActiveOrder, notesInNotebook, removeNotebook, setNoteState, reorderActiveNotes } from '../../domain/notes'
import { noteSelectableTags, toggleNoteTagIds } from '../../domain/tags'
import type { Attachment, Note, Notebook, Tag } from '../../types'
import { formatNoteTimestamp } from './noteTimestamp'

type Props={notify:(message:string)=>void;notes:Note[];notebooks:Notebook[];tags:Tag[];setNotes:React.Dispatch<React.SetStateAction<Note[]>>;setNotebooks:React.Dispatch<React.SetStateAction<Notebook[]>>;requestedNoteId?:string|null;onRequestedNoteHandled?:()=>void;onAddImages:(noteId:string,files:FileList|null)=>Promise<void>;onOpenImageLibrary:(noteId:string)=>void;putAttachmentBlob:(key:string,blob:Blob)=>Promise<void>;getAttachmentBlob:(key:string)=>Promise<Blob|undefined>;onPreviewImage:(attachment:Attachment)=>void;formatUiDate:(date:Date)=>string;focusSecondsByNoteId:Record<string,number>;activeFocusNoteId?:string|null;focusBusy:boolean;activeFocusElapsed:number;onStartNoteFocus:(note:Note)=>void;onStopNoteFocus:(note:Note)=>void;onOpenFocusHistory:(note:Note)=>void;onTrashNote:(note:Note)=>void}
export function NotesPage({notify,notes,notebooks,tags,setNotes,setNotebooks,requestedNoteId,onRequestedNoteHandled,onAddImages,onOpenImageLibrary,putAttachmentBlob,getAttachmentBlob,onPreviewImage,formatUiDate,focusSecondsByNoteId,activeFocusNoteId,focusBusy,activeFocusElapsed,onStartNoteFocus,onStopNoteFocus,onOpenFocusHistory,onTrashNote}:Props){
 const [notebookOpen,setNotebookOpen]=useState(false), [selectedNotebook,setSelectedNotebook]=useState<string|null>(null), [selectedTagId,setSelectedTagId]=useState<string|null>(null), [editingId,setEditingId]=useState<string|null>(null), [mobileMode,setMobileMode]=useState<'edit'|'preview'>('edit')
 const [newNoteId,setNewNoteId]=useState<string|null>(null)
 const [draggingNoteId,setDraggingNoteId]=useState<string|null>(null), [dragOverNoteId,setDragOverNoteId]=useState<string|null>(null)
 const touchDragIdRef=useRef<string|null>(null), touchDragTargetRef=useRef<string|null>(null)
 const [recording,setRecording]=useState(false), [recordingSeconds,setRecordingSeconds]=useState(0), [mediaRecorder,setMediaRecorder]=useState<MediaRecorder|null>(null), [mediaOpen,setMediaOpen]=useState(false)
 const active=useMemo(()=>activeNotes(notes),[notes])
 const noteTags=useMemo(()=>noteSelectableTags(tags),[tags])
 const baseShown=selectedNotebook?notesInNotebook(notes,selectedNotebook):active
 const shown=selectedTagId?baseShown.filter(note=>(note.tagIds??[]).includes(selectedTagId)):baseShown
 const archived = shown.filter(note => note.archived)
 const [expandedBooks, setExpandedBooks] = useState<string[]>(() => {
   try {
     const saved:unknown = JSON.parse(localStorage.getItem('zing:expandedNoteArchives') ?? '[]')
     return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []
   } catch { return [] }
 })
 const archiveOpen = !!selectedNotebook && expandedBooks.includes(selectedNotebook)
 const toggleArchiveSection = () => {
   if (!selectedNotebook) return
   const next = archiveOpen ? expandedBooks.filter(id => id !== selectedNotebook) : [...expandedBooks, selectedNotebook]
   setExpandedBooks(next)
   try { localStorage.setItem('zing:expandedNoteArchives', JSON.stringify(next)) } catch { /* Session preference still applies. */ }
 }
 const selectedNote=notes.find(n=>n.id===editingId&&!n.trashedAt)
 const editing=selectedNote?.archived && selectedNote.active ? {...selectedNote,active:false,activeOrder:undefined} : selectedNote
 useEffect(()=>{if(selectedTagId&&!noteTags.some(tag=>tag.id===selectedTagId))setSelectedTagId(null)},[selectedTagId,noteTags])
 useEffect(()=>{if(!requestedNoteId)return;const target=notes.find(n=>n.id===requestedNoteId&&!n.trashedAt);if(target){setNewNoteId(null);setEditingId(target.id);setSelectedNotebook(target.notebookId);setMediaOpen(false)}onRequestedNoteHandled?.()},[requestedNoteId,notes,onRequestedNoteHandled])
 const previewRef=useRef<HTMLDivElement>(null)
 const scrollTagFilter=useCallback((event:React.WheelEvent<HTMLDivElement>)=>{
  const row=event.currentTarget
  if(row.scrollWidth<=row.clientWidth)return
  const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY
  if(!delta)return
  const before=row.scrollLeft
  row.scrollLeft+=delta
  if(row.scrollLeft!==before)event.preventDefault()
 },[])
 const syncPreviewScroll=useCallback((ratio:number)=>{
  const preview=previewRef.current
  if(!preview)return
  const max=preview.scrollHeight-preview.clientHeight
  preview.scrollTop=max>0?ratio*max:0
 },[])
 const createNote=()=>{const now=new Date().toISOString(), id=crypto.randomUUID(); const notebookId=selectedNotebook??DEFAULT_NOTEBOOK_ID; setNotes(x=>[...x,{id,notebookId,title:'未命名笔记',content:'',active:!selectedNotebook,activeOrder:!selectedNotebook?nextActiveOrder(x):undefined,createdAt:now,updatedAt:now,tagIds:[],attachments:[]}]);setNewNoteId(id);setEditingId(id)}
 const cancelNewNote=()=>{if(!newNoteId)return;setNotes(rows=>rows.filter(note=>note.id!==newNoteId));setNewNoteId(null);setEditingId(null)}
 const closeEditing=()=>{if(newNoteId===editingId){cancelNewNote();return}setEditingId(null)}
 const finishEditing=()=>{setNewNoteId(null);setEditingId(null)}
 const patch=(patch:Partial<Note>)=>setNotes(x=>x.map(n=>n.id===editingId?{...n,...patch,updatedAt:new Date().toISOString()}:n))
 const toggleEditingTag=(tagId:string)=>{if(!editing)return;patch({tagIds:toggleNoteTagIds(editing.tagIds,tagId)})}
 const toggleActive=(note:Note)=>setNotes(rows=>rows.map(row=>row.id===note.id?setNoteState(row,row.active&&!row.archived?'normal':'active',rows,new Date().toISOString()):row))
 const toggleArchive = (note:Note) => {
   if (!note.archived && activeFocusNoteId === note.id) { notify('请先结束笔记专注，再归档'); return }
   const state = note.archived ? 'normal' : 'archived'
   setNotes(rows => rows.map(row => row.id === note.id ? setNoteState(row,state,rows,new Date().toISOString()) : row))
   notify(note.archived ? '✓ 已取消归档' : '✓ 笔记已归档')
 }
 const reorderActiveByIds=(sourceId:string,targetId:string)=>{
   if(selectedNotebook || selectedTagId || sourceId===targetId)return
   setNotes(rows=>{
     const ids=activeNotes(rows).map(note=>note.id)
     const from=ids.indexOf(sourceId), to=ids.indexOf(targetId)
     if(from<0 || to<0)return rows
     ids.splice(to,0,...ids.splice(from,1))
     return reorderActiveNotes(rows,ids,new Date().toISOString())
   })
 }
 const dropActiveNote=(targetId:string)=>{if(draggingNoteId)reorderActiveByIds(draggingNoteId,targetId);setDraggingNoteId(null);setDragOverNoteId(null)}
 const startTouchActiveDrag=(event:React.PointerEvent<HTMLButtonElement>,id:string)=>{if(event.pointerType==='mouse'||selectedNotebook||selectedTagId)return;event.preventDefault();event.stopPropagation();touchDragIdRef.current=id;touchDragTargetRef.current=id;setDragOverNoteId(id);event.currentTarget.setPointerCapture?.(event.pointerId)}
 const moveTouchActiveDrag=(event:React.PointerEvent<HTMLButtonElement>)=>{if(!touchDragIdRef.current)return;event.preventDefault();event.stopPropagation();const hit=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>('[data-note-id]');const targetId=hit?.dataset.noteId;if(targetId&&active.some(note=>note.id===targetId)){touchDragTargetRef.current=targetId;setDragOverNoteId(targetId)}}
 const finishTouchActiveDrag=(event:React.PointerEvent<HTMLButtonElement>)=>{if(!touchDragIdRef.current)return;event.preventDefault();event.stopPropagation();const sourceId=touchDragIdRef.current,targetId=touchDragTargetRef.current??sourceId;touchDragIdRef.current=null;touchDragTargetRef.current=null;setDragOverNoteId(null);reorderActiveByIds(sourceId,targetId)}
 const addNotebook=()=>{const name=window.prompt('笔记本名称')?.trim();if(!name)return;const now=new Date().toISOString();setNotebooks(x=>[...x,{id:crypto.randomUUID(),name,order:x.length,createdAt:now,updatedAt:now}])}
 const deleteNote=(note:Note)=>{if(activeFocusNoteId===note.id)return;if(!window.confirm(`删除「${note.title}」？笔记及其关联专注将移入回收站。`))return;onTrashNote(note);setNewNoteId(null);setEditingId(null)}
 const deleteNotebook=(book:Notebook)=>{if(book.id===DEFAULT_NOTEBOOK_ID)return;if(!window.confirm(`删除「${book.name}」？其中的笔记将移动到「默认」。`))return;const now=new Date().toISOString();setNotes(x=>removeNotebook(x,book.id,now));setNotebooks(x=>x.filter(b=>b.id!==book.id));if(selectedNotebook===book.id)setSelectedNotebook(DEFAULT_NOTEBOOK_ID)}
 const removeAttachment=(attachment:Attachment)=>{const now=new Date().toISOString();setNotes(rows=>rows.map(note=>{if(note.id!==editingId)return note;const tombstones={...(note.attachmentLinkTombstones??{}),[attachment.storageKey]:now};return {...note,attachments:(note.attachments??[]).filter(item=>item.id!==attachment.id),attachmentLinkTombstones:tombstones,updatedAt:now}}))}
 const startRecording=async()=>{if(!editing||editing.attachments?.some(a=>a.type==='audio')||recording)return;try{const stream=await navigator.mediaDevices.getUserMedia({audio:true});const preferred=['audio/webm;codecs=opus','audio/webm','audio/mp4'];const mimeType=preferred.find(type=>typeof MediaRecorder!=='undefined'&&MediaRecorder.isTypeSupported(type));const recorder=mimeType?new MediaRecorder(stream,{mimeType}):new MediaRecorder(stream);const chunks:BlobPart[]=[];const startedAt=Date.now();recorder.ondataavailable=event=>{if(event.data&&event.data.size>0)chunks.push(event.data)};recorder.onerror=()=>{stream.getTracks().forEach(track=>track.stop());setRecording(false);setMediaRecorder(null);setRecordingSeconds(0);window.alert('录音失败，请重新录制。')};recorder.onstop=async()=>{stream.getTracks().forEach(track=>track.stop());const duration=Math.max(0,Math.round((Date.now()-startedAt)/1000));const blob=new Blob(chunks,{type:recorder.mimeType||mimeType||'audio/webm'});setRecording(false);setMediaRecorder(null);setRecordingSeconds(0);if(duration<1||blob.size<512){window.alert('录音内容为空或时间太短，没有保存。请重新录制。');return}const id=crypto.randomUUID(),storageKey=await immutableAttachmentKey(blob),createdAt=new Date().toISOString(),extension=blob.type.includes('mp4')?'m4a':'webm';await putAttachmentBlob(storageKey,blob);setNotes(rows=>rows.map(note=>note.id===editing.id?{...note,attachments:[...(note.attachments??[]).filter(a=>a.type!=='audio'),{id,type:'audio',filename:`录音-${new Date().toLocaleString()}.${extension}`,mimeType:blob.type,size:blob.size,storageKey,duration,createdAt}],attachmentLinkTombstones:Object.fromEntries(Object.entries(note.attachmentLinkTombstones??{}).filter(([key])=>key!==storageKey)),updatedAt:createdAt}:note))};recorder.start(1000);setRecordingSeconds(0);setMediaRecorder(recorder);setRecording(true)}catch(error){console.error('Failed to start note recording',error);window.alert('无法开始录音，请检查麦克风权限。')}}
 const stopRecording=()=>{if(mediaRecorder&&mediaRecorder.state!=='inactive'){try{mediaRecorder.requestData()}catch{}window.setTimeout(()=>{if(mediaRecorder.state!=='inactive')mediaRecorder.stop()},80)}}
 useEffect(()=>{if(!recording)return;const timer=window.setInterval(()=>setRecordingSeconds(value=>{if(value>=1799){stopRecording();return 1800}return value+1}),1000);return()=>window.clearInterval(timer)},[recording,mediaRecorder])
 const renderCard = (n:Note) => {
   const visibleTags=noteTags.filter(tag=>(n.tagIds??[]).includes(tag.id)),canReorderActive=!selectedNotebook&&!selectedTagId&&n.active&&!n.archived;return <article key={n.id} data-note-id={n.id} className={`note-row${dragOverNoteId===n.id?' is-drag-over':''}`} draggable={canReorderActive} onDragStart={e=>{if(!canReorderActive){e.preventDefault();return}setDraggingNoteId(n.id);e.dataTransfer.effectAllowed='move'}} onDragOver={e=>{if(!draggingNoteId||!canReorderActive)return;e.preventDefault();e.dataTransfer.dropEffect='move';setDragOverNoteId(n.id)}} onDragLeave={()=>setDragOverNoteId(current=>current===n.id?null:current)} onDrop={e=>{if(!canReorderActive)return;e.preventDefault();dropActiveNote(n.id)}} onDragEnd={()=>{setDraggingNoteId(null);setDragOverNoteId(null)}} onClick={()=>setEditingId(n.id)}><div className="note-row-main"><div className="note-row-title">{n.active&&!n.archived&&<Button type="button" className="note-active-dot" aria-label="取消激活" title="已激活，点击取消" onClick={e=>{e.stopPropagation();toggleActive(n)}}/>}<strong>{n.title}</strong></div><p>{n.content.replace(/[#>*_`~\[\]()!-]+/g,' ').replace(/\s+/g,' ').slice(0,100)||'空白笔记'}</p><div className="note-row-meta"><div className="note-row-meta-tags">{visibleTags.slice(0,3).map(tag=><span className="note-row-tag" key={tag.id} style={{'--note-tag-color':tag.color} as React.CSSProperties}><i />{tag.name}</span>)}{visibleTags.length>3&&<span className="note-row-tags-more" aria-label={`还有 ${visibleTags.length-3} 个标签`}>…</span>}</div><small>{notebooks.find(b=>b.id===n.notebookId)?.name??'默认'} · {formatUiDate(new Date(n.updatedAt))}</small></div></div>{canReorderActive&&<Button type="button" className="note-drag-handle" aria-label="拖拽排序" title="拖拽排序" onClick={e=>e.stopPropagation()} onPointerDown={e=>startTouchActiveDrag(e,n.id)} onPointerMove={moveTouchActiveDrag} onPointerUp={finishTouchActiveDrag} onPointerCancel={finishTouchActiveDrag}><span aria-hidden="true">⠿</span></Button>}</article>
 }
 return <section className="notes-page">
  <PageHeading title={<>{selectedNotebook?notebooks.find(b=>b.id===selectedNotebook)?.name:'笔记'}</>} eyebrow={<>NOTES</>} className="notes-heading" actions={<><div className="notes-actions"><Button className="notes-secondary-action" onClick={()=>setNotebookOpen(true)}>笔记本</Button><Button variant="primary" className="primary" onClick={createNote}>＋ 新建</Button></div></>} />
  {noteTags.length>0&&<div className="notes-tag-filter" aria-label="笔记标签筛选" onWheel={scrollTagFilter}><Button type="button" className={!selectedTagId?'active':''} onClick={()=>setSelectedTagId(null)}>全部</Button>{noteTags.map(tag=><Button key={tag.id} type="button" className={selectedTagId===tag.id?'active':''} style={{'--note-tag-color':tag.color} as React.CSSProperties} onClick={()=>setSelectedTagId(current=>current===tag.id?null:tag.id)}><i />{tag.name}</Button>)}</div>}
  <div className="note-list">
    {shown.filter(note => !note.archived).map(renderCard)}
    {!shown.length && <EmptyState className="page-empty">{selectedNotebook?'这个笔记本还是空的。':'还没有已激活笔记。'}</EmptyState>}
    {selectedNotebook && archived.length > 0 && <section className="note-archive-section">
      <Button className="note-archive-heading" aria-expanded={archiveOpen} aria-label={`已归档（${archived.length}）`} onClick={toggleArchiveSection}>
        <Archive className="note-archive-icon" size={20} aria-hidden="true" />
        <span>已归档</span><span className="note-archive-count">{archived.length}</span>
        {archiveOpen ? <ChevronDown className="note-archive-chevron" size={18} aria-hidden="true" /> : <ChevronRight className="note-archive-chevron" size={18} aria-hidden="true" />}
      </Button>
      {archiveOpen && archived.map(renderCard)}
    </section>}
  </div>
  {selectedNotebook&&<Button className="notes-back notes-secondary-action" onClick={()=>setSelectedNotebook(null)}>← 返回已激活笔记</Button>}
  {notebookOpen&&<div className="notes-overlay"><Button className="modal-backdrop" aria-label="关闭笔记本" onClick={()=>setNotebookOpen(false)}/><aside className="notebook-drawer"><header><h3>笔记本</h3><Button onClick={()=>setNotebookOpen(false)}>×</Button></header>{notebooks.sort((a,b)=>a.order-b.order).map(b=><div className="notebook-row" key={b.id}><Button onClick={()=>{setSelectedNotebook(b.id);setNotebookOpen(false)}}><strong>{b.name}</strong><span>{notes.filter(n=>n.notebookId===b.id&&!n.trashedAt).length}</span></Button>{!b.system&&<Button variant="danger" className="danger-quiet" onClick={()=>deleteNotebook(b)}>删除</Button>}</div>)}<Button className="notebook-add notes-secondary-action" onClick={addNotebook}>＋ 新建笔记本</Button></aside></div>}
  {editing&&<div className="note-editor-overlay"><Button className="modal-backdrop" aria-label="关闭笔记" onClick={closeEditing}/><div className="note-editor">
    <header className="note-editor-topbar"><select className="note-notebook-select" aria-label="笔记本" value={editing.notebookId} onChange={e=>patch({notebookId:e.target.value})}>{notebooks.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select><div className="note-editor-actions"><Button className={editing.active?'note-active-toggle is-active':'note-active-toggle'} onClick={()=>toggleActive(editing)}>{editing.active?'● 已激活':'○ 激活'}</Button><Button type="button" className="note-archive-action" onClick={()=>toggleArchive(editing)}>{editing.archived?'取消归档':'归档'}</Button>{newNoteId===editing.id?<Button className="ghost-button" onClick={cancelNewNote}>取消</Button>:<Button variant="danger" className="danger-quiet" disabled={activeFocusNoteId===editing.id} title={activeFocusNoteId===editing.id?'请先结束笔记专注':''} onClick={()=>deleteNote(editing)}>删除</Button>}<Button variant="primary" type="button" className="note-finish-button" onClick={finishEditing}>完成</Button></div></header>
    <div className="note-title-row"><input aria-label="笔记标题" value={editing.title} onChange={e=>patch({title:e.target.value})}/><small>{formatUiDate(new Date(editing.updatedAt))} {new Date(editing.updatedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'})}</small></div>
    <FocusCard className="note-focus-card" duration={Math.floor((focusSecondsByNoteId[editing.id]??0)/3600)>0?`${Math.floor((focusSecondsByNoteId[editing.id]??0)/3600)}小时${Math.floor(((focusSecondsByNoteId[editing.id]??0)%3600)/60)}分钟`:`${Math.floor((focusSecondsByNoteId[editing.id]??0)/60)}分钟`} onHistory={()=>onOpenFocusHistory(editing)}>
      {activeFocusNoteId===editing.id?<Button className="ui-focus-card-stop" type="button" onClick={()=>onStopNoteFocus(editing)}>■ 结束专注 {Math.floor(activeFocusElapsed/60)}:{String(activeFocusElapsed%60).padStart(2,'0')}</Button>:<Button className="ui-focus-card-start" type="button" disabled={focusBusy} onClick={()=>onStartNoteFocus(editing)}>▶ 开始笔记专注</Button>}
    </FocusCard>
    {noteTags.length>0&&<div className="note-tag-editor"><span>标签</span><div className="note-tag-editor-scroll" onWheel={scrollTagFilter}>{noteTags.map(tag=>{const checked=(editing.tagIds??[]).includes(tag.id);return <Button key={tag.id} type="button" className={checked?'active':''} style={{'--note-tag-color':tag.color} as React.CSSProperties} onClick={()=>toggleEditingTag(tag.id)}><i />{tag.name}</Button>})}</div></div>}
    <div className="note-media-toggle-row"><Button type="button" className="note-media-toggle" aria-expanded={mediaOpen} onClick={()=>setMediaOpen(value=>!value)}>{mediaOpen?'▾':'▸'} 多媒体 <small>图片 {(editing.attachments??[]).filter(a=>a.type==='image').length}{(editing.attachments??[]).some(a=>a.type==='audio')?' · 录音 1':''}</small></Button></div>
    {mediaOpen&&<div className="note-attachments"><div className="note-attachment-section"><span>图片 · 最多 9 张</span><div className="attachment-source-actions"><Field className="attachment-add">＋ 从设备添加<input type="file" accept="image/*" multiple onChange={event=>{void onAddImages(editing.id,event.target.files);event.currentTarget.value=''}} disabled={(editing.attachments??[]).filter(a=>a.type==='image').length>=9}/></Field><Button type="button" className="attachment-add" onClick={()=>onOpenImageLibrary(editing.id)} disabled={(editing.attachments??[]).filter(a=>a.type==='image').length>=9}>▧ 从图片库选择</Button></div>{(editing.attachments??[]).some(a=>a.type==='image')&&<div className="note-attachment-grid">{(editing.attachments??[]).filter(a=>a.type==='image').map(a=><NoteImage key={a.id} attachment={a} getBlob={getAttachmentBlob} onPreview={onPreviewImage} onRemove={()=>removeAttachment(a)}/>)}</div>}<small>自动压缩后保存 · 单张约 1 MB</small></div><div className="note-attachment-section"><span>录音 · 最多 1 条 / 30 分钟</span>{(editing.attachments??[]).find(a=>a.type==='audio')?(()=>{const audio=(editing.attachments??[]).find(a=>a.type==='audio')!;return <div className="note-audio-row"><NoteAudio attachment={audio} getBlob={getAttachmentBlob}/><Button type="button" onClick={()=>removeAttachment(audio)}>删除录音</Button></div>})():<Button type="button" className="record-button" onClick={recording?stopRecording:()=>void startRecording()}>{recording?`■ 停止录音 ${Math.floor(recordingSeconds/60)}:${String(recordingSeconds%60).padStart(2,'0')}`:'● 开始录音'}</Button>}</div></div>}
    <div className="note-mobile-tabs"><Button type="button" className={mobileMode==='edit'?'active':''} onClick={()=>setMobileMode('edit')}>编辑</Button><Button type="button" className={mobileMode==='preview'?'active':''} onClick={()=>setMobileMode('preview')}>预览</Button></div>
    <div className={`note-split mobile-${mobileMode}`}><div className="note-edit-pane"><MarkdownEditorAdapter value={editing.content} onChange={content=>patch({content})} onScrollRatio={syncPreviewScroll} getTimestampText={()=>formatNoteTimestamp(new Date(),formatUiDate)}/></div><div ref={previewRef} className="note-preview-pane"><MarkdownRenderer content={editing.content}/></div></div>
  </div></div>}
 </section>
}

function NoteImage({attachment,getBlob,onPreview,onRemove}:{attachment:Attachment;getBlob:(key:string)=>Promise<Blob|undefined>;onPreview:(attachment:Attachment)=>void;onRemove:()=>void}){const[url,setUrl]=useState('');useEffect(()=>{let active=true,objectUrl='';getBlob(attachment.storageKey).then(blob=>{if(!active||!blob)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[attachment.storageKey,getBlob]);return <div className="note-attachment-card"><Button type="button" onClick={()=>onPreview(attachment)} disabled={!url}>{url?<img src={url} alt={attachment.filename}/>:<span>加载中…</span>}</Button><small title={attachment.filename}>{attachment.filename}</small><Button type="button" className="note-attachment-remove" onClick={onRemove} aria-label={`删除 ${attachment.filename}`}>×</Button></div>}
function NoteAudio({attachment,getBlob}:{attachment:Attachment;getBlob:(key:string)=>Promise<Blob|undefined>}){const[url,setUrl]=useState('');useEffect(()=>{let active=true,objectUrl='';getBlob(attachment.storageKey).then(blob=>{if(!active||!blob)return;objectUrl=URL.createObjectURL(blob);setUrl(objectUrl)});return()=>{active=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}},[attachment.storageKey,getBlob]);return url?<audio className="journal-audio-player" controls src={url}/>:<span>录音加载中…</span>}
