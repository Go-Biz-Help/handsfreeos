import { useLocalSearchParams } from 'expo-router';

import { DesignsScreen } from '@/addons/design/designs';

/** Designs: the business's designs, each with its small picture, to open, share and reword. */
export default function DesignsRoute() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  return <DesignsScreen q={q} />;
}
