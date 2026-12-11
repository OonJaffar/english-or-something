import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { createHash, createHmac, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdir, open, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { clearSessionCookie, readSession, setSessionCookie } from './session.js'
import type { Category, CourseRecord, CourseStore, LessonRecord, SafeUser, UserRecord } from './stores/types.js'

type AuthRequest = Request & { auth?: SafeUser }
const adminName = 'T.Suhaib nabeel'
const adminId = 'english-or-something-publisher'
const studentSchema = z.object({ name: z.string().trim().min(2).max(70), email: z.string().trim().email().max(160), password: z.string().min(8).max(120), acceptPolicy: z.literal(true), captchaToken: z.string().max(2048).optional() })
const registerFinishSchema = z.object({ ticket: z.string().min(30).max(80), age: z.number().int().min(5).max(120), guardianEmail: z.union([z.string().trim().email().max(160), z.literal('')]).optional(), guardianConfirmed: z.boolean().optional() })
const loginSchema = z.object({ identity: z.string().trim().min(2).max(160), password: z.string().min(1).max(120), captchaToken: z.string().max(2048).optional() })
const accountBanSchema = z.object({ banned: z.boolean() })
const courseSchema = z.object({ title: z.string().trim().min(3).max(100), category: z.enum(['college', 'school', 'kindergartens']), codeCount: z.coerce.number().int().min(0).max(10000).default(0), thumbnailPath: z.string().optional() })
const codeBatchSchema = z.object({ codeCount: z.coerce.number().int().min(1).max(10000) })
const lessonSchema = z.object({ title: z.string().trim().min(2).max(100), videoPath: z.string().optional() })
const signUploadSchema = z.object({ kind: z.enum(['cover', 'video']), fileName: z.string().trim().min(1).max(200), contentType: z.string().trim().min(3).max(100), size: z.coerce.number().int().min(1), courseId: z.string().uuid().optional() })

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 64).toString('hex')
}
function matchPassword(password: string, salt: string, expectedHash: string) {
  const actual = Buffer.from(hashPassword(password, salt), 'hex')
  const expected = Buffer.from(expectedHash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
function safeUser(user: UserRecord): SafeUser {
  return { id: user.id, name: user.name, email: user.email, role: 'student', age: user.age, courseIds: user.courseIds }
}
function ticketHash(value: string) {
  return createHash('sha256').update(value).digest('hex')
}
function routeParam(value: string | string[]) { return Array.isArray(value) ? value[0] || '' : value }

export function createApp(store: CourseStore) {
  const app = express()
  const adminPassword = process.env.ADMIN_PASSWORD
  if (!adminPassword) throw new Error('Set ADMIN_PASSWORD in .env or Netlify Environment Variables.')
  const sessionSecret = process.env.SESSION_SECRET || (store.driver === 'file' ? 'local-development-session-secret-change-before-deploy' : '')
  if (sessionSecret.length < 32) throw new Error('Set SESSION_SECRET to at least 32 characters for Supabase deployment.')
  const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY?.trim() || ''
  const turnstileSecretKey = process.env.TURNSTILE_SECRET_KEY?.trim() || ''
  if (Boolean(turnstileSiteKey) !== Boolean(turnstileSecretKey)) throw new Error('Set both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY, or leave both unset.')
  if (store.driver === 'supabase' && !turnstileSiteKey) throw new Error('Configure Cloudflare Turnstile keys before using Supabase storage.')
  const adminSalt = randomBytes(16)
  const adminHash = scryptSync(adminPassword, adminSalt, 64)

  async function verifyTurnstile(token: string | undefined, action: 'register' | 'login', hostname: string, remoteIp: string | undefined) {
    if (!turnstileSecretKey) return true
    if (!token) return false
    const body = new URLSearchParams({ secret: turnstileSecretKey, response: token, idempotency_key: randomUUID() })
    if (remoteIp) body.set('remoteip', remoteIp)
    try {
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(8000)
      })
      if (!response.ok) return false
      const result = await response.json() as { success?: boolean; action?: string; hostname?: string }
      return result.success === true && result.action === action && result.hostname?.toLowerCase() === hostname.toLowerCase()
    } catch { return false }
  }

  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  app.use(express.json({ limit: '100kb' }))
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.setHeader('X-Frame-Options', 'SAMEORIGIN')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    next()
  })
  const localCovers = store.localCoversPath()
  if (localCovers) app.use('/media/covers', express.static(localCovers, { fallthrough: false, maxAge: '1d', immutable: true }))

  async function sessionUser(req: Request): Promise<SafeUser | undefined> {
    const claims = readSession(req, sessionSecret)
    if (!claims) return undefined
    if (claims.role === 'admin') {
      if (claims.id !== adminId || claims.name !== adminName) return undefined
      return { id: adminId, name: adminName, email: '', role: 'admin', courseIds: [] }
    }
    const record = await store.findUserById(claims.id)
    return record && !record.bannedAt ? safeUser(record) : undefined
  }

  async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const user = await sessionUser(req)
      if (!user) return res.status(401).json({ error: 'Sign in to continue.' })
      req.auth = user
      return next()
    } catch (error) { return next(error) }
  }

  async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const user = await sessionUser(req)
      if (!user) return res.status(401).json({ error: 'Sign in to continue.' })
      if (user.role !== 'admin' || user.name !== adminName) return res.status(403).json({ error: 'Only the named publisher can manage courses.' })
      req.auth = user
      return next()
    } catch (error) { return next(error) }
  }

  function requireDesktopPlayer(req: Request, res: Response, next: NextFunction) {
    if (req.get('x-langua-player') !== 'electron') return res.status(403).json({ error: 'Open lessons in the Langua Player app.' })
    return next()
  }

  async function authRateLimit(req: Request, res: Response, next: NextFunction) {
    try {
      const key = createHmac('sha256', sessionSecret).update(req.ip || 'unknown').digest('hex')
      if (!await store.consumeAuthAttempt(key)) return res.status(429).json({ error: 'Too many attempts. Please wait a little and try again.' })
      return next()
    } catch (error) { return next(error) }
  }

  const coverUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, store.localUploadPath('cover') || ''),
      filename: (_req, file, callback) => callback(null, randomUUID() + path.extname(file.originalname).toLowerCase())
    }),
    limits: { fileSize: 8 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      const ext = path.extname(file.originalname).toLowerCase()
      const ok = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) && ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
      if (!ok) return callback(new Error('Choose a JPG, PNG, or WebP thumbnail.'))
      return callback(null, true)
    }
  })

  const videoUpload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, callback) => callback(null, store.localUploadPath('video') || ''),
      filename: (_req, _file, callback) => callback(null, randomUUID() + '.mp4')
    }),
    limits: { fileSize: 1024 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, callback) => {
      const ok = path.extname(file.originalname).toLowerCase() === '.mp4' && ['video/mp4', 'application/octet-stream'].includes(file.mimetype)
      if (!ok) return callback(new Error('Choose an MP4 video.'))
      return callback(null, true)
    }
  })

  const localCoverUpload = store.driver === 'file' ? coverUpload.single('thumbnail') : (_req: Request, _res: Response, next: NextFunction) => next()
  const localVideoUpload = store.driver === 'file' ? videoUpload.single('file') : (_req: Request, _res: Response, next: NextFunction) => next()

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'english-or-something', storage: store.driver }))
  app.get('/api/runtime', (_req, res) => res.json({ storage: store.driver, turnstileSiteKey: turnstileSiteKey || null }))
  app.get('/api/me', async (req, res, next) => {
    try { res.json({ user: await sessionUser(req) || null }) } catch (error) { next(error) }
  })

  app.post('/api/auth/register/start', authRateLimit, async (req, res, next) => {
    const parsed = studentSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Add your name, a valid email, a password of at least 8 characters, and accept the privacy notice.' })
    if (!await verifyTurnstile(parsed.data.captchaToken, 'register', req.hostname, req.ip)) return res.status(400).json({ error: 'Complete the verification and try again.' })
    try {
      const name = parsed.data.name.replace(/\s+/g, ' ')
      if (name.toLocaleLowerCase() === adminName.toLocaleLowerCase()) return res.status(409).json({ error: 'That profile name is reserved.' })
      const email = parsed.data.email.toLowerCase()
      if (await store.findUserByEmail(email)) return res.status(409).json({ error: 'An account with that email already exists.' })
      const salt = randomBytes(16).toString('hex')
      const pending = {
        name, email, salt, passwordHash: hashPassword(parsed.data.password, salt),
        createdAt: new Date().toISOString(), policyAcceptedAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString()
      }
      const ticket = randomBytes(32).toString('base64url')
      await store.savePendingRegistration(ticketHash(ticket), pending)
      return res.json({ ticket })
    } catch (error) { return next(error) }
  })

  app.post('/api/auth/register/finish', authRateLimit, async (req, res, next) => {
    const parsed = registerFinishSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Add your age. If you are under 18, a parent or guardian must confirm and provide an email.' })
    if (parsed.data.age < 18 && (!parsed.data.guardianConfirmed || !parsed.data.guardianEmail)) return res.status(400).json({ error: 'A parent or guardian must complete this step for anyone under 18.' })
    try {
      const pending = await store.takePendingRegistration(ticketHash(parsed.data.ticket))
      if (!pending || Date.parse(pending.expiresAt) <= Date.now()) return res.status(400).json({ error: 'That sign-up expired. Start again.' })
      if (await store.findUserByEmail(pending.email)) return res.status(409).json({ error: 'An account with that email already exists.' })
      const record: UserRecord = {
        id: randomUUID(), name: pending.name, email: pending.email, role: 'student', age: parsed.data.age,
        salt: pending.salt, passwordHash: pending.passwordHash, courseIds: [], createdAt: pending.createdAt,
        policyAcceptedAt: pending.policyAcceptedAt,
        guardianEmail: parsed.data.age < 18 ? parsed.data.guardianEmail?.toLowerCase() : undefined
      }
      await store.createUser(record)
      const user = safeUser(record)
      setSessionCookie(res, user, sessionSecret)
      return res.status(201).json({ user })
    } catch (error) { return next(error) }
  })

  app.post('/api/auth/login', authRateLimit, async (req, res, next) => {
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Enter your profile name or email and password.' })
    if (!await verifyTurnstile(parsed.data.captchaToken, 'login', req.hostname, req.ip)) return res.status(400).json({ error: 'Complete the verification and try again.' })
    try {
      const identity = parsed.data.identity.trim().toLowerCase()
      if (identity === adminName.toLowerCase()) {
        const actual = scryptSync(parsed.data.password, adminSalt, 64)
        if (actual.length !== adminHash.length || !timingSafeEqual(actual, adminHash)) return res.status(401).json({ error: 'The profile name or password is not correct.' })
        const user: SafeUser = { id: adminId, name: adminName, email: '', role: 'admin', courseIds: [] }
        setSessionCookie(res, user, sessionSecret)
        return res.json({ user })
      }
      const record = await store.findUserByEmail(identity)
      if (!record || !matchPassword(parsed.data.password, record.salt, record.passwordHash)) return res.status(401).json({ error: 'The profile name or password is not correct.' })
      if (record.bannedAt) return res.status(403).json({ error: 'This account is suspended. Contact the publisher for help.' })
      const user = safeUser(record)
      setSessionCookie(res, user, sessionSecret)
      return res.json({ user })
    } catch (error) { return next(error) }
  })

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res)
    res.json({ ok: true })
  })

  app.get('/api/admin/accounts', requireAdmin, async (_req, res, next) => {
    try { return res.json(await store.listManagedAccounts()) } catch (error) { return next(error) }
  })

  app.post('/api/admin/accounts/:id/ban', requireAdmin, async (req, res, next) => {
    const id = z.string().uuid().safeParse(routeParam(req.params.id))
    const parsed = accountBanSchema.safeParse(req.body)
    if (!id.success || !parsed.success) return res.status(400).json({ error: 'Choose a valid student account action.' })
    try {
      const updated = await store.setUserBanned(id.data, parsed.data.banned)
      if (!updated) return res.status(404).json({ error: 'Student account not found.' })
      return res.json({ ok: true })
    } catch (error) { return next(error) }
  })

  app.delete('/api/admin/accounts/:id', requireAdmin, async (req, res, next) => {
    const id = z.string().uuid().safeParse(routeParam(req.params.id))
    if (!id.success) return res.status(400).json({ error: 'Choose a valid student account.' })
    try {
      if (!await store.findUserById(id.data)) return res.status(404).json({ error: 'Student account not found.' })
      await store.deleteUser(id.data)
      return res.json({ ok: true })
    } catch (error) { return next(error) }
  })

  app.get('/api/courses', async (_req, res, next) => {
    try {
      const courses = await store.listCourses()
      res.json(courses.map(course => ({ id: course.id, title: course.title, category: course.category, thumbnail: store.publicCoverUrl(course.thumbnailPath), lessonCount: course.lessons.length })))
    } catch (error) { next(error) }
  })

  app.get('/api/courses/:id', async (req, res, next) => {
    try {
      const course = await store.findCourse(routeParam(routeParam(req.params.id)))
      if (!course) return res.status(404).json({ error: 'Course not found.' })
      const user = await sessionUser(req)
      const entitled = user?.role === 'admin' || Boolean(user?.courseIds?.includes(course.id))
      return res.json({
        id: course.id, title: course.title, category: course.category, thumbnail: store.publicCoverUrl(course.thumbnailPath),
        lessons: course.lessons.map((lesson, index) => ({
          id: lesson.id, title: lesson.title, number: index + 1, free: index < 2,
          available: index < 2 || entitled, videoUrl: index < 2 || entitled ? '/api/media/' + lesson.id : null
        }))
      })
    } catch (error) { return next(error) }
  })

  app.post('/api/courses/:id/redeem', requireAuth, async (req: AuthRequest, res, next) => {
    if (req.auth?.role !== 'student') return res.status(403).json({ error: 'Course codes are for student accounts.' })
    const parsed = z.object({ code: z.string().trim().min(4).max(40) }).safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Enter your course code.' })
    try {
      const result = await store.redeemCode(ticketHash(parsed.data.code.toUpperCase()), routeParam(req.params.id), req.auth.id)
      if (result === 'invalid') return res.status(400).json({ error: 'That code is not valid for this course.' })
      if (result === 'used') return res.status(409).json({ error: 'That code has already been used.' })
      if (result === 'already') return res.status(409).json({ error: 'This account already has access to the course.' })
      const user = await store.findUserById(req.auth.id)
      return res.json({ ok: true, user: user ? safeUser(user) : null })
    } catch (error) { return next(error) }
  })

  app.get('/api/media/:lessonId', requireDesktopPlayer, requireAuth, async (req, res, next) => {
    try {
      const courses = await store.listCourses()
      let selected: { course: CourseRecord; lesson: LessonRecord; index: number } | undefined
      for (const course of courses) {
        const index = course.lessons.findIndex(item => item.id === routeParam(routeParam(req.params.lessonId)))
        if (index >= 0) { selected = { course, lesson: course.lessons[index], index }; break }
      }
      if (!selected) return res.status(404).json({ error: 'Lesson not found.' })
      const user = await sessionUser(req)
      const allowed = selected.index < 2 || user?.role === 'admin' || Boolean(user?.courseIds?.includes(selected.course.id))
      if (!allowed) return res.status(403).json({ error: 'Enter a course code to unlock this course.' })
      if (store.driver === 'supabase') {
        const url = await store.videoUrl(selected.lesson.videoPath)
        if (!url) return res.status(404).json({ error: 'Video not found.' })
        return res.redirect(302, url)
      }
      const target = store.localVideoFile(selected.lesson.videoPath)
      if (!target) return res.status(404).json({ error: 'Video not found.' })
      const info = await stat(target)
      const range = req.headers.range
      res.setHeader('Content-Type', 'video/mp4')
      res.setHeader('Accept-Ranges', 'bytes')
      res.setHeader('Cache-Control', 'private, no-store')
      res.setHeader('Content-Disposition', 'inline')
      if (!range) {
        res.setHeader('Content-Length', info.size)
        return createReadStream(target).on('error', next).pipe(res)
      }
      const match = /^bytes=(\d*)-(\d*)$/.exec(range)
      if (!match) { res.status(416).setHeader('Content-Range', 'bytes */' + info.size).end(); return }
      const start = match[1] ? Number(match[1]) : Math.max(0, info.size - Number(match[2] || 0))
      const end = match[1] ? Math.min(Number(match[2] || info.size - 1), info.size - 1) : info.size - 1
      if (start >= info.size || end < start) { res.status(416).setHeader('Content-Range', 'bytes */' + info.size).end(); return }
      res.status(206)
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + info.size)
      res.setHeader('Content-Length', end - start + 1)
      return createReadStream(target, { start, end }).on('error', next).pipe(res)
    } catch (error) { return next(error) }
  })

  app.post('/api/admin/uploads/sign', requireAdmin, async (req: AuthRequest, res, next) => {
    const parsed = signUploadSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Choose a valid image or MP4 file.' })
    if (store.driver === 'file') return res.json({ mode: 'file' })
    try {
      const { kind, fileName, contentType, size, courseId } = parsed.data
      const extension = path.extname(fileName).toLowerCase()
      if (kind === 'cover') {
        if (size > 8 * 1024 * 1024 || !['.jpg', '.jpeg', '.png', '.webp'].includes(extension) || !['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) return res.status(400).json({ error: 'Choose a JPG, PNG, or WebP thumbnail under 8 MB.' })
      } else {
        if (size > 1024 * 1024 * 1024 || extension !== '.mp4' || contentType !== 'video/mp4' || !courseId) return res.status(400).json({ error: 'Choose an MP4 video under 1 GB for an existing course.' })
        if (!await store.findCourse(courseId)) return res.status(404).json({ error: 'Course not found.' })
      }
      const objectPath = kind === 'cover' ? 'covers/' + randomUUID() + extension : 'lessons/' + courseId + '/' + randomUUID() + '.mp4'
      return res.json({ mode: 'supabase', ...(await store.uploadTicket(kind, objectPath, contentType)) })
    } catch (error) { return next(error) }
  })

  app.post('/api/admin/courses', requireAdmin, localCoverUpload, async (req: AuthRequest, res, next) => {
    const parsed = courseSchema.safeParse(req.body)
    if (!parsed.success) {
      if ((req as Request & { file?: Express.Multer.File }).file) await unlink((req as Request & { file?: Express.Multer.File }).file!.path).catch(() => undefined)
      return res.status(400).json({ error: 'Add a title, learning area, thumbnail, and a code count from 0 to 10,000.' })
    }
    const file = (req as Request & { file?: Express.Multer.File }).file
    try {
      let thumbnailPath = ''
      if (store.driver === 'file') {
        if (!file) return res.status(400).json({ error: 'Choose a course thumbnail.' })
        const header = Buffer.alloc(12)
        const handle = await open(file.path, 'r')
        await handle.read(header, 0, 12, 0)
        await handle.close()
        const jpeg = header[0] === 0xff && header[1] === 0xd8
        const png = header.toString('hex', 0, 8) === '89504e470d0a1a0a'
        const webp = header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WEBP'
        if (!jpeg && !png && !webp) { await unlink(file.path).catch(() => undefined); return res.status(400).json({ error: 'The thumbnail file could not be read.' }) }
        thumbnailPath = 'covers/' + path.basename(file.filename)
      } else {
        thumbnailPath = parsed.data.thumbnailPath || ''
        if (!thumbnailPath.startsWith('covers/') || !await store.objectExists('cover', thumbnailPath)) return res.status(400).json({ error: 'Upload the course thumbnail before creating the course.' })
      }
      const course: CourseRecord = { id: randomUUID(), title: parsed.data.title, category: parsed.data.category as Category, thumbnailPath, lessons: [], createdAt: new Date().toISOString() }
      const plainCodes = Array.from({ length: parsed.data.codeCount }, () => randomBytes(6).toString('hex').toUpperCase())
      const codes = plainCodes.map(code => ({ hash: ticketHash(code), courseId: course.id, usedBy: null, usedAt: null, createdAt: new Date().toISOString() }))
      await store.createCourse(course, codes)
      return res.status(201).json({ course: { id: course.id, title: course.title, category: course.category, thumbnail: store.publicCoverUrl(course.thumbnailPath), lessonCount: 0 }, codes: plainCodes })
    } catch (error) {
      if (file) await unlink(file.path).catch(() => undefined)
      return next(error)
    }
  })

  app.post('/api/admin/courses/:id/codes', requireAdmin, async (req: AuthRequest, res, next) => {
    const parsed = codeBatchSchema.safeParse(req.body)
    if (!parsed.success) return res.status(400).json({ error: 'Choose a code batch size from 1 to 10,000.' })
    try {
      const courseId = routeParam(req.params.id)
      const course = await store.findCourse(courseId)
      if (!course) return res.status(404).json({ error: 'Course not found.' })
      const now = new Date().toISOString()
      const plainCodes = Array.from({ length: parsed.data.codeCount }, () => randomBytes(6).toString('hex').toUpperCase())
      const codes = plainCodes.map(code => ({ hash: ticketHash(code), courseId, usedBy: null, usedAt: null, createdAt: now }))
      if (!await store.addCodes(courseId, codes)) return res.status(404).json({ error: 'Course not found.' })
      return res.status(201).json({ course: { id: course.id, title: course.title }, codes: plainCodes })
    } catch (error) { return next(error) }
  })

  app.delete('/api/admin/courses/:id', requireAdmin, async (req: AuthRequest, res, next) => {
    try {
      const deleted = await store.deleteCourse(routeParam(req.params.id))
      if (!deleted) return res.status(404).json({ error: 'Course not found.' })
      return res.json({ ok: true })
    } catch (error) { return next(error) }
  })

  app.post('/api/admin/courses/:id/lessons', requireAdmin, localVideoUpload, async (req: AuthRequest, res, next) => {
    const parsed = lessonSchema.safeParse(req.body)
    if (!parsed.success) {
      const file = (req as Request & { file?: Express.Multer.File }).file
      if (file) await unlink(file.path).catch(() => undefined)
      return res.status(400).json({ error: 'Add a lesson title and MP4 file.' })
    }
    const file = (req as Request & { file?: Express.Multer.File }).file
    try {
      const course = await store.findCourse(routeParam(req.params.id))
      if (!course) { if (file) await unlink(file.path).catch(() => undefined); return res.status(404).json({ error: 'Course not found.' }) }
      let videoPath = ''
      if (store.driver === 'file') {
        if (!file) return res.status(400).json({ error: 'Choose an MP4 video.' })
        const handle = await open(file.path, 'r')
        const header = Buffer.alloc(12)
        await handle.read(header, 0, 12, 0)
        await handle.close()
        if (header.toString('ascii', 4, 8) !== 'ftyp') { await unlink(file.path).catch(() => undefined); return res.status(400).json({ error: 'That file does not look like an MP4.' }) }
        videoPath = 'videos/' + path.basename(file.filename)
      } else {
        videoPath = parsed.data.videoPath || ''
        if (!videoPath.startsWith('lessons/' + course.id + '/') || !await store.objectExists('video', videoPath)) return res.status(400).json({ error: 'Upload the MP4 before adding the lesson.' })
      }
      const lesson: LessonRecord = { id: randomUUID(), title: parsed.data.title, videoPath, createdAt: new Date().toISOString(), position: course.lessons.length + 1 }
      if (!await store.addLesson(course.id, lesson)) return res.status(404).json({ error: 'Course not found.' })
      return res.status(201).json({ ok: true, courseId: course.id })
    } catch (error) {
      if (file) await unlink(file.path).catch(() => undefined)
      return next(error)
    }
  })

  app.get('/api/account/export', requireAuth, async (req: AuthRequest, res, next) => {
    try {
      if (req.auth?.role === 'admin') return res.json({ profile: req.auth, courses: [] })
      const data = await store.exportUsersCourses(req.auth!.id)
      return res.json({
        profile: data.profile ? { name: data.profile.name, email: data.profile.email, age: data.profile.age, createdAt: data.profile.createdAt, policyAcceptedAt: data.profile.policyAcceptedAt } : null,
        unlockedCourses: data.courses.map(course => ({ title: course.title, category: course.category })),
        guardianEmail: data.profile?.guardianEmail || null
      })
    } catch (error) { return next(error) }
  })

  app.delete('/api/account', requireAuth, async (req: AuthRequest, res, next) => {
    if (req.auth?.role === 'admin') return res.status(403).json({ error: 'The publisher profile cannot be deleted here.' })
    try {
      await store.deleteUser(req.auth!.id)
      clearSessionCookie(res)
      return res.json({ ok: true })
    } catch (error) { return next(error) }
  })

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof error === 'object' && error && 'code' in error && (error as { code: string }).code === 'LIMIT_FILE_SIZE' ? 413 : 500
    if (status === 413) return res.status(413).json({ error: 'That file is larger than the upload limit.' })
    if (error instanceof multer.MulterError) return res.status(400).json({ error: error.message })
    if (error && typeof error === 'object' && 'message' in error && String((error as { message: unknown }).message).startsWith('Choose')) return res.status(400).json({ error: String((error as { message: unknown }).message) })
    if (error && typeof error === 'object' && 'message' in error && String((error as { message: unknown }).message).includes('already exists')) return res.status(409).json({ error: String((error as { message: unknown }).message) })
    console.error(error)
    return res.status(500).json({ error: 'Something went wrong. Please try again.' })
  })

  return app
}
