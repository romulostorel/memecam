import { addExamples, type Meme } from '../domain/library';
import { updateState } from '../storage/state-store';
import { storeImage } from './import-meme';

export interface ExampleSource {
  readonly name: string;
  readonly load: () => Promise<Blob>;
}

/**
 * Puts the examples that come with the extension into the library, once, when
 * it is installed. An example that cannot be loaded is skipped: the extension
 * is complete without it.
 *
 * @returns how many examples were added.
 */
export async function installExamples(
  examples: readonly ExampleSource[],
  now: number = Date.now(),
): Promise<number> {
  const added: Omit<Meme, 'slot'>[] = [];
  for (const example of examples) {
    try {
      const stored = await storeImage(await example.load());
      if (stored === null) throw new Error('not a readable image');
      added.push({ id: stored.id, name: example.name, createdAt: now, ...stored.size });
    } catch (error) {
      console.warn('[MemeCam] could not add an example', example.name, error);
    }
  }
  // One write for all of them: the state is read and rewritten whole, so the
  // fewer writes, the less room to lose a meme added at that very moment.
  if (added.length > 0) {
    await updateState((state) => ({ ...state, memes: addExamples(state.memes, added) }));
  }
  return added.length;
}
