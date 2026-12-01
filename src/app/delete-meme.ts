import { removeMeme } from '../domain/library';
import { deleteMedia } from '../storage/media-store';
import { updateState } from '../storage/state-store';

/**
 * Removes a meme and its image. Metadata goes first: call tabs react to that
 * change by taking the meme off air and dropping their decoded copy, and a
 * failure in between leaves an unused blob rather than a meme without image.
 */
export async function deleteMeme(id: string): Promise<void> {
  await updateState((state) => ({ ...state, memes: removeMeme(state.memes, id) }));
  await deleteMedia(id);
}
