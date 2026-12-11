export type Role = 'student' | 'admin'
export type Category = 'college' | 'school' | 'kindergartens'
export type SafeUser = { id: string; name: string; email: string; role: Role; age?: number; courseIds?: string[] }
export type ManagedAccount = { id: string; name: string; email: string; age?: number; createdAt: string; bannedAt: string | null }
export type UserRecord = SafeUser & { salt: string; passwordHash: string; courseIds: string[]; createdAt: string; guardianEmail?: string; policyAcceptedAt: string; bannedAt?: string }
export type PendingRegistration = { name: string; email: string; salt: string; passwordHash: string; createdAt: string; policyAcceptedAt: string; expiresAt: string }
export type LessonRecord = { id: string; title: string; videoPath: string; createdAt: string; position: number }
export type CourseRecord = { id: string; title: string; category: Category; thumbnailPath: string; lessons: LessonRecord[]; createdAt: string }
export type CourseCode = { hash: string; courseId: string; usedBy: string | null; usedAt: string | null; createdAt: string }
export interface CourseStore {
  readonly driver: 'file' | 'supabase'
  localCoversPath(): string | null
  localUploadPath(kind: 'cover' | 'video'): string | null
  localVideoFile(videoPath: string): string | null
  publicCoverUrl(path: string): string
  uploadTicket(kind: 'cover' | 'video', path: string, contentType: string): Promise<{ bucket: string; path: string; token: string; endpoint: string; publishableKey: string }>
  objectExists(kind: 'cover' | 'video', path: string): Promise<boolean>
  videoUrl(path: string): Promise<string | null>
  findUserByEmail(email: string): Promise<UserRecord | null>
  findUserById(id: string): Promise<UserRecord | null>
  listManagedAccounts(): Promise<ManagedAccount[]>
  setUserBanned(id: string, banned: boolean): Promise<boolean>
  createUser(user: UserRecord): Promise<void>
  deleteUser(id: string): Promise<void>
  savePendingRegistration(ticketHash: string, pending: PendingRegistration): Promise<void>
  takePendingRegistration(ticketHash: string): Promise<PendingRegistration | null>
  consumeAuthAttempt(keyHash: string): Promise<boolean>
  listCourses(): Promise<CourseRecord[]>
  findCourse(id: string): Promise<CourseRecord | null>
  createCourse(course: CourseRecord, codes: CourseCode[]): Promise<void>
  addCodes(courseId: string, codes: CourseCode[]): Promise<boolean>
  deleteCourse(id: string): Promise<boolean>
  addLesson(courseId: string, lesson: LessonRecord): Promise<boolean>
  redeemCode(codeHash: string, courseId: string, userId: string): Promise<'unlocked' | 'invalid' | 'used' | 'already'>
  listUnlockedCourses(userId: string): Promise<CourseRecord[]>
  exportUsersCourses(userId: string): Promise<{ profile: UserRecord | null; courses: CourseRecord[] }>
}
