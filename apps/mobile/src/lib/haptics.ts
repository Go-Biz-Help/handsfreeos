import * as Haptics from 'expo-haptics';

/**
 * A small buzz under the finger (1 Dec 2026, app 1.0.3, from the owner's list of small comforts): when a swipe goes
 * past the point where letting go acts, when a long press opens a menu, and when something is done. The phone's own
 * setting for system haptics turns it off. It never fails a tap: a phone without a motor just stays still.
 */
export type Buzz = 'select' | 'tap' | 'done' | 'warn';

export function buzz(kind: Buzz = 'tap'): void {
  try {
    const out =
      kind === 'select'
        ? Haptics.selectionAsync()
        : kind === 'tap'
          ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
          : Haptics.notificationAsync(
              kind === 'done'
                ? Haptics.NotificationFeedbackType.Success
                : Haptics.NotificationFeedbackType.Warning,
            );
    void out.catch(() => undefined);
  } catch {
    // No haptics here (a simulator, or a build from before 1.0.3): nothing to do.
  }
}
