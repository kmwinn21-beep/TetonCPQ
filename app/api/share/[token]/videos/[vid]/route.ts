import { jsonError } from '@/lib/db/server';
import { videoFileFor } from '@/lib/data/roomVideos';
import { fileResponse, readFile } from '@/lib/data/storedFiles';
import { prospectFor } from '@/lib/resources/server';

/** The room video or a section's note, to play (with Range, so it can seek). */
export async function GET(req: Request, { params }: { params: { token: string; vid: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    const fileId = await videoFileFor(db, l.dealId, Number(params.vid));
    return fileResponse(await readFile(db, l.dealId, fileId), req, false);
  } catch (e) {
    return jsonError(e, 404);
  }
}
