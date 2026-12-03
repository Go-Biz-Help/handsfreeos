import { DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import * as React from 'react';
import { View } from 'react-native';

import { Palette } from '@/components/icons';
import { useBusiness } from '@/components/shell/business-context';
import { List, ListRow } from '@/components/shell/list';

import { openDesign } from './kit';

/**
 * Design Studio's one place at the top of More (the owner's decision of 2026-10-09: one row for each add-on, its
 * pages opening from it): it opens Designs. It asks nothing, so More draws the same with no signal.
 */
export function DesignMore() {
  const { business } = useBusiness();
  return <DesignMoreRow workspaceId={business.id} />;
}

export function DesignMoreRow({ workspaceId }: { workspaceId: string }) {
  return (
    <View testID="more-design">
      <List>
        <ListRow
          icon={Palette}
          label={W.title}
          detail={W.phone.more}
          onPress={() => openDesign(workspaceId)}
          testID="more-design-open"
        />
      </List>
    </View>
  );
}
