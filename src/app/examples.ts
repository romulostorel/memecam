import type { MessageKey } from '../ui/i18n';

/**
 * The memes a fresh install starts with: a taste of the extension before the
 * user uploads their own. Only CC0 or public-domain pictures; each one's
 * source and licence is in docs/CREDITS.md.
 */
export interface ExampleMeme {
  /** Path inside the extension package (copied from `public/`). */
  readonly file: string;
  /** The meme's name, in the user's language at install time. */
  readonly nameKey: MessageKey;
}

export const EXAMPLES: readonly ExampleMeme[] = [
  { file: 'examples/judging-llama.jpg', nameKey: 'exampleJudging' },
  { file: 'examples/the-thinker.jpg', nameKey: 'exampleThinking' },
  { file: 'examples/the-scream.jpg', nameKey: 'exampleHelp' },
];
