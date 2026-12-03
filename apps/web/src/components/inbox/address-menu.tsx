'use client';
import { ADDRESS_MENU_WORDS } from '@hfos/core';
import { AtSign, Check, ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';

/**
 * The Inbox narrowed to one of the business's email addresses, beside Unread (a customer, 1 Dec 2026: "I've got a
 * blake@ and an office@"): All addresses, then each of the team's and the person's own. Only shown with two or more,
 * or while one is picked so it can be put back.
 */
export function AddressMenu({
  addresses,
  value,
  onPick,
  className,
}: {
  addresses: readonly string[];
  value: string | null;
  onPick: (address: string | null) => void;
  className?: string;
}) {
  const list = value && !addresses.includes(value) ? [...addresses, value] : addresses;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="inbox-address"
        aria-label={ADDRESS_MENU_WORDS.label(value)}
        title={value ?? undefined}
        className={cn(
          'flex h-[34px] w-fit min-w-0 max-w-[min(230px,100%)] items-center gap-1.5 rounded-control border px-2.5 text-sm font-medium outline-none transition-[border-color,box-shadow] focus-visible:border-accent focus-visible:ring-[3px] focus-visible:ring-ring data-[state=open]:border-accent data-[state=open]:ring-[3px] data-[state=open]:ring-ring max-md:h-9',
          value
            ? 'border-accent bg-accent-soft text-accent-text'
            : 'border-border-strong bg-card text-text',
          className,
        )}
      >
        <AtSign className="h-3.5 w-3.5 flex-none" strokeWidth={1.5} />
        <span className="truncate">{value ?? ADDRESS_MENU_WORDS.all}</span>
        <ChevronDown
          aria-hidden
          className={cn('ml-auto h-4 w-4 flex-none', value ? 'text-accent-text' : 'text-text-3')}
          strokeWidth={1.75}
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[260px]">
        <DropdownMenuItem
          onSelect={() => onPick(null)}
          aria-current={!value || undefined}
          data-testid="inbox-address-all"
          className={cn(!value && 'bg-card-2 font-medium')}
        >
          <span className="truncate">{ADDRESS_MENU_WORDS.all}</span>
          {!value ? (
            <Check
              aria-hidden
              className="ml-auto h-4 w-4 flex-none text-accent-text"
              strokeWidth={1.75}
            />
          ) : null}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {list.map((address) => {
          const on = address === value;
          return (
            <DropdownMenuItem
              key={address}
              onSelect={() => onPick(address)}
              aria-current={on || undefined}
              data-testid={`inbox-address-${address}`}
              className={cn(on && 'bg-card-2 font-medium')}
            >
              <span className="truncate">{address}</span>
              {on ? (
                <Check
                  aria-hidden
                  className="ml-auto h-4 w-4 flex-none text-accent-text"
                  strokeWidth={1.75}
                />
              ) : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
