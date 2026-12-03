'use client';
import { useCallback, useState } from 'react';
import { DESIGN_UNITS, type DesignUnit } from '@hfos/core/addons/design/sizes';
import { deviceKey, readDevice, useDeviceValue, writeDevice } from '@/lib/device-store';

/**
 * The measure a person reads sizes in (docs/designstudio.md, "Inches or pixels"): the page's own, unless they've
 * picked the other with Show sizes in. Their pick is theirs alone and changes nothing in the design, so it's kept in
 * their browser: one for pages measured in pixels and one for pages measured in inches, so a flyer read in pixels
 * leaves posts as they were.
 */
type Picks = Partial<Record<DesignUnit, DesignUnit>>;

const NAME = 'design-units';

const isUnit = (v: unknown): v is DesignUnit => DESIGN_UNITS.includes(v as DesignUnit);

function parse(raw: unknown): Picks {
  const kept = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    ...(isUnit(kept.px) ? { px: kept.px } : {}),
    ...(isUnit(kept.in) ? { in: kept.in } : {}),
  };
}

/** The measure sizes show in on a page whose own is `own`, and the way to pick the other. */
export function useShownUnit(
  userId: string,
  workspaceId: string,
  own: DesignUnit,
): readonly [DesignUnit, (unit: DesignUnit) => void] {
  const key = userId ? deviceKey(NAME, userId, workspaceId) : null;
  const kept = useDeviceValue(key, parse);
  // What's picked here stands even where nothing can be kept: a private window, or storage that's switched off.
  const [here, setHere] = useState<Picks>({});
  const show = useCallback(
    (unit: DesignUnit) => {
      setHere((was) => ({ ...was, [own]: unit }));
      if (key) writeDevice(key, { ...parse(readDevice(key)), [own]: unit });
    },
    [key, own],
  );
  return [here[own] ?? kept[own] ?? own, show];
}
