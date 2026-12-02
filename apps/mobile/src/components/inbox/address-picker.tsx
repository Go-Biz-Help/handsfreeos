import { ADDRESS_MENU_WORDS } from '@hfos/core';
import * as React from 'react';
import { Pressable, View } from 'react-native';

import { AtSign, Check, ChevronDown } from '@/components/icons';
import { FilterChip } from '@/components/ui/filter-chip';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

/**
 * The Inbox narrowed to one of the business's email addresses, as the web's address menu (a customer, 1 Dec 2026: "I've
 * got a blake@ and an office@"): All addresses, then the team's and the person's own. The screen shows it once there
 * are two or more, or while one is picked so it can be put back.
 */
export function AddressPicker({
  addresses,
  value,
  onPick,
}: {
  addresses: readonly string[];
  value: string | null;
  onPick: (address: string | null) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const list = value && !addresses.includes(value) ? [...addresses, value] : addresses;
  const choices: { key: string; address: string | null; label: string }[] = [
    { key: 'all', address: null, label: ADDRESS_MENU_WORDS.all },
    ...list.map((a) => ({ key: a, address: a, label: a })),
  ];
  return (
    <>
      <FilterChip
        label={value ?? ADDRESS_MENU_WORDS.all}
        on={!!value}
        onPress={() => setOpen(true)}
        accessibilityLabel={ADDRESS_MENU_WORDS.label(value)}
        className="max-w-full"
        icon={
          <Icon
            as={AtSign}
            className={cn('size-3.5', value ? 'text-accent-text' : 'text-text-3')}
          />
        }
        trailing={
          <Icon
            as={ChevronDown}
            className={cn('size-3.5', value ? 'text-accent-text' : 'text-text-3')}
          />
        }
        testID="inbox-address"
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={ADDRESS_MENU_WORDS.title}
        scroll={choices.length > 6}
        testID="inbox-address-sheet"
      >
        <View className="mt-2 overflow-hidden rounded-card border border-border bg-card">
          {choices.map((c, i) => {
            const on = c.address === value;
            return (
              <Pressable
                key={c.key}
                role="radio"
                accessibilityState={{ checked: on }}
                onPress={() => {
                  setOpen(false);
                  if (!on) onPick(c.address);
                }}
                testID={`inbox-address-${c.address ? i : 'all'}`}
                className={cn(
                  'min-h-12 flex-row items-center gap-3 px-4 active:bg-card-2',
                  i > 0 && 'border-t border-border',
                )}
              >
                <Text
                  numberOfLines={1}
                  className={cn('min-w-0 flex-1 text-base', on && 'font-semibold')}
                >
                  {c.label}
                </Text>
                {on ? <Icon as={Check} className="size-[18px] text-accent-text" /> : null}
              </Pressable>
            );
          })}
        </View>
      </Sheet>
    </>
  );
}
