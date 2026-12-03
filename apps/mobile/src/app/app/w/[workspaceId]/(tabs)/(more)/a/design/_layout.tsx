import { Stack } from 'expo-router';

import { AddonGate } from '@/addons/gate';
import { colors, useThemeName } from '@/theme';

/**
 * Design Studio's screens on the phone (docs/designstudio.md, "On the phone"), at the web's own addresses
 * (/app/w/<business>/a/design/<design>) and inside More, so the tab bar stays. Listed in
 * `src/links/addon-screens.ts`. Only for someone holding `design.use`, which they hold only while it runs here.
 */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

export default function DesignLayout() {
  const theme = useThemeName();
  return (
    <AddonGate addonId="design" permission="design.use">
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors[theme].bg } }}
      />
    </AddonGate>
  );
}
