import { useEffect, useState, type FormEvent } from 'react'
import AdminAccounts from './AdminAccounts'
import { Upload as TusUpload } from 'tus-js-client'
import { ArrowRight, Check, Download, LogOut, Plus, ShieldCheck, Trash2, Upload, Video } from 'lucide-react'

type Category = 'college' | 'school' | 'kindergartens'
type Course = { id: string; title: string; category: Category; thumbnail: string; lessonCount: number }
type SignedUpload = { mode: 'supabase'; bucket: string; path: string; token: string; endpoint: string; publishableKey: string }
type UploadMode = SignedUpload | { mode: 'file' }

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(init.headers || {}) }
  const response = await fetch(url, { ...init, headers })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.')
  return result as T
}

function uploadFile(file: File, ticket: SignedUpload, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const upload = new TusUpload(file, {
      endpoint: ticket.endpoint,
      headers: { apikey: ticket.publishableKey, 'x-signature': ticket.token },
      metadata: { bucketName: ticket.bucket, objectName: ticket.path, contentType: file.type, cacheControl: '3600' },
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 1000, 3000, 5000, 10000],
      onError: reject,
      onProgress: (sent, total) => onProgress(Math.round(sent / total * 100)),
      onSuccess: () => resolve()
    })
    upload.start()
  })
}

function downloadCodes(name: string, codes: string[]) {
  const safe = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course'
  const url = URL.createObjectURL(new Blob([codes.join('\n')], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'course-codes-' + safe + '.txt'
  link.click()
  URL.revokeObjectURL(url)
}

export default function AdminDialog({ courses, onClose, onUpdated, onSignOut }: { courses: Course[]; onClose: () => void; onUpdated: () => Promise<void>; onSignOut: () => void }) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category>('college')
  const [codeCount, setCodeCount] = useState('20')
  const [codeCourse, setCodeCourse] = useState('')
  const [extraCodeCount, setExtraCodeCount] = useState('20')
  const [thumbnail, setThumbnail] = useState<File | null>(null)
  const [lessonCourse, setLessonCourse] = useState('')
  const [lessonTitle, setLessonTitle] = useState('')
  const [video, setVideo] = useState<File | null>(null)
  const [codes, setCodes] = useState<string[]>([])
  const [codesFor, setCodesFor] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [progress, setProgress] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (courses.length && !courses.some(course => course.id === lessonCourse)) setLessonCourse(courses[0].id)
    if (courses.length && !courses.some(course => course.id === codeCourse)) setCodeCourse(courses[0].id)
    if (!courses.length) { setLessonCourse(''); setCodeCourse('') }
  }, [courses, lessonCourse, codeCourse])

  async function requestUpload(kind: 'cover' | 'video', file: File, courseId?: string) {
    return api<UploadMode>('/api/admin/uploads/sign', { method: 'POST', body: JSON.stringify({ kind, fileName: file.name, contentType: file.type || (kind === 'video' ? 'video/mp4' : 'application/octet-stream'), size: file.size, courseId }) })
  }

  async function createCourse(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setCodes([])
    if (!thumbnail) { setError('Choose a cover image first.'); return }
    if (thumbnail.size > 8 * 1024 * 1024) { setError('Choose a thumbnail smaller than 8 MB.'); return }
    setBusy(true)
    try {
      const upload = await requestUpload('cover', thumbnail)
      let result: { course: Course; codes: string[] }
      if (upload.mode === 'file') {
        const data = new FormData()
        data.set('title', title)
        data.set('category', category)
        data.set('codeCount', codeCount)
        data.set('thumbnail', thumbnail)
        result = await api('/api/admin/courses', { method: 'POST', body: data })
      } else {
        setMessage('Uploading thumbnail…')
        await uploadFile(thumbnail, upload, amount => { setProgress(amount); setMessage('Uploading thumbnail: ' + amount + '%') })
        result = await api('/api/admin/courses', { method: 'POST', body: JSON.stringify({ title, category, codeCount, thumbnailPath: upload.path }) })
      }
      setCodes(result.codes)
      setCodesFor(result.course.title)
      setLessonCourse(result.course.id)
      setTitle('')
      setThumbnail(null)
      setProgress(null)
      setMessage(result.codes.length ? 'Course created. Save this code batch now; codes are shown only once.' : 'Course created. You can generate code batches for it any time.')
      await onUpdated()
    } catch (caught) {
      setProgress(null)
      setError((caught as Error).message)
    } finally { setBusy(false) }
  }

  async function addCodes(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setCodes([])
    if (!codeCourse) { setError('Choose a course first.'); return }
    setBusy(true)
    try {
      const result = await api<{ course: { id: string; title: string }; codes: string[] }>('/api/admin/courses/' + encodeURIComponent(codeCourse) + '/codes', {
        method: 'POST', body: JSON.stringify({ codeCount: extraCodeCount })
      })
      setCodes(result.codes)
      setCodesFor(result.course.title)
      setMessage('New code batch created for the full course. Save it now; these codes are shown only once.')
    } catch (caught) {
      setError((caught as Error).message)
    } finally { setBusy(false) }
  }

  async function addLesson(event: FormEvent) {
    event.preventDefault()
    setError('')
    setMessage('')
    setProgress(null)
    if (!lessonCourse || !video) { setError('Choose a course and an MP4 video.'); return }
    if (video.size > 1024 * 1024 * 1024) { setError('The MP4 must be smaller than 1 GB.'); return }
    setBusy(true)
    try {
      const upload = await requestUpload('video', video, lessonCourse)
      if (upload.mode === 'file') {
        const data = new FormData()
        data.set('title', lessonTitle)
        data.set('file', video)
        await api('/api/admin/courses/' + encodeURIComponent(lessonCourse) + '/lessons', { method: 'POST', body: data })
      } else {
        setMessage('Uploading lesson…')
        await uploadFile(video, upload, amount => { setProgress(amount); setMessage('Uploading lesson: ' + amount + '%') })
        await api('/api/admin/courses/' + encodeURIComponent(lessonCourse) + '/lessons', { method: 'POST', body: JSON.stringify({ title: lessonTitle, videoPath: upload.path }) })
      }
      setLessonTitle('')
      setVideo(null)
      setProgress(null)
      setMessage('Lesson uploaded and added to the end of the course.')
      await onUpdated()
    } catch (caught) {
      setProgress(null)
      setError((caught as Error).message)
    } finally { setBusy(false) }
  }

  async function removeCourse(course: Course) {
    const lessonLabel = course.lessonCount === 1 ? '1 lesson' : course.lessonCount + ' lessons'
    if (!window.confirm('Delete “' + course.title + '” and its ' + lessonLabel + ', access codes, and student access? This cannot be undone.')) return
    setError('')
    setMessage('')
    setBusy(true)
    try {
      await api('/api/admin/courses/' + encodeURIComponent(course.id), { method: 'DELETE' })
      if (lessonCourse === course.id) setLessonCourse('')
      if (codesFor === course.title) { setCodes([]); setCodesFor('') }
      setMessage('Course, lessons, codes, and student access deleted.')
      await onUpdated()
    } catch (caught) {
      setError((caught as Error).message)
    } finally { setBusy(false) }
  }

  return <div className="overlay" role="dialog" aria-modal="true" aria-label="Publisher space" onClick={onClose}>
    <div className="dialog admin-dialog" onClick={event => event.stopPropagation()}>
      <button className="dialog-close" onClick={onClose} aria-label="Close">×</button>
      <div className="publisher-top"><span className="publisher-icon"><Upload size={19} /></span><span className="dialog-eyebrow">PUBLISHER SPACE</span><button className="signout-compact" onClick={onSignOut}><LogOut size={15} /> Sign out</button></div>
      <h2>Welcome, <em>T.Suhaib nabeel.</em></h2>
      <p className="admin-intro">Create courses, issue one-time codes that unlock each entire course, add more codes whenever you need them, and upload MP4 lessons.</p>
      <div className="admin-grid">
        <form className="admin-form" onSubmit={event => void createCourse(event)}>
          <span className="form-kicker">01 / NEW COURSE</span><h3>Set up a course</h3>
          <label>Course name<input value={title} onChange={event => setTitle(event.target.value)} required minLength={3} maxLength={100} placeholder="For example, English foundations" /></label>
          <label>Learning area<select value={category} onChange={event => setCategory(event.target.value as Category)}><option value="college">College</option><option value="school">School</option><option value="kindergartens">Kindergartens</option></select></label>
          <label>Course thumbnail<span className="file-input-wrap"><Upload size={15} />{thumbnail ? thumbnail.name : 'Choose JPG, PNG, or WebP'}<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => setThumbnail(event.target.files?.[0] || null)} /></span></label>
          <label>Codes for this course <span className="label-hint">Optional · 0–10,000 now</span><input type="number" min="0" max="10000" step="1" value={codeCount} onChange={event => setCodeCount(event.target.value)} required /></label>
          <div className="admin-guidance"><ShieldCheck size={16} /><span>One code unlocks every lesson in this course for one student account. You can issue more later.</span></div>
          <button className="button button-red button-wide" disabled={busy}>{busy ? 'Creating…' : 'Create course' } <ArrowRight size={16} /></button>
        </form>
        <form className="admin-form admin-form-alt" onSubmit={event => void addLesson(event)}>
          <span className="form-kicker">02 / COURSE LESSONS</span><h3>Add an MP4 lesson</h3>
          <label>Course<select value={lessonCourse} onChange={event => setLessonCourse(event.target.value)} required><option value="">Choose a course</option>{courses.map(course => <option value={course.id} key={course.id}>{course.title}</option>)}</select></label>
          <label>Lesson name<input value={lessonTitle} onChange={event => setLessonTitle(event.target.value)} required minLength={2} maxLength={100} placeholder="Lesson title" /></label>
          <label>MP4 file<span className="file-input-wrap"><Video size={15} />{video ? video.name : 'Choose an MP4 video'}<input type="file" accept="video/mp4,.mp4" onChange={event => setVideo(event.target.files?.[0] || null)} /></span></label>
          <div className="admin-guidance"><ShieldCheck size={16} /><span>Videos are kept private and uploaded directly to storage in resumable chunks for deployment.</span></div>
          <button className="button button-outline button-wide" disabled={busy || !courses.length}>{busy ? 'Uploading…' : 'Add lesson to course'} <Plus size={16} /></button>
        </form>
      </div>
      <form className="admin-form admin-code-form" onSubmit={event => void addCodes(event)}>
        <span className="form-kicker">03 / CODE SUPPLY</span><h3>Issue more course codes</h3>
        <p>Each new code can be used once and unlocks the selected course for one account.</p>
        <div className="admin-code-fields">
          <label>Course<select value={codeCourse} onChange={event => setCodeCourse(event.target.value)} required><option value="">Choose a course</option>{courses.map(course => <option value={course.id} key={course.id}>{course.title}</option>)}</select></label>
          <label>Codes to add <span className="label-hint">1–10,000</span><input type="number" min="1" max="10000" step="1" value={extraCodeCount} onChange={event => setExtraCodeCount(event.target.value)} required /></label>
          <button className="button button-outline" disabled={busy || !courses.length}>{busy ? 'Generating…' : 'Generate batch'} <Plus size={16} /></button>
        </div>
      </form>
      {progress !== null && <div className="upload-progress"><span style={{ width: progress + '%' }}></span></div>}
      {error && <p className="form-error">{error}</p>}
      {message && <p className="form-success"><Check size={15} /> {message}</p>}
      {!!codes.length && <div className="codes-box"><div><span className="form-kicker">SAVE THIS BATCH NOW</span><h3>{codesFor}</h3><p>{codes.length.toLocaleString()} single-use codes generated. Each unlocks the full course for one account. Codes are shown only once.</p></div><button className="button button-red" onClick={() => downloadCodes(codesFor, codes)}><Download size={16} /> Download batch</button><div className="code-preview">{codes.slice(0, 12).map((code, index) => <code key={index}>{code}</code>)}{codes.length > 12 && <span>+ {codes.length - 12} more in download</span>}</div></div>}
      <div className="admin-course-list"><span className="form-kicker">YOUR COURSES</span>{courses.length ? courses.map(course => <div className="admin-course-row" key={course.id}><span>{course.title}</span><small>{course.lessonCount} lessons · {course.category}</small><button className="course-delete" disabled={busy} onClick={() => void removeCourse(course)} aria-label={'Delete ' + course.title}><Trash2 size={14} /> Delete</button></div>) : <p>No courses yet. Your first one can start above.</p>}</div>
      <AdminAccounts />
      <p className="admin-warning">Signed video links expire, but no website can reliably stop all screen recording or copying.</p>
    </div>
  </div>
}
