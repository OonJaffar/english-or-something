import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BookOpen, Baby, Check, LockKeyhole, Maximize2, MonitorPlay, Pause, Play, SkipBack, SkipForward, Volume2, VolumeX, X } from 'lucide-react'

type Category = 'college' | 'school' | 'kindergartens'
type PlayerCourse = { id: string; title: string; category: Category; thumbnail: string; lessonCount: number }
type PlayerUser = { id: string; name: string; role: 'student' | 'admin'; courseIds?: string[] }
type PlayerLesson = { id: string; title: string; number: number; free: boolean; available: boolean; videoUrl: string | null }

const categoryNames: Record<Category, string> = { college: 'College', school: 'School', kindergartens: 'Kindergartens' }

export function PlayerLibrary({ courses, user, onOpenCourse, onSignIn, onCreateAccount }: {
  courses: PlayerCourse[]
  user: PlayerUser | null
  onOpenCourse: (id: string) => void
  onSignIn: () => void
  onCreateAccount: () => void
}) {
  const ownCourses = user?.role === 'admin' ? courses : courses.filter(course => user?.courseIds?.includes(course.id))
  return <main className="desktop-library" id="top">
    <section className="desktop-library-heading">
      <div><span className="section-index">LANGUA · WINDOWS PLAYER</span><h1>Your lessons,<br /><em>in one place.</em></h1><p>Sign in to open your lessons. A course code unlocks the full course for your account.</p></div>
      <div className="capture-status"><MonitorPlay size={18} /><span><strong>Protected playback</strong><small>Windows capture exclusion is best-effort.</small></span><Check size={15} /></div>
    </section>
    {!user && <section className="player-signin-prompt"><div><span className="form-kicker">YOUR LEARNING SPACE</span><h2>Sign in to continue.</h2><p>Lesson access is checked by your Langua account. Create an account or sign in before opening a lesson.</p></div><div><button className="button button-red" onClick={onSignIn}>Sign in <ArrowRight size={15} /></button><button className="player-create-account" onClick={onCreateAccount}>Create an account</button></div></section>}
    <section className="player-course-section">
      <div className="player-section-heading"><div><span className="section-index">PRIVATE TO YOUR PROFILE</span><h2>{user?.role === 'admin' ? 'Publisher library' : 'My lessons'}</h2></div><span>{String(ownCourses.length).padStart(2, '0')}</span></div>
      {ownCourses.length ? <div className="player-course-grid">{ownCourses.map(course => <PlayerCourseCard key={course.id} course={course} owned onOpen={() => onOpenCourse(course.id)} />)}</div> : <div className="player-empty"><BookOpen size={22} /><span>{user ? 'Your unlocked courses will appear here.' : 'Sign in to see the courses connected to your account.'}</span></div>}
    </section>
    <section className="player-course-section player-catalog-section">
      <div className="player-section-heading"><div><span className="section-index">THE COURSE CATALOG</span><h2>Browse all courses</h2></div><span>{String(courses.length).padStart(2, '0')}</span></div>
      {courses.length ? <div className="player-course-grid">{courses.map(course => <PlayerCourseCard key={course.id} course={course} owned={ownCourses.some(item => item.id === course.id)} onOpen={() => onOpenCourse(course.id)} />)}</div> : <div className="player-empty"><BookOpen size={22} /><span>Courses will appear here when the publisher adds them.</span></div>}
    </section>
  </main>
}

function PlayerCourseCard({ course, owned, onOpen }: { course: PlayerCourse; owned: boolean; onOpen: () => void }) {
  const icon = course.category === 'college' ? <BookOpen size={17} /> : course.category === 'school' ? <BookOpen size={17} /> : <Baby size={17} />
  return <button className="player-course-card" onClick={onOpen}>
    <span className="player-course-image">{course.thumbnail ? <img src={course.thumbnail} alt="" /> : <span>{icon}</span>}<span className="player-course-access">{owned ? <><Check size={12} /> In your lessons</> : <><LockKeyhole size={12} /> Preview &amp; code</>}</span></span>
    <span className="player-course-copy"><small>{categoryNames[course.category]} · {course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'}</small><strong>{course.title}</strong><span>View course <ArrowRight size={13} /></span></span>
  </button>
}

export function LessonPlayer({ courseTitle, lessons, lessonId, learnerName, onSelect, onClose }: {
  courseTitle: string
  lessons: PlayerLesson[]
  lessonId: string
  learnerName: string
  onSelect: (id: string) => void
  onClose: () => void
}) {
  const lesson = lessons.find(item => item.id === lessonId) || lessons[0]
  const videoRef = useRef<HTMLVideoElement>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolume] = useState(0.85)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [playbackError, setPlaybackError] = useState('')

  useEffect(() => {
    setTime(0)
    setDuration(0)
    setPlaying(false)
    setPlaybackError('')
  }, [lesson?.id])

  useEffect(() => {
    if (!videoRef.current) return
    videoRef.current.volume = volume
    videoRef.current.muted = muted
    videoRef.current.playbackRate = speed
  }, [lesson?.id, volume, muted, speed])

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === workspaceRef.current)
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => document.removeEventListener('fullscreenchange', updateFullscreen)
  }, [])

  if (!lesson) return null

  const currentIndex = lessons.findIndex(item => item.id === lesson.id)
  const progress = duration ? Math.min(100, time / duration * 100) : 0
  const displayTime = (value: number) => {
    if (!Number.isFinite(value)) return '0:00'
    const minutes = Math.floor(value / 60)
    const seconds = Math.floor(value % 60).toString().padStart(2, '0')
    return minutes + ':' + seconds
  }
  const togglePlayback = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => setPlaying(false))
    else video.pause()
  }
  const skip = (amount: number) => {
    if (!videoRef.current) return
    videoRef.current.currentTime = Math.max(0, Math.min(duration, videoRef.current.currentTime + amount))
    setTime(videoRef.current.currentTime)
  }
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await workspaceRef.current?.requestFullscreen()
    } catch {}
  }
  const retryLesson = () => {
    setPlaybackError('')
    videoRef.current?.load()
    void videoRef.current?.play().catch(() => setPlaying(false))
  }
  const selectRelativeLesson = (offset: number) => {
    const next = lessons[currentIndex + offset]
    if (next) onSelect(next.id)
  }

  return <div className="desktop-player-overlay" role="dialog" aria-modal="true" aria-label={'Langua Player: ' + courseTitle}>
    <div className="desktop-player-workspace" ref={workspaceRef}>
      <header className="lesson-player-header"><button onClick={onClose} aria-label="Back to course library"><ArrowLeft size={17} /><span>Library</span></button><div><small>NOW LEARNING</small><strong>{courseTitle}</strong></div><button className="lesson-player-close" onClick={onClose} aria-label="Close player"><X size={18} /></button></header>
      <div className="lesson-player-layout">
        <section className="lesson-stage-column">
          <div className="lesson-stage">
            <video key={lesson.id} ref={videoRef} src={lesson.videoUrl || ''} autoPlay playsInline controlsList="nodownload" disablePictureInPicture onContextMenu={event => event.preventDefault()} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} onLoadedMetadata={event => { setDuration(event.currentTarget.duration); event.currentTarget.volume = volume; event.currentTarget.playbackRate = speed }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setPlaybackError('This lesson could not be loaded. Check your course access or try again.')} onEnded={() => selectRelativeLesson(1)} />
            {!playing && <button className="lesson-center-play" onClick={togglePlayback} aria-label="Play lesson"><Play size={26} fill="currentColor" /></button>}
            {playbackError && <div className="lesson-load-error"><strong>Lesson unavailable</strong><span>{playbackError}</span><button onClick={retryLesson}>Try again</button></div>}
            <span className="lesson-watermark">LANGUA · {learnerName}</span>
          </div>
          <div className="lesson-controls">
            <div className="lesson-progress-row"><span>{displayTime(time)}</span><input aria-label="Seek lesson" type="range" min="0" max={duration || 0} step="0.1" value={Math.min(time, duration || 0)} style={{ background: 'linear-gradient(to right,#d2747b ' + progress + '%,#60474b ' + progress + '%)' }} onChange={event => { const value = Number(event.target.value); if (videoRef.current) videoRef.current.currentTime = value; setTime(value) }} /><span>{displayTime(duration)}</span></div>
            <div className="lesson-control-buttons">
              <div className="lesson-control-group"><button onClick={() => skip(-10)} aria-label="Back 10 seconds"><SkipBack size={17} /><small>10</small></button><button className="lesson-play-toggle" onClick={togglePlayback} aria-label={playing ? 'Pause lesson' : 'Play lesson'}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button><button onClick={() => skip(10)} aria-label="Forward 10 seconds"><SkipForward size={17} /><small>10</small></button><button onClick={() => setMuted(!muted)} aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}>{muted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}</button><input className="lesson-volume" aria-label="Volume" type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume} onChange={event => { const value = Number(event.target.value); setVolume(value); setMuted(value === 0); if (videoRef.current) videoRef.current.volume = value }} /></div>
              <div className="lesson-control-group"><label className="lesson-speed-label">Speed<select aria-label="Playback speed" value={speed} onChange={event => { const value = Number(event.target.value); setSpeed(value); if (videoRef.current) videoRef.current.playbackRate = value }}><option value="0.75">0.75×</option><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="1.75">1.75×</option><option value="2">2×</option></select></label><button onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}><Maximize2 size={17} /></button></div>
            </div>
          </div>
          <div className="lesson-stage-caption"><span>LESSON {String(lesson.number).padStart(2, '0')} / {String(lessons.length).padStart(2, '0')}</span><h1>{lesson.title}</h1><p>For {learnerName}. Your lesson progress stays on this device.</p></div>
          <div className="lesson-protection-note"><MonitorPlay size={15} /><span>Windows capture exclusion is active where supported. Some tools or an external camera may still record the screen.</span></div>
        </section>
        <aside className="lesson-playlist"><div className="lesson-playlist-heading"><span className="section-index">YOUR COURSE</span><h2>Lesson list</h2><small>{lessons.length} available {lessons.length === 1 ? 'lesson' : 'lessons'}</small></div><div className="lesson-playlist-items">{lessons.map(item => <button className={'lesson-playlist-item' + (item.id === lesson.id ? ' lesson-playlist-current' : '')} key={item.id} onClick={() => onSelect(item.id)}><span>{String(item.number).padStart(2, '0')}</span><span><strong>{item.title}</strong><small>{item.free ? 'Preview lesson' : 'Full-course access'}</small></span>{item.id === lesson.id ? <span className="playlist-now-playing"><Play size={13} fill="currentColor" /></span> : <ArrowRight size={14} />}</button>)}</div><div className="lesson-playlist-footer">{currentIndex + 1 < lessons.length ? <button onClick={() => selectRelativeLesson(1)}>Next lesson <ArrowRight size={14} /></button> : <span>You’ve reached the end of this course.</span>}</div></aside>
      </div>
    </div>
  </div>
}
