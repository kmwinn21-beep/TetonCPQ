import { jsonError } from '@/lib/db/server';
import { videoFileFor } from '@/lib/data/roomVideos';
import { fileResponse, readFile } from '@/lib/data/storedFiles';
import { prospectVideo } from '@/lib/resources/videoAccess';

/** A video or note, to play (with Range, so it can seek). */
export async function GET(req: Request, { params }: { params: { token: string; vid: string } }) {
  try {
    const { db, l, agreement } = await prospectVideo(params.token, Number(params.vid));
    const fileId = await videoFileFor(db, l.dealId, Number(params.vid), { agreement });
    return fileResponse(await readFile(db, l.dealId, fileId), req, false);
  } catch (e) {
    return jsonError(e, 404);
  }
}
