import { TabStack } from '@/components/shell/tab-stack';

/**
 * Home's own stack, so on the iPhone Duo Apple's top bar has somewhere to show, and iOS can put its buttons in the
 * side column (src/components/shell/tab-stack.tsx).
 */
export default function HomeLayout() {
  return <TabStack first="index" />;
}

/** Home can't draw: it shows why, and the other tabs still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';
