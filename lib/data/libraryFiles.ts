/**
 * The content library's files: not tied to a deal. Uploaded like deal files (straight to R2 with a signed URL, or in
 * chunks to the database), and copied into a deal's files when an item is added to a deal room (the R2 object is
 * shared; database chunks are copied in SQL, without leaving the database). A deal file saved to the library is
 * copied the other way.
 */
import { randomBytes } from 'node:crypto';
import type { Client } from '@libsql/client';
import { presign, r2Configured, r2Delete } from '@/lib/storage/r2';
import { MEDIA_TYPES } from '@/lib/resources/roomVideo';
import { FILE_CHUNK, FILE_TYPES, maxFileSize, type StoredFile, type UploadPlan } from './storedFiles';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const extOf = (name: string) => (name.match(/\.([a-z0-9]{1,6})$/i)?.[1] ?? 'bin').toLowerCase();

async function row(db: Client, id: number) {
  const r = await db.execute({ sql: 'SELECT * FROM library_files WHERE id = ?', args: [id] });
  if (!r.rows.length) throw httpError('File not found', 404);
  const x = r.rows[0];
  return { id: Number(x.id), name: String(x.name), mime: String(x.mime), size: Number(x.size), r2Key: x.r2_key == null ? null : String(x.r2_key), chunks: Number(x.chunks), complete: Number(x.complete) === 1 };
}
export async function libraryFileInfo(db: Client, id: number): Promise<StoredFile & { complete: boolean }> {
  const f = await row(db, id);
  return { id: f.id, name: f.name, mime: f.mime, size: f.size, complete: f.complete };
}

export async function startLibraryUpload(db: Client, f: { name?: unknown; mime?: unknown; size?: unknown; media?: unknown }, userId: number): Promise<UploadPlan> {
  const name = String(f.name ?? '').replace(/[\\/\0]/g, '_').trim().slice(0, 160) || 'File';
  // A recording (f.media): video or audio, whose type can carry its codecs ("video/webm;codecs=vp9").
  const mime = (f.media ? String(f.mime ?? '').split(';')[0].trim() : String(f.mime ?? '')).toLowerCase() || 'application/octet-stream';
  const size = Number(f.size);
  if (f.media ? !MEDIA_TYPES.test(mime) : !FILE_TYPES.test(mime)) throw httpError(f.media ? 'Use a video or audio file (MP4, MOV, WebM, M4A, MP3)' : 'Upload a PDF, a slide deck or document, an image, or a video (MP4, MOV, WebM)', 400);
  if (!Number.isFinite(size) || size <= 0) throw httpError('That file is empty', 400);
  if (size > maxFileSize()) throw httpError(`Files can be up to ${maxFileSize() / 1024 / 1024} MB${r2Configured() ? '' : ' (larger videos need Cloudflare R2 set up)'}`, 400);
  if (r2Configured()) {
    const key = `teton-library/${randomBytes(10).toString('hex')}.${extOf(name)}`;
    const r = await db.execute({ sql: 'INSERT INTO library_files (name, mime, size, r2_key, created_by) VALUES (?, ?, ?, ?, ?) RETURNING id', args: [name, mime, size, key, userId] });
    return { id: Number(r.rows[0].id), r2: { url: presign('PUT', key, { expires: 900 }), contentType: mime } };
  }
  const chunks = Math.ceil(size / FILE_CHUNK);
  const r = await db.execute({ sql: 'INSERT INTO library_files (name, mime, size, chunks, created_by) VALUES (?, ?, ?, ?, ?) RETURNING id', args: [name, mime, size, chunks, userId] });
  return { id: Number(r.rows[0].id), chunks, chunkSize: FILE_CHUNK };
}

export async function putLibraryChunk(db: Client, id: number, idx: number, data: Uint8Array): Promise<void> {
  const f = await row(db, id);
  if (f.r2Key || f.complete) throw httpError('This upload is already finished', 400);
  if (!Number.isInteger(idx) || idx < 0 || idx >= f.chunks) throw httpError('Bad chunk', 400);
  const expected = idx === f.chunks - 1 ? f.size - FILE_CHUNK * (f.chunks - 1) : FILE_CHUNK;
  if (data.byteLength !== expected) throw httpError('Chunk size does not match the file', 400);
  await db.execute({ sql: 'INSERT OR REPLACE INTO library_file_chunks (file_id, idx, data) VALUES (?, ?, ?)', args: [id, idx, data] });
}

export async function completeLibraryUpload(db: Client, id: number): Promise<StoredFile> {
  const f = await row(db, id);
  if (!f.r2Key) {
    const n = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM library_file_chunks WHERE file_id = ?', args: [id] });
    if (Number(n.rows[0].n) !== f.chunks) throw httpError('Some of the file is missing; try the upload again', 400);
  }
  await db.execute({ sql: 'UPDATE library_files SET complete = 1 WHERE id = ?', args: [id] });
  return { id: f.id, name: f.name, mime: f.mime, size: f.size };
}

/** Saves bytes the server has as a library file (tests, and small server-made files). */
export async function saveLibraryBytes(db: Client, f: { name: string; mime: string; data: Uint8Array }, userId: number | null): Promise<number> {
  const chunks = Math.max(1, Math.ceil(f.data.byteLength / FILE_CHUNK));
  const r = await db.execute({ sql: 'INSERT INTO library_files (name, mime, size, chunks, complete, created_by) VALUES (?, ?, ?, ?, 1, ?) RETURNING id', args: [f.name.slice(0, 200), f.mime, f.data.byteLength, chunks, userId] });
  const id = Number(r.rows[0].id);
  for (let i = 0; i < chunks; i++) await db.execute({ sql: 'INSERT INTO library_file_chunks (file_id, idx, data) VALUES (?, ?, ?)', args: [id, i, f.data.subarray(i * FILE_CHUNK, (i + 1) * FILE_CHUNK)] });
  return id;
}

export async function readLibraryFile(db: Client, id: number, opts: { download?: boolean } = {}): Promise<{ redirect: string } | { name: string; mime: string; data: Uint8Array }> {
  const f = await row(db, id);
  if (!f.complete) throw httpError('File not found', 404);
  if (f.r2Key) {
    const disp = `${opts.download ? 'attachment' : 'inline'}; filename="${f.name.replace(/[^\w.\- ]+/g, '_')}"`;
    return { redirect: presign('GET', f.r2Key, { expires: 600, query: { 'response-content-disposition': disp, 'response-content-type': f.mime } }) };
  }
  const r = await db.execute({ sql: 'SELECT data FROM library_file_chunks WHERE file_id = ? ORDER BY idx', args: [id] });
  const out = new Uint8Array(f.size);
  let at = 0;
  for (const x of r.rows) {
    const b = new Uint8Array(x.data as ArrayBuffer);
    out.set(b, at);
    at += b.byteLength;
  }
  return { name: f.name, mime: f.mime, data: out };
}

/** A library file as a new file of a deal (for a deal room card). */
export async function copyLibraryFileToDeal(db: Client, fileId: number, dealId: number, userId: number | null): Promise<number> {
  const f = await row(db, fileId);
  if (!f.complete) throw httpError('That library file isn’t ready yet', 400);
  const r = await db.execute({
    sql: 'INSERT INTO stored_files (deal_id, name, mime, size, r2_key, chunks, complete, created_by) VALUES (?, ?, ?, ?, ?, ?, 1, ?) RETURNING id',
    args: [dealId, f.name, f.mime, f.size, f.r2Key, f.chunks, userId],
  });
  const id = Number(r.rows[0].id);
  if (!f.r2Key) await db.execute({ sql: 'INSERT INTO stored_file_chunks (file_id, idx, data) SELECT ?, idx, data FROM library_file_chunks WHERE file_id = ?', args: [id, fileId] });
  return id;
}

/** A deal's file copied into the library. */
export async function copyDealFileToLibrary(db: Client, dealId: number, fileId: number, userId: number | null): Promise<number> {
  const s = await db.execute({ sql: 'SELECT * FROM stored_files WHERE id = ? AND deal_id = ? AND complete = 1', args: [fileId, dealId] });
  if (!s.rows.length) throw httpError('File not found', 404);
  const x = s.rows[0];
  const r = await db.execute({
    sql: 'INSERT INTO library_files (name, mime, size, r2_key, chunks, complete, created_by) VALUES (?, ?, ?, ?, ?, 1, ?) RETURNING id',
    args: [String(x.name), String(x.mime), Number(x.size), x.r2_key == null ? null : String(x.r2_key), Number(x.chunks), userId],
  });
  const id = Number(r.rows[0].id);
  if (x.r2_key == null) await db.execute({ sql: 'INSERT INTO library_file_chunks (file_id, idx, data) SELECT ?, idx, data FROM stored_file_chunks WHERE file_id = ?', args: [id, fileId] });
  return id;
}

/** Deletes a library file (its R2 object too, unless a deal's file or another library file shares it). */
export async function deleteLibraryFile(db: Client, id: number): Promise<void> {
  const f = await row(db, id).catch(() => null);
  if (!f) return;
  if (f.r2Key) {
    const others = Number((await db.execute({ sql: 'SELECT (SELECT COUNT(*) FROM stored_files WHERE r2_key = ?) + (SELECT COUNT(*) FROM library_files WHERE r2_key = ? AND id <> ?) AS n', args: [f.r2Key, f.r2Key, id] })).rows[0].n);
    if (!others) await r2Delete(f.r2Key).catch(() => undefined);
  }
  await db.execute({ sql: 'DELETE FROM library_file_chunks WHERE file_id = ?', args: [id] });
  await db.execute({ sql: 'DELETE FROM library_files WHERE id = ?', args: [id] });
}
