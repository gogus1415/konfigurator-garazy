import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { hash, verify } from 'argon2';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Db } from '../db/client';
import { passwordResets, sessions, users } from '../db/schema';
import { randomToken, sha256 } from './tokens';

export const SESSION_COOKIE = 'gsid';
const SESSION_DAYS = 14;
const RESET_MINUTES = 60;

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: 'producer' | 'admin';
  tenantId: string | null;
}

// Verifying against a fixed hash keeps response time equal for unknown e-mails.
let dummyHash: Promise<string> | null = null;

export async function checkPassword(db: Db, email: string, password: string) {
  const [u] = await db
    .select()
    .from(users)
    .where(eq(sql`lower(${users.email})`, email.trim().toLowerCase()))
    .limit(1);
  if (!u) {
    dummyHash ??= hash('dummy-password-for-timing');
    await verify(await dummyHash, password).catch(() => false);
    return null;
  }
  return (await verify(u.passwordHash, password).catch(() => false)) ? u : null;
}

export async function createSession(db: Db, userId: string): Promise<string> {
  const token = randomToken();
  await db.insert(sessions).values({
    id: sha256(token),
    userId,
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000),
  });
  // Housekeeping: drop expired sessions of everyone.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  return token;
}

export async function sessionUser(db: Db, token: string | undefined): Promise<SessionUser | null> {
  if (!token) return null;
  const [r] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      tenantId: users.tenantId,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return r ?? null;
}

export async function destroySession(db: Db, token: string | undefined) {
  if (token) await db.delete(sessions).where(eq(sessions.id, sha256(token)));
}

export function setSessionCookie(reply: FastifyReply, token: string, secure: boolean) {
  void reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'strict',
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  });
}

export async function createPasswordReset(db: Db, userId: string): Promise<string> {
  const token = randomToken();
  await db.insert(passwordResets).values({
    id: sha256(token),
    userId,
    expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
  });
  return token;
}

/** Returns the user id when the token is valid; marks it used and logs out all sessions. */
export async function consumePasswordReset(
  db: Db,
  token: string,
  newPassword: string,
): Promise<string | null> {
  const passwordHash = await hash(newPassword);
  return db.transaction(async (tx) => {
    const [r] = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(passwordResets.id, sha256(token)),
          isNull(passwordResets.usedAt),
          gt(passwordResets.expiresAt, new Date()),
        ),
      )
      .returning({ userId: passwordResets.userId });
    if (!r) return null;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, r.userId));
    await tx.delete(sessions).where(eq(sessions.userId, r.userId));
    return r.userId;
  });
}

declare module 'fastify' {
  interface FastifyRequest {
    user: SessionUser | null;
  }
}

export async function requireUser(req: FastifyRequest, reply: FastifyReply) {
  if (!req.user) return reply.code(401).send({ error: 'unauthorized' });
}
