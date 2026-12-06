import { TabStack } from '@/components/shell/tab-stack';

/**
 * Calendar's own stack, so on the iPhone Duo Apple's top bar has somewhere to show, and iOS can put its buttons in the
 * side column (src/components/shell/tab-stack.tsx).
 */
export default function CalendarLayout() {
  return <TabStack first="calendar" />;
}

/** Calendar can't draw: it shows why, and the other tabs still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';
