import { opensFirst } from '@/components/shell/first-screen';
import { TabStack } from '@/components/shell/tab-stack';

/**
 * More opens the screens that don't fit five tabs, each at the web's own address (/app/w/<business>/customers…). Its
 * list stays at the bottom, so Back from one opened from another tab (Home's bell, a notification) comes to the list
 * rather than leaving the screen on top of More. On the iPhone Duo the tabs step aside for those screens, which get
 * the whole column for their buttons, and come back with Back to the list (the owner's pick, 6 Dec 2026).
 */
export const unstable_settings = { initialRouteName: 'more' };

const MORE_FIRST = opensFirst({ name: 'more' });

/** A More screen that can't draw shows why, and the other tabs still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

export default function MoreLayout() {
  return <TabStack first="more" screenListeners={MORE_FIRST} stepAside />;
}
