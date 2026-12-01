import { describe, expect, it } from 'vitest';
import { commandToTabCommand } from './commands';

describe('commandToTabCommand', () => {
  it('maps the restore command', () => {
    expect(commandToTabCommand('restore-camera')).toEqual({ type: 'memecam/restore' });
  });

  it.each([1, 5, 9])('maps the command of slot %i', (slot) => {
    expect(commandToTabCommand(`meme-slot-${String(slot)}`)).toEqual({
      type: 'memecam/show-slot',
      slot,
    });
  });

  it.each(['meme-slot-0', 'meme-slot-10', 'meme-slot-', '_execute_action', ''])(
    'ignores "%s"',
    (name) => {
      expect(commandToTabCommand(name)).toBeNull();
    },
  );
});
