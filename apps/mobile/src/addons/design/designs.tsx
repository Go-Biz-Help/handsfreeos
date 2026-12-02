import { PHONE_DESIGNS_PAGE } from '@hfos/core/addons/design/phone';
import { DESIGN_LIST, type DesignRow } from '@hfos/core/addons/design/schemas';
import { agoWords, DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import * as React from 'react';
import { Image, Pressable, View } from 'react-native';

import { Palette, Search } from '@/components/icons';
import { Screen } from '@/components/shell/screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { api, unwrap } from '@/lib/api';
import { useInView } from '@/lib/in-view';

import { NeedsSignal, Note, openDesign, useDesignAnswer, useDesignContext } from './kit';

/**
 * Designs on the phone (docs/designstudio.md, "On the phone"): the business's designs, the last changed first, each
 * with its small picture, its size and when it was changed. Search narrows them by name. A design opens to be seen,
 * shared and reworded; starting one and moving things about stay in the editor on a computer, and the screen says so.
 * It needs signal: the phone keeps none of it.
 */

export interface DesignsData {
  readonly designs: readonly DesignRow[];
  /** How many match in all, shown or not. */
  readonly total: number;
  /** Each design's small picture, by its id. One the editor hasn't drawn yet has none. */
  readonly pictures: Readonly<Record<string, string>>;
}

/** What was typed, once the person has stopped typing for a moment. */
function useSettled(value: string, ms = 350): string {
  const [settled, setSettled] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

export function DesignsScreen({ q }: { q?: string }) {
  const ctx = useDesignContext();
  const ws = ctx.workspaceId;
  const [typed, setTyped] = React.useState(q ?? '');
  const search = useSettled(typed.trim());
  const [asked, setAsked] = React.useState({ search, limit: PHONE_DESIGNS_PAGE });
  // New words start the list again from its first designs.
  const limit = asked.search === search ? asked.limit : PHONE_DESIGNS_PAGE;
  const answer = useDesignAnswer<DesignsData>(
    async () => {
      const found = await api
        .POST('/v1/queries/design.design.list', {
          body: { workspaceId: ws, show: 'designs', limit, ...(search ? { search } : {}) },
        })
        .then(unwrap);
      const drawn = found.designs.filter((d) => d.previewRevision !== null).map((d) => d.id);
      const pictures: Record<string, string> = {};
      for (let i = 0; i < drawn.length; i += DESIGN_LIST.page) {
        const some = await api
          .POST('/v1/queries/design.design.previews', {
            body: { workspaceId: ws, designIds: drawn.slice(i, i + DESIGN_LIST.page) },
          })
          .then(unwrap);
        for (const p of some.previews) pictures[p.designId] = p.picture;
      }
      return { designs: found.designs, total: found.total, pictures };
    },
    `design-list:${ws}:${search}:${limit}`,
    W.title,
    // More of the same list, and another search's list, take the place of the one on screen only once they've
    // come: the search box stays where it is while someone types in it.
    { moreOf: `design-list:${ws}` },
  );
  // Back from a design: its words, and so its small picture, may have changed there.
  const inView = useInView();
  const wasAway = React.useRef(false);
  const { reload } = answer;
  React.useEffect(() => {
    if (!inView) wasAway.current = true;
    else if (wasAway.current) {
      wasAway.current = false;
      reload();
    }
  }, [inView, reload]);
  return (
    <DesignsView
      data={answer.data}
      error={answer.error}
      loading={answer.loading}
      typed={typed}
      search={search}
      timeZone={ctx.timeZone}
      onType={setTyped}
      onOpen={(d) => openDesign(ws, d.id)}
      onMore={() =>
        setAsked({ search, limit: Math.min(limit + PHONE_DESIGNS_PAGE, DESIGN_LIST.most) })
      }
      onRetry={reload}
    />
  );
}

export function DesignsView({
  data,
  error,
  loading,
  typed,
  search,
  timeZone,
  now = Date.now(),
  onType,
  onOpen,
  onMore,
  onRetry,
}: {
  data: DesignsData | null;
  error: string | null;
  loading: boolean;
  typed: string;
  /** The words the list on screen was asked with. */
  search: string;
  timeZone: string;
  now?: number;
  onType: (typed: string) => void;
  onOpen: (design: DesignRow) => void;
  onMore: () => void;
  onRetry: () => void;
}) {
  const designs = data?.designs ?? [];
  const more = data !== null && designs.length < Math.min(data.total, DESIGN_LIST.most);
  return (
    <Screen title={W.title} leading="back" testID="design-designs">
      <Note>{W.phone.intro}</Note>
      {data && (designs.length > 0 || search) ? (
        <Input
          value={typed}
          onChangeText={onType}
          placeholder={W.phone.search}
          accessibilityLabel={W.phone.search}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          maxLength={100}
          trailing={<Icon as={Search} className="mr-3 size-4 text-text-3" />}
          testID="design-search"
        />
      ) : null}
      {data ? (
        designs.length === 0 ? (
          search ? (
            <Note testID="design-no-match">{W.phone.noMatch(search)}</Note>
          ) : (
            <Card className="items-center gap-2 px-5 py-8" testID="design-empty">
              <Icon as={Palette} className="size-6 text-text-3" />
              <Text className="text-[15px] font-semibold">{W.phone.emptyTitle}</Text>
              <Text className="text-center text-[14px] leading-[20px] text-text-2">
                {W.phone.empty}
              </Text>
            </Card>
          )
        ) : (
          <>
            <View className="flex-row flex-wrap justify-between gap-y-3" testID="design-grid">
              {designs.map((d) => (
                <DesignTile
                  key={d.id}
                  design={d}
                  picture={data.pictures[d.id] ?? null}
                  changed={W.designs.changed(
                    agoWords(new Date(d.updatedAt), new Date(now), timeZone),
                  )}
                  onOpen={() => onOpen(d)}
                />
              ))}
            </View>
            {more ? (
              <Button variant="secondary" onPress={onMore} testID="design-more">
                {W.phone.showMore}
              </Button>
            ) : null}
          </>
        )
      ) : error ? (
        <NeedsSignal words={error} onRetry={onRetry} />
      ) : loading ? (
        <Note testID="design-loading">{W.phone.loading}</Note>
      ) : null}
    </Screen>
  );
}

/** One design: its small picture, its name, its size and when it was changed. The whole tile opens it. */
function DesignTile({
  design: d,
  picture,
  changed,
  onOpen,
}: {
  design: DesignRow;
  picture: string | null;
  changed: string;
  onOpen: () => void;
}) {
  return (
    <Pressable
      className="w-[48.5%] active:opacity-80"
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={W.phone.openLabel(d.name)}
      testID={`design-open-${d.id}`}
    >
      <Card>
        <View className="aspect-square w-full items-center justify-center bg-card-2 p-2">
          {picture ? (
            <Image
              source={{ uri: picture }}
              accessibilityIgnoresInvertColors
              className="size-full"
              resizeMode="contain"
              testID="design-tile-picture"
            />
          ) : (
            <View className="items-center gap-1.5 px-2" testID="design-tile-no-picture">
              <Icon as={Palette} className="size-5 text-text-3" />
              <Text className="text-center text-[12.5px] leading-[17px] text-text-3">
                {W.phone.noPicture}
              </Text>
            </View>
          )}
        </View>
        <View className="gap-0.5 border-t border-border px-3 py-2.5">
          <Text className="text-[14px] font-medium" numberOfLines={1}>
            {d.name}
          </Text>
          <Text className="text-[12.5px] text-text-2" numberOfLines={1}>
            {d.size}
            {d.pages > 1 ? ` · ${W.designs.pages(d.pages)}` : ''}
          </Text>
          <Text className="text-[12.5px] text-text-3" numberOfLines={1}>
            {changed}
          </Text>
        </View>
      </Card>
    </Pressable>
  );
}
