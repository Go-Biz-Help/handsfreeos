/**
 * The moment a design playing is at (docs/designstudio.md, "The timeline"), shared by the player and the timeline
 * without the editor drawing itself again for every picture. The player says where it is, the timeline listens and
 * moves its line, and the timeline asks the player to go to a moment.
 */
export interface PlayClock {
  /** Where the player is, in seconds from the start of what it plays: null when nothing is playing. */
  now(): number | null;
  /** The player's: says where it is, or that it's gone. */
  tell(at: number | null): void;
  /** Hears every change, and where things are now at once. Answers how to stop hearing. */
  listen(heard: (at: number | null) => void): () => void;
  /** The player's, while it's up: how it's taken to a moment. Answers how to hand that back. */
  drive(seek: (t: number) => void): () => void;
  /** Takes the player to a moment and holds it there. One that isn't up yet goes there as it arrives. */
  go(t: number): void;
}

export function playClock(): PlayClock {
  let at: number | null = null;
  let seek: ((t: number) => void) | null = null;
  /** A moment asked for before the player was up. */
  let wanted: number | null = null;
  const hearing = new Set<(at: number | null) => void>();
  return {
    now: () => at,
    tell(to) {
      if (to === at) return;
      at = to;
      for (const heard of hearing) heard(at);
    },
    listen(heard) {
      hearing.add(heard);
      heard(at);
      return () => {
        hearing.delete(heard);
      };
    },
    drive(by) {
      seek = by;
      if (wanted !== null) {
        const t = wanted;
        wanted = null;
        by(t);
      }
      return () => {
        if (seek === by) seek = null;
        wanted = null;
      };
    },
    go(t) {
      if (seek) seek(t);
      else wanted = t;
    },
  };
}
