import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Short AR film on the page for companies: one MP4 in the upload volume, replaced from the panel. */
export const FILM_MIME = 'video/mp4';
/** Below the 20 MB request limit of the prepared nginx block. */
export const FILM_MAX_BYTES = 18 * 1024 * 1024;
export const FILM_PREFIX = '/dla-firm-film/';
const FILE_RE = /^[a-f0-9]{16}\.mp4$/;

export const filmDir = (uploadDir: string) => path.resolve(uploadDir, 'site');

const films = async (uploadDir: string) =>
  (await readdir(filmDir(uploadDir)).catch(() => [] as string[])).filter((n) => FILE_RE.test(n));

/** Address of the current film, or null when there is none. */
export async function filmUrl(uploadDir: string): Promise<string | null> {
  const [name] = await films(uploadDir);
  return name ? `${FILM_PREFIX}${name}` : null;
}

export const isMp4 = (buf: Buffer) => buf.length > 12 && buf.toString('latin1', 4, 8) === 'ftyp';

/** Named after its content, so browsers can cache it for good. */
export async function storeFilm(buf: Buffer, uploadDir: string): Promise<void> {
  const dir = filmDir(uploadDir);
  await mkdir(dir, { recursive: true });
  const name = `${createHash('sha256').update(buf).digest('hex').slice(0, 16)}.mp4`;
  await writeFile(path.join(dir, name), buf);
  await removeFilm(uploadDir, name);
}

export async function removeFilm(uploadDir: string, except?: string): Promise<void> {
  for (const n of await films(uploadDir))
    if (n !== except) await rm(path.join(filmDir(uploadDir), n), { force: true });
}
