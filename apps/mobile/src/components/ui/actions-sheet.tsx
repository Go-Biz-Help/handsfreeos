import * as React from 'react';
import { View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';

import { Button } from '@/components/ui/button';
import { Sheet } from '@/components/ui/sheet';
import { buzz } from '@/lib/haptics';

/**
 * What a long press on a row offers (1 Dec 2026, app 1.0.3, from the owner's list of small comforts): the row's own
 * actions in a sheet, without opening it first, with a buzz as it comes up. A list keeps one (`useActionsSheet`) and
 * opens it with each row's actions.
 */
export interface SheetAction {
  readonly key: string;
  readonly label: string;
  readonly icon?: LucideIcon;
  readonly danger?: boolean;
  readonly onPress: () => void;
}

interface Shown {
  readonly title: string;
  readonly actions: readonly SheetAction[];
}

export function useActionsSheet(testID = 'row-actions'): {
  readonly sheet: React.ReactElement;
  readonly show: (title: string, actions: readonly SheetAction[]) => void;
} {
  const [shown, setShown] = React.useState<Shown | null>(null);
  const [open, setOpen] = React.useState(false);
  /** Run once the sheet is gone, so an action that opens something else finds no modal in its way (iOS). */
  const after = React.useRef<(() => void) | null>(null);

  const show = React.useCallback((title: string, actions: readonly SheetAction[]) => {
    if (actions.length === 0) return;
    buzz('tap');
    setShown({ title, actions });
    setOpen(true);
  }, []);

  const sheet = (
    <Sheet
      open={open}
      onClose={() => setOpen(false)}
      onClosed={() => {
        const run = after.current;
        after.current = null;
        setShown(null);
        run?.();
      }}
      title={shown?.title}
      testID={testID}
    >
      <View className="gap-2">
        {shown?.actions.map((a) => (
          <Button
            key={a.key}
            variant={a.danger ? 'dangerOutline' : 'secondary'}
            icon={a.icon}
            onPress={() => {
              after.current = a.onPress;
              setOpen(false);
            }}
            testID={`${testID}-${a.key}`}
          >
            {a.label}
          </Button>
        ))}
      </View>
    </Sheet>
  );
  return { sheet, show };
}
