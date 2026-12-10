import { createClient } from '@supabase/supabase-js'
import { Upload } from 'tus-js-client'
import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

type LocalUser = { id: string; name: string; email: string; salt: string; passwordHash: string; age: number; guardianEmail?: string; createdAt: string; policyAcceptedAt: string; courseIds: string[] }
type LocalLesson = { id: string; title: string; videoPath?: string; filename?: string; createdAt: string; position?: number }
type LocalCourse = { id: string; title: string; category: string; thumbnailPath?: string; thumbnail?: string; lessons: LocalLesson[]; createdAt: string }
type LocalCode = { hash: string; courseId: string; usedBy: string | null; usedAt: string | null; createdAt: string }

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const url = process.env.SUPABASE_URL
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !serviceKey) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your local .env before migrating.')
const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const coversBucket = 'course-covers'
const videosBucket = 'lesson-videos'
const storageOrigin = new URL(url).origin.replace(/\.supabase\.co$/i, '.storage.supabase.co')

function result(data: unknown, error: { message?: string } | null) {
  if (error) throw new Error(error.message || 'Supabase migration request failed.')
  return data
}

async function uploadVideo(filePath: string, objectPath: string) {
  const info = await fs.stat(filePath)
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(createReadStream(filePath) as unknown as Buffer, {
      endpoint: (process.env.SUPABASE_STORAGE_TUS_ENDPOINT || storageOrigin) + '/storage/v1/upload/resumable',
      uploadSize: info.size,
      chunkSize: 6 * 1024 * 1024,
      retryDelays: [0, 3000, 10000],
      headers: { apikey: serviceKey!, authorization: 'Bearer ' + serviceKey!, 'x-upsert': 'true' },
      metadata: { bucketName: videosBucket, objectName: objectPath, contentType: 'video/mp4', cacheControl: '3600' },
      onError: reject,
      onSuccess: () => resolve()
    })
    upload.start()
  })
}

const users = JSON.parse(await fs.readFile(path.join(root, 'data/users.json'), 'utf8')) as LocalUser[]
const courses = JSON.parse(await fs.readFile(path.join(root, 'data/courses.json'), 'utf8')) as LocalCourse[]
const codes = JSON.parse(await fs.readFile(path.join(root, 'data/course-codes.json'), 'utf8')) as LocalCode[]

if (users.length) {
  const response = await supabase.from('student_accounts').upsert(users.map(user => ({
    id: user.id,
    name: user.name,
    email: user.email.toLowerCase(),
    password_salt: user.salt,
    password_hash: user.passwordHash,
    age: user.age,
    guardian_email: user.guardianEmail || null,
    created_at: user.createdAt,
    policy_accepted_at: user.policyAcceptedAt
  })), { onConflict: 'id' })
  result(response.data, response.error)
}

const courseRows = []
const lessonRows = []
for (const course of courses) {
  const coverPath = course.thumbnailPath || course.thumbnail || ''
  const coverName = path.basename(coverPath)
  const localCover = path.join(root, 'uploads', 'covers', coverName)
  await fs.access(localCover)
  const coverBytes = await fs.readFile(localCover)
  const extension = path.extname(coverName).toLowerCase()
  const coverType = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : 'image/jpeg'
  const coverUpload = await supabase.storage.from(coversBucket).upload(coverPath.startsWith('covers/') ? coverPath : 'covers/' + coverName, coverBytes, { contentType: coverType, upsert: true })
  result(coverUpload.data, coverUpload.error)
  const targetCoverPath = coverPath.startsWith('covers/') ? coverPath : 'covers/' + coverName
  courseRows.push({ id: course.id, title: course.title, category: course.category, thumbnail_path: targetCoverPath, created_at: course.createdAt })
  for (const [index, lesson] of course.lessons.entries()) {
    const localVideo = path.join(root, 'uploads', lesson.videoPath || lesson.filename || '')
    await fs.access(localVideo)
    const videoPath = 'lessons/' + course.id + '/' + path.basename(localVideo)
    await uploadVideo(localVideo, videoPath)
    lessonRows.push({ id: lesson.id, course_id: course.id, title: lesson.title, video_path: videoPath, position: lesson.position || index + 1, created_at: lesson.createdAt })
  }
}

if (courseRows.length) {
  const response = await supabase.from('courses').upsert(courseRows, { onConflict: 'id' })
  result(response.data, response.error)
}
if (lessonRows.length) {
  const response = await supabase.from('course_lessons').upsert(lessonRows, { onConflict: 'id' })
  result(response.data, response.error)
}
if (codes.length) {
  const response = await supabase.from('course_codes').upsert(codes.map(code => ({
    code_hash: code.hash,
    course_id: code.courseId,
    used_by: code.usedBy,
    used_at: code.usedAt,
    created_at: code.createdAt
  })), { onConflict: 'code_hash' })
  result(response.data, response.error)
}

const entitlementRows = users.flatMap(user => user.courseIds.map(courseId => ({ user_id: user.id, course_id: courseId })))
if (entitlementRows.length) {
  const response = await supabase.from('course_entitlements').upsert(entitlementRows, { onConflict: 'user_id,course_id' })
  result(response.data, response.error)
}

console.log('Local data migration complete: ' + users.length + ' students, ' + courses.length + ' courses, ' + codes.length + ' codes.')
