import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import AdminDialog from './AdminDialog'
import TurnstileWidget from './TurnstileWidget'
import { LessonPlayer, PlayerLibrary } from './DesktopPlayer'
import { ArrowRight, Baby, BookOpen, Check, ClipboardList, Download, GraduationCap, KeyRound, LockKeyhole, LogOut, Mail, Menu, Moon, Palette, Play, ShieldCheck, Sun, Trash2, UserRound, Video, X } from 'lucide-react'

type Role = 'student' | 'admin'
type Category = 'college' | 'school' | 'kindergartens'
type User = { id: string; name: string; email: string; role: Role; age?: number; courseIds?: string[] }
type PublicCourse = { id: string; title: string; category: Category; thumbnail: string; lessonCount: number }
type Lesson = { id: string; title: string; number: number; free: boolean; available: boolean; videoUrl: string | null }
type CourseDetail = { id: string; title: string; category: Category; thumbnail: string; lessons: Lesson[] }
type PlayerSession = { courseTitle: string; lessons: Lesson[]; lessonId: string }
type AuthMode = 'login' | 'create'
type SettingsTab = 'look' | 'privacy' | 'data' | 'permissions'

const categories: { id: Category; title: string; detail: string; icon: ReactNode; number: string }[] = [
  { id: 'college', title: 'College', detail: 'Build the language skills you need for lectures, assignments, presentations, and campus life.', icon: <GraduationCap />, number: '01' },
  { id: 'school', title: 'School', detail: 'Clear, supportive lessons for school subjects, everyday confidence, and steady progress.', icon: <BookOpen />, number: '02' },
  { id: 'kindergartens', title: 'Kindergartens', detail: 'Gentle, playful English for young learners, with a parent or guardian close by.', icon: <Baby />, number: '03' }
]

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = { ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }), ...(init.headers || {}) }
  const response = await fetch(url, { ...init, headers })
  const result = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.')
  return result as T
}

function BrandMark({ small = false }: { small?: boolean }) {
  return <span className={'brand-mark' + (small ? ' brand-mark-small' : '')} aria-hidden="true"><svg viewBox="0 0 48 48"><rect width="48" height="48" rx="16" fill="currentColor" /><path d="M33.5 25.2H17.1c.6 4.1 3.5 6.5 7.4 6.5 2.8 0 5.2-.9 7.5-2.6v6c-2.4 1.7-5.3 2.5-8.7 2.5-8.4 0-13.5-5.5-13.5-13.7 0-8.3 5-14.4 12.7-14.4 7.3 0 11.3 5.3 11.3 13.6 0 .8-.1 1.5-.3 2.1ZM17.2 20h9.2c-.2-3.4-1.7-5.5-4.3-5.5-2.5 0-4.4 2-4.9 5.5Z" fill="var(--mark-ink)" /></svg></span>
}

function App() {
  const desktopPlayer = typeof window !== 'undefined' && Boolean((window as Window & { languaDesktop?: { isDesktopPlayer: boolean } }).languaDesktop?.isDesktopPlayer)
  const playerDownloadUrl = 'https://github.com/oooncool1642010-png/english-or-something/releases/download/player-v1.0.3/Langua-Player-Setup.exe'
  const [courses, setCourses] = useState<PublicCourse[]>([])
  const [user, setUser] = useState<User | null>(null)
  const [authMode, setAuthMode] = useState<AuthMode | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [adminOpen, setAdminOpen] = useState(false)
  const [selectedCourse, setSelectedCourse] = useState<CourseDetail | null>(null)
  const [activeVideo, setActiveVideo] = useState<PlayerSession | null>(null)
  const [playerRequired, setPlayerRequired] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('look')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [turnstileSiteKey, setTurnstileSiteKey] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => desktopPlayer ? (localStorage.getItem('eos-theme') === 'light' ? 'light' : 'dark') : localStorage.getItem('eos-theme') === 'dark' ? 'dark' : 'light')
  const [pageError, setPageError] = useState('')

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('eos-theme', theme)
  }, [theme])
  useEffect(() => {
    void refresh()
    const showPrivacy = () => { setSettingsTab('privacy'); setSettingsOpen(true) }
    window.addEventListener('open-privacy', showPrivacy)
    return () => window.removeEventListener('open-privacy', showPrivacy)
  }, [])

  async function refresh() {
    try {
      const [me, list, runtime] = await Promise.all([
        api<{ user: User | null }>('/api/me'),
        api<PublicCourse[]>('/api/courses'),
        api<{ turnstileSiteKey: string | null }>('/api/runtime')
      ])
      setUser(me.user); setCourses(list); setTurnstileSiteKey(runtime.turnstileSiteKey || '')
    } catch { setPageError('We could not reach the lesson library. Please refresh in a moment.') }
  }
  async function openCourse(id: string) {
    try { setSelectedCourse(await api<CourseDetail>('/api/courses/' + encodeURIComponent(id))) }
    catch (error) { setPageError((error as Error).message) }
  }
  function jumpTo(id: string) {
    setMobileOpen(false)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  async function signOut() {
    await api('/api/auth/logout', { method: 'POST' })
    setUser(null); setProfileOpen(false); setAdminOpen(false); setActiveVideo(null); setPageError('You are signed out.')
  }
  const coursesFor = (category: Category) => courses.filter(course => course.category === category)

  return <div className={'app-shell' + (desktopPlayer ? ' app-shell-desktop' : '')}>
    <header className={desktopPlayer ? 'desktop-app-header' : 'site-header'}>
      <a className="brand" href="#top" onClick={event => { event.preventDefault(); jumpTo('top') }}><BrandMark /><span>{desktopPlayer ? <>Langua <i>Player</i></> : <>English <i>or something</i></>}</span></a>
      {!desktopPlayer && <><button className="mobile-menu" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle navigation">{mobileOpen ? <X /> : <Menu />}</button>
      <nav className={'top-nav' + (mobileOpen ? ' top-nav-open' : '')} aria-label="Main menu"><a href="#college" onClick={() => setMobileOpen(false)}>College</a><a href="#school" onClick={() => setMobileOpen(false)}>School</a><a href="#kindergartens" onClick={() => setMobileOpen(false)}>Kindergartens</a><a href="#reach-us" onClick={() => setMobileOpen(false)}>Reach us</a></nav></>}
      <div className="header-actions"><button className="icon-action" aria-label="Open settings" onClick={() => setSettingsOpen(true)}><Palette size={17} /></button>
        {user ? <button className="account-action" onClick={() => user.role === 'admin' ? setAdminOpen(true) : setProfileOpen(true)}><span className="account-avatar">{user.name.slice(0, 1).toUpperCase()}</span><span>{user.role === 'admin' ? 'Publisher' : user.name.split(' ')[0]}</span></button> : <button className="account-action account-action-guest" onClick={() => setAuthMode('login')}><UserRound size={16} /><span>Sign in</span></button>}
      </div>
    </header>
    {desktopPlayer ? <PlayerLibrary courses={courses} user={user} onOpenCourse={id => void openCourse(id)} onSignIn={() => setAuthMode('login')} onCreateAccount={() => setAuthMode('create')} /> : <>
    <main id="top">
      <section className="hero-section"><div className="hero-copy"><div className="eyebrow"><span className="eyebrow-dot"></span>A little English goes a long way</div><h1>Find your words.<br /><em>Find your way.</em></h1><p>Warm, focused English lessons for the places you are headed next: college, school, and the very first steps.</p><div className="hero-actions"><a className="button button-red" href="#college">Explore learning areas <ArrowRight size={17} /></a><button className="text-button" onClick={() => setAuthMode('create')}>Create an account <ArrowRight size={16} /></button></div><div className="hero-note"><span></span>One lesson at a time. Your pace, your progress.</div></div>
        <div className="hero-art" aria-label="Illustration of an open book"><div className="art-glow"></div><div className="art-note art-note-top"><span>WORDS TO KEEP</span><strong>steady<br />curious<br />capable</strong></div><div className="art-book"><div className="book-page book-left"><span className="book-lines"></span><span className="book-lines book-lines-short"></span><span className="book-lines"></span><span className="book-stamp">learn</span></div><div className="book-page book-right"><span className="book-kicker">TODAY’S THOUGHT</span><strong>Small steps<br /><i>still count.</i></strong><span className="book-rule"></span><span className="book-sign">English or something</span></div></div><div className="art-note art-note-bottom"><span>01 / YOUR NEXT CHAPTER</span><b>made for real life</b></div><div className="art-star">✳</div></div><a className="hero-scroll" href="#college">Scroll to learn <span>↓</span></a>
      </section>
      <div className="welcome-strip"><span>English can feel lighter.</span><i></i><span>Start where you are.</span><i></i><span>Keep going.</span></div>
      {categories.map((category, index) => <section className={'learning-section section-' + category.id} id={category.id} key={category.id}><div className="section-inner">
        <div className="section-heading"><div className="section-heading-main"><span className="section-index">{category.number} / LEARNING AREA</span><h2>{category.title}<em>.</em></h2><p>{category.detail}</p></div><div className="section-heading-aside"><span className="round-icon">{category.icon}</span><span className="aside-caption">English for<br />what comes next</span></div></div>
        <div className="category-intro"><span>{category.id === 'college' ? 'English for the next chapter.' : category.id === 'school' ? 'A stronger start in class.' : 'Little steps, lovely words.'}</span><span className="category-rule"></span><span>{String(coursesFor(category.id).length).padStart(2, '0')} {coursesFor(category.id).length === 1 ? 'course' : 'courses'}</span></div>
        {coursesFor(category.id).length ? <div className="course-grid">{coursesFor(category.id).map((course, courseIndex) => <button key={course.id} className="course-card" onClick={() => void openCourse(course.id)}><div className="course-image">{course.thumbnail ? <img src={course.thumbnail} alt="" /> : <div className="course-placeholder"><BookOpen size={26} /><span>LESSON SERIES</span></div>}<span className="course-order">{String(courseIndex + 1).padStart(2, '0')}</span><span className="course-play"><ArrowRight size={18} /></span></div><div className="course-card-copy"><span className="course-meta">{course.lessonCount} {course.lessonCount === 1 ? 'lesson' : 'lessons'} <i>·</i> {category.title}</span><strong>{course.title}</strong><span className="course-open-label">View lessons <ArrowRight size={14} /></span></div></button>)}</div> : <div className="course-empty"><span className="empty-mark">{category.icon}</span><div><span className="empty-kicker">A new chapter is on its way</span><h3>Courses will appear here.</h3><p>When a new course is ready, you’ll find it in this space.</p></div><span className="empty-corner">{String(index + 1).padStart(2, '0')}</span></div>}
      </div></section>)}
      <section id="reach-us" className="contact-section"><div className="contact-inner"><div><span className="section-index">A NOTE, A QUESTION, A HELLO</span><h2>Reach <em>us.</em></h2><p>Want to ask about a course or the right place to start? Get in touch and we’ll help you find your next step.</p></div><div className="contact-card"><span className="contact-icon"><Mail size={18} /></span><div><span className="contact-label">CALL OR MESSAGE</span><strong>number we will add later</strong><small>We’ll update this with the right contact number soon.</small></div><ArrowRight className="contact-arrow" size={18} /></div></div></section>
    </main>
    <footer className="site-footer"><a className="brand footer-brand" href="#top" onClick={event => { event.preventDefault(); jumpTo('top') }}><BrandMark small /><span>English <i>or something</i></span></a><div className="footer-right"><button onClick={() => { setSettingsTab('privacy'); setSettingsOpen(true) }}>Privacy & settings</button><span>© {new Date().getFullYear()} English or something</span></div><p className="student-credit">made by your loving students : Oon &amp; Aoun</p></footer>
    </>}
    {pageError && <div className="toast" role="status"><span>{pageError}</span><button onClick={() => setPageError('')} aria-label="Dismiss"><X size={15} /></button></div>}
    {authMode && <AuthDialog mode={authMode} onMode={setAuthMode} captchaSiteKey={turnstileSiteKey} onClose={() => setAuthMode(null)} onSuccess={async signedIn => { setUser(signedIn); setAuthMode(null); await refresh(); setPageError('You’re in. Welcome to the lesson space.') }} />}
    {profileOpen && user && <ProfileDialog user={user} courses={courses.filter(course => user.courseIds?.includes(course.id))} onClose={() => setProfileOpen(false)} onSignOut={() => void signOut()} onOpenCourse={id => { setProfileOpen(false); void openCourse(id) }} onDelete={async () => { await api('/api/account', { method: 'DELETE' }); setUser(null); setProfileOpen(false); await refresh(); setPageError('Your account was deleted.') }} onExport={async () => { const data = await api<unknown>('/api/account/export'); downloadFile('english-or-something-account.json', JSON.stringify(data, null, 2), 'application/json') }} />}
    {settingsOpen && <SettingsDialog tab={settingsTab} setTab={setSettingsTab} theme={theme} setTheme={setTheme} user={user} onClose={() => setSettingsOpen(false)} onSignIn={() => { setSettingsOpen(false); setAuthMode('login') }} onDelete={async () => { await api('/api/account', { method: 'DELETE' }); setUser(null); setSettingsOpen(false); await refresh(); setPageError('Your account was deleted.') }} onExport={async () => { const data = await api<unknown>('/api/account/export'); downloadFile('english-or-something-account.json', JSON.stringify(data, null, 2), 'application/json') }} />}
    {adminOpen && user?.role === 'admin' && <AdminDialog courses={courses} onClose={() => setAdminOpen(false)} onUpdated={refresh} onSignOut={() => void signOut()} />}
    {selectedCourse && <CourseDialog course={selectedCourse} user={user} onClose={() => setSelectedCourse(null)} onRedeemed={async () => { await refresh(); await openCourse(selectedCourse.id) }} onPlay={lesson => { if (!desktopPlayer) { setPlayerRequired(true); return } if (!user) { setAuthMode('login'); return } setActiveVideo({ courseTitle: selectedCourse.title, lessons: selectedCourse.lessons.filter(item => item.available), lessonId: lesson.id }) }} onSignIn={() => { setSelectedCourse(null); setAuthMode('login') }} />}
    {playerRequired && <div className="overlay" role="dialog" aria-modal="true" aria-label="Langua Player required" onClick={() => setPlayerRequired(false)}><div className="dialog player-required-dialog" onClick={event => event.stopPropagation()}><button className="dialog-close" onClick={() => setPlayerRequired(false)} aria-label="Close">×</button><span className="publisher-icon"><ShieldCheck size={19} /></span><span className="dialog-eyebrow">LESSONS OPEN IN THE DESKTOP APP</span><h2>Watch with the <em>Langua Player.</em></h2><p>The website does not play lesson videos. Langua Player streams lessons in a Windows app and asks for this site address the first time it opens.</p><a className="button button-red button-wide player-download" href={playerDownloadUrl}><Download size={16} /> Download Langua Player</a><p className="player-download-checksum"><span>SHA-256</span><code>a763c479ec5b550f6654faa965c0ab62d21ff978bcf0f3a0f47410d7e2fcd933</code></p><p className="player-protection-note">Capture exclusion is best-effort on Windows 10 version 2004 and newer. Some recording tools or an external camera may still capture the screen.</p><a className="player-open-link" href="langua://open"><span><strong>I have Langua</strong><small>Open the installed Windows app</small></span><ArrowRight size={16} /></a></div></div>}
    {activeVideo && user && <LessonPlayer courseTitle={activeVideo.courseTitle} lessons={activeVideo.lessons} lessonId={activeVideo.lessonId} learnerName={user.name} onSelect={lessonId => setActiveVideo(current => current ? { ...current, lessonId } : current)} onClose={() => { setActiveVideo(null); setSelectedCourse(null) }} />}
  </div>
}

function AuthDialog({ mode, onMode, captchaSiteKey, onClose, onSuccess }: { mode: AuthMode; onMode: (mode: AuthMode) => void; captchaSiteKey: string; onClose: () => void; onSuccess: (user: User) => void }) {
  const [step, setStep] = useState<'credentials' | 'age'>('credentials')
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [identity, setIdentity] = useState('')
  const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [accepted, setAccepted] = useState(false); const [ticket, setTicket] = useState('')
  const [age, setAge] = useState(''); const [guardianEmail, setGuardianEmail] = useState(''); const [guardianConfirmed, setGuardianConfirmed] = useState(false)
  const [captchaToken, setCaptchaToken] = useState(''); const [captchaReset, setCaptchaReset] = useState(0)
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false)

  async function submitCredentials(event: FormEvent) {
    event.preventDefault(); setError('')
    if (mode === 'create' && password !== confirm) { setError('Those passwords do not match yet.'); return }
    if (mode === 'create' && !accepted) { setError('Please read and accept the privacy and use notice.'); return }
    if (captchaSiteKey && !captchaToken) { setError('Complete the security check before continuing.'); return }
    setBusy(true)
    try {
      if (mode === 'login') {
        const result = await api<{ user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify({ identity, password, captchaToken: captchaToken || undefined }) }); onSuccess(result.user)
      } else {
        const result = await api<{ ticket: string }>('/api/auth/register/start', { method: 'POST', body: JSON.stringify({ name, email, password, acceptPolicy: true, captchaToken: captchaToken || undefined }) }); setTicket(result.ticket); setStep('age')
      }
    } catch (caught) { setError((caught as Error).message) } finally { setBusy(false); if (captchaSiteKey) { setCaptchaToken(''); setCaptchaReset(value => value + 1) } }
  }
  async function submitAge(event: FormEvent) {
    event.preventDefault(); setError(''); const ageNumber = Number(age)
    if (!Number.isInteger(ageNumber) || ageNumber < 5 || ageNumber > 120) { setError('Enter an age from 5 to 120.'); return }
    if (ageNumber < 18 && (!guardianEmail.trim() || !guardianConfirmed)) { setError('A parent or guardian must add their email and confirm this step.'); return }
    setBusy(true)
    try {
      const result = await api<{ user: User }>('/api/auth/register/finish', { method: 'POST', body: JSON.stringify({ ticket, age: ageNumber, guardianEmail, guardianConfirmed }) }); onSuccess(result.user)
    } catch (caught) { setError((caught as Error).message) } finally { setBusy(false) }
  }

  return <div className="overlay" role="dialog" aria-modal="true" aria-label={mode === 'login' ? 'Sign in' : 'Create an account'} onClick={onClose}><div className="dialog auth-dialog" onClick={event => event.stopPropagation()}><button className="dialog-close" onClick={onClose} aria-label="Close"><X size={18} /></button><div className="dialog-brand"><BrandMark small /><span>English <i>or something</i></span></div><span className="dialog-eyebrow">{step === 'age' ? 'ONE LAST STEP' : mode === 'login' ? 'GOOD TO SEE YOU AGAIN' : 'YOUR PLACE TO BEGIN'}</span><h2>{step === 'age' ? <>A little about <em>you.</em></> : mode === 'login' ? <>Welcome <em>back.</em></> : <>Make room for <em>English.</em></>}</h2>
    {step === 'credentials' ? <form className="dialog-form" onSubmit={event => void submitCredentials(event)}>
      {mode === 'create' ? <><label>Your name<input autoComplete="name" value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={70} placeholder="Name" /></label><label>Email address<input autoComplete="email" type="email" value={email} onChange={event => setEmail(event.target.value)} required placeholder="you@example.com" /></label></> : <label>Profile name or email<input autoComplete="username" value={identity} onChange={event => setIdentity(event.target.value)} required placeholder="Your name or email" /></label>}
      <label>Password<input autoComplete={mode === 'login' ? 'current-password' : 'new-password'} type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength={mode === 'create' ? 8 : 1} maxLength={120} placeholder={mode === 'create' ? 'At least 8 characters' : 'Your password'} /></label>
      {mode === 'create' && <><label>Confirm password<input autoComplete="new-password" type="password" value={confirm} onChange={event => setConfirm(event.target.value)} required minLength={8} maxLength={120} placeholder="Enter it once more" /></label><label className="check-label"><input type="checkbox" checked={accepted} onChange={event => setAccepted(event.target.checked)} /><span>I agree to the <button type="button" className="inline-link" onClick={() => window.dispatchEvent(new CustomEvent('open-privacy'))}>privacy and use notice</button>. This starter text needs local review.</span></label></>}
      {captchaSiteKey && <TurnstileWidget key={captchaReset} siteKey={captchaSiteKey} action={mode === 'login' ? 'login' : 'register'} onToken={setCaptchaToken} />}
      {error && <p className="form-error">{error}</p>}<button className="button button-red button-wide" disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'} <ArrowRight size={16} /></button>
    </form> : <form className="dialog-form" onSubmit={event => void submitAge(event)}><p className="form-explainer">We ask for your age in years, not your full date of birth.</p><label>Your age<input inputMode="numeric" type="number" min="5" max="120" step="1" value={age} onChange={event => setAge(event.target.value)} required placeholder="Age in years" /></label>
      {Number(age) > 0 && Number(age) < 18 && <div className="guardian-box"><span className="guardian-title">Parent or guardian step</span><p>If the learner is under 18, a parent or guardian needs to complete this step and oversee the account.</p><label>Parent or guardian email<input type="email" value={guardianEmail} onChange={event => setGuardianEmail(event.target.value)} required placeholder="adult@example.com" /></label><label className="check-label"><input type="checkbox" checked={guardianConfirmed} onChange={event => setGuardianConfirmed(event.target.checked)} /><span>I am the learner’s parent or guardian and confirm I oversee this account.</span></label></div>}
      {error && <p className="form-error">{error}</p>}<button className="button button-red button-wide" disabled={busy}>{busy ? 'Creating your space…' : 'Finish and enter'} <ArrowRight size={16} /></button>
    </form>}
    {step === 'credentials' ? <div className="auth-switch"><span>{mode === 'login' ? 'New around here?' : 'Already have a profile?'}</span><button onClick={() => { onMode(mode === 'login' ? 'create' : 'login'); setStep('credentials'); setError('') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div> : <button className="back-link" onClick={() => { setStep('credentials'); setError('') }}>← Back to account details</button>}
    <p className="dialog-fineprint">Your password is stored as a one-way hash. This site does not sell account data or process payments.</p>
  </div></div>
}

function CourseDialog({ course, user, onClose, onRedeemed, onPlay, onSignIn }: { course: CourseDetail; user: User | null; onClose: () => void; onRedeemed: () => void; onPlay: (lesson: Lesson) => void; onSignIn: () => void }) {
  const [code, setCode] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  const hasLocked = course.lessons.some(lesson => !lesson.available)
  async function redeem(event: FormEvent) {
    event.preventDefault(); setError('')
    if (!user) { onSignIn(); return }
    setBusy(true)
    try { await api('/api/courses/' + encodeURIComponent(course.id) + '/redeem', { method: 'POST', body: JSON.stringify({ code }) }); setCode(''); onRedeemed() }
    catch (caught) { setError((caught as Error).message) } finally { setBusy(false) }
  }
  return <div className="overlay" role="dialog" aria-modal="true" aria-label={course.title} onClick={onClose}><div className="dialog course-dialog" onClick={event => event.stopPropagation()}><button className="dialog-close" onClick={onClose} aria-label="Close"><X size={18} /></button><div className="course-dialog-cover">{course.thumbnail && <img src={course.thumbnail} alt="" />}<span>{categories.find(item => item.id === course.category)?.title}</span></div><span className="dialog-eyebrow">A COURSE FOR YOUR NEXT STEP</span><h2>{course.title}</h2><p className="course-dialog-intro">The first two lessons are previews. One single-use course code unlocks every lesson for your account.</p>
    <div className="lesson-list">{course.lessons.map(lesson => <div className="lesson-row" key={lesson.id}><span className="lesson-number">{String(lesson.number).padStart(2, '0')}</span><div className="lesson-copy"><strong>{lesson.title}</strong><small>{lesson.free ? 'Free preview · Included in full course' : lesson.available ? 'Included with course access' : 'Unlock the full course'}</small></div>{lesson.available ? <button className="lesson-play" onClick={() => onPlay(lesson)} aria-label={'Play ' + lesson.title}><Play size={15} fill="currentColor" /></button> : <span className="lesson-lock"><LockKeyhole size={15} /></span>}</div>)}{!course.lessons.length && <div className="lesson-empty"><Video size={22} /><span>Lessons are being prepared.</span></div>}</div>
    {hasLocked && <form className="redeem-form" onSubmit={event => void redeem(event)}><label htmlFor="course-code">Have a course code?</label><div><input id="course-code" value={code} onChange={event => setCode(event.target.value)} placeholder="Enter code" autoCapitalize="characters" /><button className="button button-red" disabled={busy}>{busy ? 'Checking…' : 'Unlock full course'} <KeyRound size={15} /></button></div>{!user && <small>Sign in or create a free account before using your code.</small>}{error && <p className="form-error">{error}</p>}</form>}
    <p className="course-privacy-note"><ShieldCheck size={15} /> Each code is single-use and unlocks the full course for one account.</p>
  </div></div>
}

function ProfileDialog({ user, courses, onClose, onSignOut, onOpenCourse, onDelete, onExport }: { user: User; courses: PublicCourse[]; onClose: () => void; onSignOut: () => void; onOpenCourse: (id: string) => void; onDelete: () => Promise<void>; onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  async function erase() { if (!window.confirm('Delete this account and remove its profile data? Used course codes stay used.')) return; setBusy(true); try { await onDelete() } finally { setBusy(false) } }
  return <div className="overlay" role="dialog" aria-modal="true" aria-label="Your profile" onClick={onClose}><div className="dialog profile-dialog" onClick={event => event.stopPropagation()}><button className="dialog-close" onClick={onClose} aria-label="Close"><X size={18} /></button><span className="dialog-eyebrow">YOUR LEARNING SPACE</span><h2>Hello, <em>{user.name.split(' ')[0]}.</em></h2><div className="profile-summary"><span className="profile-avatar-large">{user.name.slice(0, 1).toUpperCase()}</span><div><strong>{user.name}</strong><small>{user.email} · Age {user.age}</small></div></div><div className="profile-section-title"><div><span className="form-kicker">PRIVATE TO YOUR PROFILE</span><h3>My lessons</h3></div><span className="profile-count">{String(courses.length).padStart(2, '0')}</span></div>
    {courses.length ? <div className="profile-course-list">{courses.map(course => <button key={course.id} onClick={() => onOpenCourse(course.id)}><span className="profile-course-symbol"><BookOpen size={17} /></span><span><strong>{course.title}</strong><small>{categories.find(item => item.id === course.category)?.title} · {course.lessonCount} lessons</small></span><ArrowRight size={16} /></button>)}</div> : <div className="profile-empty"><ClipboardList size={20} /><span>Your unlocked courses will be kept here.</span></div>}
    <div className="profile-actions"><button onClick={() => void onExport()}><Download size={15} /> Export my data</button><button className="danger-text" disabled={busy} onClick={() => void erase()}><Trash2 size={15} /> {busy ? 'Deleting…' : 'Delete account'}</button></div><button className="signout-button" onClick={onSignOut}><LogOut size={15} /> Sign out</button>
  </div></div>
}

function SettingsDialog({ tab, setTab, theme, setTheme, user, onClose, onSignIn, onDelete, onExport }: { tab: SettingsTab; setTab: (tab: SettingsTab) => void; theme: 'light' | 'dark'; setTheme: (theme: 'light' | 'dark') => void; user: User | null; onClose: () => void; onSignIn: () => void; onDelete: () => Promise<void>; onExport: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  async function erase() { if (!window.confirm('Delete this account and remove its profile data? Used course codes stay used.')) return; setBusy(true); try { await onDelete() } finally { setBusy(false) } }
  const tabs: { id: SettingsTab; title: string; icon: ReactNode }[] = [{ id: 'look', title: 'Appearance', icon: <Palette size={16} /> }, { id: 'privacy', title: 'Privacy', icon: <ShieldCheck size={16} /> }, { id: 'data', title: 'Your data', icon: <ClipboardList size={16} /> }, { id: 'permissions', title: 'Permissions', icon: <LockKeyhole size={16} /> }]
  return <div className="overlay" role="dialog" aria-modal="true" aria-label="Settings" onClick={onClose}><div className="dialog settings-dialog" onClick={event => event.stopPropagation()}><button className="dialog-close" onClick={onClose} aria-label="Close"><X size={18} /></button><span className="dialog-eyebrow">A FEW THINGS, YOUR WAY</span><h2>Settings & <em>privacy.</em></h2><div className="settings-layout"><nav className="settings-nav">{tabs.map(item => <button key={item.id} className={tab === item.id ? 'settings-current' : ''} onClick={() => setTab(item.id)}>{item.icon}<span>{item.title}</span></button>)}</nav><div className="settings-content">
    {tab === 'look' && <><span className="form-kicker">MAKE YOURSELF COMFORTABLE</span><h3>Choose a feel.</h3><p>Pick the color setting that feels easy on your eyes. Your choice stays on this device.</p><div className="theme-choice"><button className={theme === 'light' ? 'theme-selected' : ''} onClick={() => setTheme('light')}><Sun size={18} /><span>Soft light</span>{theme === 'light' && <Check size={16} />}</button><button className={theme === 'dark' ? 'theme-selected' : ''} onClick={() => setTheme('dark')}><Moon size={18} /><span>Deep red night</span>{theme === 'dark' && <Check size={16} />}</button></div></>}
    {tab === 'privacy' && <><span className="form-kicker">PLAIN-LANGUAGE PRIVACY NOTICE</span><h3>What this site handles.</h3><div className="policy-copy"><p>We use your name and email to create and protect your account. Your password is stored as a one-way hash. We store your age in years and, when a learner is under 18, a parent or guardian email and confirmation.</p><p>We use course access records to show lessons you can watch. Single-use codes are stored as hashes after creation, and a used code remains marked as used.</p><p>Uploaded thumbnails are public course artwork. MP4 lessons are kept separately and delivered through an access check. Streaming controls are not DRM and cannot prevent all copying or screen capture.</p><p>You can export or delete your student profile. Deleting a profile does not restore a code that was already used.</p><p className="policy-caveat">This starter text is not legal advice or a promise of compliance. Applicable law depends on where the teacher, students, and service operate. Have a local lawyer review privacy, children’s consent, retention, and hosting before accepting real learners.</p><a href="https://www.modee.gov.jo/EN/List/The_law_regulations_and_instructions" target="_blank" rel="noreferrer">Jordan Ministry of Digital Economy: privacy law materials <ArrowRight size={13} /></a></div></>}
    {tab === 'data' && <><span className="form-kicker">YOUR PROFILE, YOUR CHOICE</span><h3>Account data.</h3><p>{user ? 'Your profile stores your name, email, age, consent timestamp, and course access. A parent or guardian email is stored when required for sign-up.' : 'Create an account to use the export and deletion controls for your profile.'}</p><div className="settings-actions">{user && <><button className="button button-outline" onClick={() => void onExport()}><Download size={15} /> Export my data</button>{user.role === 'student' && <button className="button button-danger" disabled={busy} onClick={() => void erase()}><Trash2 size={15} /> Delete my account</button>}</>}{!user && <button className="button button-red" onClick={onSignIn}>Sign in to manage data <ArrowRight size={15} /></button>}</div></>}
    {tab === 'permissions' && <><span className="form-kicker">DEVICE ACCESS</span><h3>Only what the site needs.</h3><p>The site does not request your camera, microphone, contacts, or location. It uses an essential sign-in cookie and remembers your display theme in this browser.</p><div className="permission-lines"><p><Check size={15} /><span><strong>Camera and microphone</strong><small>Not requested</small></span></p><p><Check size={15} /><span><strong>Location and contacts</strong><small>Not requested</small></span></p><p><Check size={15} /><span><strong>Course video</strong><small>Played in the Langua Player after access checks</small></span></p></div><div className="policy-caveat">Screen capture controls depend on the device and operating system. This site cannot make the player vanish reliably when recording begins.</div></>}
  </div></div></div></div>
}

function downloadFile(name: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type })); const link = document.createElement('a')
  link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url)
}

export default App
