// Who steers the Boss (P10-17, design §1): its director (the default) or the player in walk mode. Walk mode ends on
// Esc (`exitWalk`) or after 60 s without player input (`tick`), and then the director takes over again. Pure: the clock
// is always passed in.

/** Without player input for this long, walk mode hands the Boss back to the director. */
export const WALK_IDLE_MS = 60_000;

export class Arbiter {
  control: 'director' | 'player' = 'director';
  private lastInputAt = 0;

  /** The player takes the Boss (the `G` key): the idle clock starts now. */
  enterWalk(now: number): void {
    this.control = 'player';
    this.lastInputAt = now;
  }

  /** Hands the Boss back to the director. */
  exitWalk(): void {
    this.control = 'director';
  }

  /** The player did something (a ground click): refreshes the idle clock. */
  onPlayerInput(now: number): void {
    this.lastInputAt = now;
  }

  /** In walk mode, 60 s since the last input exits it and returns 'timeout' (the UI shows a quiet toast). */
  tick(now: number): 'timeout' | null {
    if (this.control !== 'player' || now - this.lastInputAt < WALK_IDLE_MS) return null;
    this.control = 'director';
    return 'timeout';
  }
}
