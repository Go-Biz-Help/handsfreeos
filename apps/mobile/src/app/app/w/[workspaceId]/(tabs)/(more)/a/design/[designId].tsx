import { useLocalSearchParams } from 'expo-router';

import { DesignScreen } from '@/addons/design/design';

/** One design: a page of it as a picture, Share, and its words to change. */
export default function DesignRoute() {
  const { designId, page } = useLocalSearchParams<{ designId: string; page?: string }>();
  return <DesignScreen designId={designId} page={page} />;
}
