import { createHmac, timingSafeEqual } from 'node:crypto'
import type { Request, Response } from 'express'
import type { SafeUser } from './stores/types.js'

const cookieName = 'eos_session'
type Claims = { id: string; name: string; email: string; role: 'student' | 'admin'; exp: number }

function signature(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url')
}

export function setSessionCookie(res: Response, user: SafeUser, secret: string) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, name: user.name, email: user.email, role: user.role, exp: Date.now() + 8 * 60 * 60 * 1000 } satisfies Claims)).toString('base64url')
  const secure = process.env.NODE_ENV === 'production' || process.env.NETLIFY ? '; Secure' : ''
  res.setHeader('Set-Cookie', cookieName + '=' + payload + '.' + signature(payload, secret) + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800' + secure)
}

export function clearSessionCookie(res: Response) {
  const secure = process.env.NODE_ENV === 'production' || process.env.NETLIFY ? '; Secure' : ''
  res.setHeader('Set-Cookie', cookieName + '=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + secure)
}

export function readSession(req: Request, secret: string): Claims | null {
  const raw = (req.headers.cookie || '').split(';').map(part => part.trim()).find(part => part.startsWith(cookieName + '='))
  const token = raw?.slice(cookieName.length + 1)
  if (!token) return null
  const [payload, supplied] = token.split('.')
  if (!payload || !supplied) return null
  const expected = Buffer.from(signature(payload, secret))
  const actual = Buffer.from(supplied)
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null
  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Claims
    if (!claims.id || !claims.name || !['student', 'admin'].includes(claims.role) || !Number.isFinite(claims.exp) || claims.exp <= Date.now()) return null
    return claims
  } catch { return null }
}
