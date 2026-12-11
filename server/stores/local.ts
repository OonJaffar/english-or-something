import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CourseCode, CourseRecord, CourseStore, LessonRecord, PendingRegistration, UserRecord } from './types.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const dataPath = path.join(root, 'data')
const uploadPath = path.join(root, 'uploads')
const coversPath = path.join(uploadPath, 'covers')
const videosPath = path.join(uploadPath, 'videos')
let redemptionQueue: Promise<unknown> = Promise.resolve()
const attempts = new Map<string, { startedAt: number; count: number }>()

async function readData<T>(file: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path.join(dataPath, file), 'utf8')) as T }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback; throw error }
}

async function writeData<T>(file: string, value: T) {
  const target = path.join(dataPath, file)
  const temp = target + '.' + randomUUID() + '.tmp'
  await writeFile(temp, JSON.stringify(value, null, 2), 'utf8')
  await rename(temp, target)
}

function safePath(base: string, value: string) {
  const target = path.resolve(base, value)
  return target === base || target.startsWith(base + path.sep) ? target : null
}

export async function createLocalStore(): Promise<CourseStore> {
  await Promise.all([mkdir(dataPath, { recursive: true }), mkdir(coversPath, { recursive: true }), mkdir(videosPath, { recursive: true })])
  const store: CourseStore = {
    driver: 'file',
    localCoversPath: () => coversPath,
    localUploadPath: kind => kind === 'cover' ? coversPath : videosPath,
    localVideoFile: videoPath => {
      if (!videoPath.startsWith('videos/')) return null
      return safePath(uploadPath, videoPath)
    },
    publicCoverUrl: value => '/media/covers/' + path.basename(value),
    uploadTicket: async () => { throw new Error('Signed uploads are only enabled with Supabase storage.') },
    objectExists: async (kind, value) => {
      const base = kind === 'cover' ? coversPath : videosPath
      const relative = kind === 'cover' ? path.basename(value) : value.replace(/^videos\//, '')
      const target = safePath(base, relative)
      if (!target) return false
      try { return (await stat(target)).isFile() } catch { return false }
    },
    videoUrl: async () => null,
    findUserByEmail: async email => (await readData<UserRecord[]>('users.json', [])).find(user => user.email === email.toLowerCase()) || null,
    findUserById: async id => (await readData<UserRecord[]>('users.json', [])).find(user => user.id === id) || null,
    listManagedAccounts: async () => (await readData<UserRecord[]>('users.json', [])).map(user => ({
      id: user.id, name: user.name, email: user.email, age: user.age,
      createdAt: user.createdAt, bannedAt: user.bannedAt || null
    })).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    setUserBanned: async (id, banned) => {
      const users = await readData<UserRecord[]>('users.json', [])
      const user = users.find(item => item.id === id)
      if (!user) return false
      user.bannedAt = banned ? new Date().toISOString() : undefined
      await writeData('users.json', users)
      return true
    },
    createUser: async user => {
      const users = await readData<UserRecord[]>('users.json', [])
      if (users.some(item => item.email === user.email)) throw new Error('An account with that email already exists.')
      users.push(user)
      await writeData('users.json', users)
    },
    deleteUser: async id => {
      const users = await readData<UserRecord[]>('users.json', [])
      await writeData('users.json', users.filter(user => user.id !== id))
    },
    savePendingRegistration: async (hash, pending) => {
      const records = await readData<Array<{ ticketHash: string; pending: PendingRegistration }>>('pending-registrations.json', [])
      const now = Date.now()
      const live = records.filter(item => Date.parse(item.pending.expiresAt) > now)
      if (live.some(item => item.pending.email === pending.email)) throw new Error('An account with that email is already being created.')
      live.push({ ticketHash: hash, pending })
      await writeData('pending-registrations.json', live)
    },
    takePendingRegistration: async hash => {
      const records = await readData<Array<{ ticketHash: string; pending: PendingRegistration }>>('pending-registrations.json', [])
      const index = records.findIndex(item => item.ticketHash === hash && Date.parse(item.pending.expiresAt) > Date.now())
      const result = index >= 0 ? records[index].pending : null
      await writeData('pending-registrations.json', records.filter(item => item.ticketHash !== hash))
      return result
    },
    consumeAuthAttempt: async hash => {
      const now = Date.now()
      const existing = attempts.get(hash)
      if (!existing || now - existing.startedAt >= 15 * 60 * 1000) { attempts.set(hash, { startedAt: now, count: 1 }); return true }
      existing.count += 1
      attempts.set(hash, existing)
      return existing.count <= 12
    },
    listCourses: async () => readData<CourseRecord[]>('courses.json', []),
    findCourse: async id => (await readData<CourseRecord[]>('courses.json', [])).find(course => course.id === id) || null,
    createCourse: async (course, codes) => {
      const courses = await readData<CourseRecord[]>('courses.json', [])
      courses.push(course)
      await writeData('courses.json', courses)
      const allCodes = await readData<CourseCode[]>('course-codes.json', [])
      await writeData('course-codes.json', allCodes.concat(codes))
    },
    addCodes: async (courseId, codes) => {
      const courses = await readData<CourseRecord[]>('courses.json', [])
      if (!courses.some(course => course.id === courseId)) return false
      const allCodes = await readData<CourseCode[]>('course-codes.json', [])
      await writeData('course-codes.json', allCodes.concat(codes))
      return true
    },
    deleteCourse: async id => {
      const courses = await readData<CourseRecord[]>('courses.json', [])
      const course = courses.find(item => item.id === id)
      if (!course) return false
      await writeData('courses.json', courses.filter(item => item.id !== id))
      const codes = await readData<CourseCode[]>('course-codes.json', [])
      await writeData('course-codes.json', codes.filter(item => item.courseId !== id))
      const users = await readData<UserRecord[]>('users.json', [])
      await writeData('users.json', users.map(user => ({ ...user, courseIds: user.courseIds.filter(courseId => courseId !== id) })))
      const coverFile = safePath(coversPath, path.basename(course.thumbnailPath))
      const videoFiles = course.lessons.map(lesson => store.localVideoFile(lesson.videoPath)).filter((file): file is string => Boolean(file))
      await Promise.all([coverFile, ...videoFiles].filter((file): file is string => Boolean(file)).map(async file => {
        try { await unlink(file) } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Could not remove deleted course media.', error) }
      }))
      return true
    },
    addLesson: async (courseId, lesson) => {
      const courses = await readData<CourseRecord[]>('courses.json', [])
      const course = courses.find(item => item.id === courseId)
      if (!course) return false
      course.lessons.push(lesson)
      await writeData('courses.json', courses)
      return true
    },
    redeemCode: async (codeHash, courseId, userId) => {
      const job = redemptionQueue.then(async () => {
        const users = await readData<UserRecord[]>('users.json', [])
        const user = users.find(item => item.id === userId)
        if (!user) return 'invalid' as const
        if (user.courseIds.includes(courseId)) return 'already' as const
        const codes = await readData<CourseCode[]>('course-codes.json', [])
        const code = codes.find(item => item.hash === codeHash && item.courseId === courseId)
        if (!code) return 'invalid' as const
        if (code.usedBy) return 'used' as const
        code.usedBy = userId
        code.usedAt = new Date().toISOString()
        user.courseIds.push(courseId)
        await writeData('course-codes.json', codes)
        await writeData('users.json', users)
        return 'unlocked' as const
      })
      redemptionQueue = job.then(() => undefined, () => undefined)
      return job
    },
    listUnlockedCourses: async userId => {
      const users = await readData<UserRecord[]>('users.json', [])
      const user = users.find(item => item.id === userId)
      const courses = await readData<CourseRecord[]>('courses.json', [])
      return courses.filter(course => user?.courseIds.includes(course.id))
    },
    exportUsersCourses: async userId => {
      const user = await store.findUserById(userId)
      return { profile: user, courses: user ? await store.listUnlockedCourses(userId) : [] }
    }
  }
  return store
}
