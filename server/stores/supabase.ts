import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { CourseCode, CourseRecord, CourseStore, LessonRecord, PendingRegistration, UserRecord } from './types.js'

const coversBucket = 'course-covers'
const videosBucket = 'lesson-videos'

function check<T>(data: T, error: { message?: string } | null): T {
  if (error) throw new Error(error.message || 'Supabase request failed.')
  return data
}

function mapUser(row: any, courseIds: string[] = []): UserRecord {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: 'student',
    age: row.age,
    courseIds,
    salt: row.password_salt,
    passwordHash: row.password_hash,
    createdAt: row.created_at,
    guardianEmail: row.guardian_email || undefined,
    policyAcceptedAt: row.policy_accepted_at,
    bannedAt: row.banned_at || undefined
  }
}

function mapCourse(row: any, lessons: LessonRecord[] = []): CourseRecord {
  return { id: row.id, title: row.title, category: row.category, thumbnailPath: row.thumbnail_path, lessons, createdAt: row.created_at }
}

function mapLesson(row: any): LessonRecord {
  return { id: row.id, title: row.title, videoPath: row.video_path, createdAt: row.created_at, position: row.position }
}

export function createSupabaseStore(): CourseStore {
  const url = process.env.SUPABASE_URL
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY
  if (!url || !secret || !publishableKey) throw new Error('Supabase storage requires SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_PUBLISHABLE_KEY.')
  const client: SupabaseClient = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } })

  async function courseRows(ids?: string[]): Promise<CourseRecord[]> {
    let query = client.from('courses').select('id,title,category,thumbnail_path,created_at').order('created_at', { ascending: false })
    if (ids) {
      if (!ids.length) return []
      query = query.in('id', ids)
    }
    const courseResult = await query
    const rows = check(courseResult.data || [], courseResult.error) as any[]
    if (!rows.length) return []
    const lessonResult = await client.from('course_lessons').select('id,course_id,title,video_path,created_at,position').in('course_id', rows.map(row => row.id)).order('position', { ascending: true })
    const lessonRows = check(lessonResult.data || [], lessonResult.error) as any[]
    const grouped = new Map<string, LessonRecord[]>()
    for (const row of lessonRows) grouped.set(row.course_id, [...(grouped.get(row.course_id) || []), mapLesson(row)])
    return rows.map(row => mapCourse(row, grouped.get(row.id) || []))
  }

  const store: CourseStore = {
    driver: 'supabase',
    localCoversPath: () => null,
    localUploadPath: () => null,
    localVideoFile: () => null,
    publicCoverUrl: path => client.storage.from(coversBucket).getPublicUrl(path).data.publicUrl,
    uploadTicket: async (kind, path, contentType) => {
      const bucket = kind === 'cover' ? coversBucket : videosBucket
      const response = await client.storage.from(bucket).createSignedUploadUrl(path, { upsert: false })
      const data = check(response.data, response.error)
      if (!data) throw new Error('Supabase did not create an upload token.')
      const configuredEndpoint = process.env.SUPABASE_STORAGE_TUS_ENDPOINT
      const storageOrigin = new URL(url).origin.replace(/\.supabase\.co$/i, '.storage.supabase.co')
      return { bucket, path, token: data.token, endpoint: (configuredEndpoint || storageOrigin) + '/storage/v1/upload/resumable', publishableKey } as { bucket: string; path: string; token: string; endpoint: string; publishableKey: string }
    },
    objectExists: async (kind, objectPath) => {
      const bucket = kind === 'cover' ? coversBucket : videosBucket
      const split = objectPath.lastIndexOf('/')
      const folder = split >= 0 ? objectPath.slice(0, split) : ''
      const fileName = split >= 0 ? objectPath.slice(split + 1) : objectPath
      const response = await client.storage.from(bucket).list(folder, { limit: 100, search: fileName })
      const items = check(response.data || [], response.error) as Array<{ name: string }>
      return items.some(item => item.name === fileName)
    },
    videoUrl: async objectPath => {
      const response = await client.storage.from(videosBucket).createSignedUrl(objectPath, 7200)
      return check(response.data?.signedUrl || null, response.error)
    },
    findUserByEmail: async email => {
      const response = await client.from('student_accounts').select('*').eq('email', email.toLowerCase()).maybeSingle()
      const row = check(response.data, response.error) as any
      return row ? store.findUserById(row.id) : null
    },
    findUserById: async id => {
      const response = await client.from('student_accounts').select('*').eq('id', id).maybeSingle()
      const row = check(response.data, response.error) as any
      if (!row) return null
      const access = await client.from('course_entitlements').select('course_id').eq('user_id', id)
      const entitlements = check(access.data || [], access.error) as Array<{ course_id: string }>
      return mapUser(row, entitlements.map(item => item.course_id))
    },
    listManagedAccounts: async () => {
      const response = await client.from('student_accounts').select('id,name,email,age,created_at,banned_at').order('created_at', { ascending: false })
      const rows = check(response.data || [], response.error) as any[]
      return rows.map(row => ({ id: row.id, name: row.name, email: row.email, age: row.age, createdAt: row.created_at, bannedAt: row.banned_at || null }))
    },
    setUserBanned: async (id, banned) => {
      const response = await client.from('student_accounts').update({ banned_at: banned ? new Date().toISOString() : null }).eq('id', id).select('id').maybeSingle()
      return Boolean(check(response.data, response.error))
    },
    createUser: async user => {
      const response = await client.from('student_accounts').insert({
        id: user.id, name: user.name, email: user.email, password_salt: user.salt, password_hash: user.passwordHash, age: user.age,
        guardian_email: user.guardianEmail || null, created_at: user.createdAt, policy_accepted_at: user.policyAcceptedAt
      })
      check(response.data, response.error)
    },
    deleteUser: async id => {
      const response = await client.from('student_accounts').delete().eq('id', id)
      check(response.data, response.error)
    },
    savePendingRegistration: async (ticketHash, pending) => {
      const response = await client.from('pending_registrations').upsert({
        ticket_hash: ticketHash, name: pending.name, email: pending.email, password_salt: pending.salt,
        password_hash: pending.passwordHash, created_at: pending.createdAt, policy_accepted_at: pending.policyAcceptedAt,
        expires_at: pending.expiresAt
      }, { onConflict: 'ticket_hash' })
      check(response.data, response.error)
    },
    takePendingRegistration: async ticketHash => {
      const response = await client.from('pending_registrations').delete().eq('ticket_hash', ticketHash).gt('expires_at', new Date().toISOString())
        .select('name,email,password_salt,password_hash,created_at,policy_accepted_at,expires_at').maybeSingle()
      const row = check(response.data, response.error) as any
      return row ? { name: row.name, email: row.email, salt: row.password_salt, passwordHash: row.password_hash, createdAt: row.created_at, policyAcceptedAt: row.policy_accepted_at, expiresAt: row.expires_at } : null
    },
    consumeAuthAttempt: async keyHash => {
      const response = await client.rpc('consume_auth_attempt', { p_key: keyHash })
      return check(response.data, response.error) === true
    },
    listCourses: async () => courseRows(),
    findCourse: async id => (await courseRows([id]))[0] || null,
    createCourse: async (course, codes) => {
      const created = await client.from('courses').insert({
        id: course.id, title: course.title, category: course.category, thumbnail_path: course.thumbnailPath, created_at: course.createdAt
      })
      check(created.data, created.error)
      if (codes.length) {
        const inserted = await client.from('course_codes').insert(codes.map(code => ({
          code_hash: code.hash, course_id: code.courseId, used_by: code.usedBy, used_at: code.usedAt, created_at: code.createdAt
        })))
        check(inserted.data, inserted.error)
      }
    },
    addCodes: async (courseId, codes) => {
      const courseResponse = await client.from('courses').select('id').eq('id', courseId).maybeSingle()
      const course = check(courseResponse.data, courseResponse.error) as { id: string } | null
      if (!course) return false
      const inserted = await client.from('course_codes').insert(codes.map(code => ({
        code_hash: code.hash, course_id: courseId, used_by: null, used_at: null, created_at: code.createdAt
      })))
      check(inserted.data, inserted.error)
      return true
    },
    deleteCourse: async id => {
      const courseResponse = await client.from('courses').select('thumbnail_path').eq('id', id).maybeSingle()
      const course = check(courseResponse.data, courseResponse.error) as { thumbnail_path: string } | null
      if (!course) return false
      const lessonResponse = await client.from('course_lessons').select('video_path').eq('course_id', id)
      const lessons = check(lessonResponse.data || [], lessonResponse.error) as Array<{ video_path: string }>
      const deleteResponse = await client.from('courses').delete().eq('id', id).select('id')
      const deleted = check(deleteResponse.data || [], deleteResponse.error) as Array<{ id: string }>
      if (!deleted.length) return false
      const [coverCleanup, videoCleanup] = await Promise.all([
        course.thumbnail_path ? client.storage.from(coversBucket).remove([course.thumbnail_path]) : Promise.resolve({ error: null }),
        lessons.length ? client.storage.from(videosBucket).remove(lessons.map(lesson => lesson.video_path)) : Promise.resolve({ error: null })
      ])
      if (coverCleanup.error) console.error('Could not remove deleted course cover.', coverCleanup.error)
      if (videoCleanup.error) console.error('Could not remove deleted course videos.', videoCleanup.error)
      return true
    },
    addLesson: async (courseId, lesson) => {
      const response = await client.from('course_lessons').insert({
        id: lesson.id, course_id: courseId, title: lesson.title, video_path: lesson.videoPath, position: lesson.position, created_at: lesson.createdAt
      })
      if (response.error?.code === '23503') return false
      check(response.data, response.error)
      return true
    },
    redeemCode: async (codeHash, courseId, userId) => {
      const response = await client.rpc('redeem_course_code', { p_code_hash: codeHash, p_course_id: courseId, p_user_id: userId })
      return check(response.data, response.error) as 'unlocked' | 'invalid' | 'used' | 'already'
    },
    listUnlockedCourses: async userId => {
      const response = await client.from('course_entitlements').select('course_id').eq('user_id', userId)
      const rows = check(response.data || [], response.error) as Array<{ course_id: string }>
      return courseRows(rows.map(row => row.course_id))
    },
    exportUsersCourses: async userId => ({ profile: await store.findUserById(userId), courses: await store.listUnlockedCourses(userId) })
  }
  return store
}
