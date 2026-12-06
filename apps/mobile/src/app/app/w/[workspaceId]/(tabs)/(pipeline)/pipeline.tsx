import { pipelineSummary, PIPELINE_WORDS, type LeadCard } from '@hfos/core';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import * as React from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';

import { ChevronDown } from '@/components/icons';
import { LeadCardView, StageChips, StageEmpty, StageTotals } from '@/components/pipeline/bits';
import { businessHref, useBusiness } from '@/components/shell/business-context';
import type { ColumnChoice } from '@/components/shell/duo-header';
import { Screen, useAppleBar } from '@/components/shell/screen';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useNow } from '@/inbox/use-inbox';
import { useTwoPanes } from '@/lib/duo';
import { useBoard } from '@/pipeline/use-pipeline';

/** A Pipeline that can't draw shows why, and the other tabs still work. */
export { ScreenError as ErrorBoundary } from '@/components/shell/screen-error';

/**
 * The Pipeline tab. A board can't fit a phone, so it is one stage at a time with chips along the top that say how many
 * leads each holds (the canvas). Everything is read from the phone's copy, and the list is virtualized so the largest
 * business stays smooth.
 *
 * The iPhone Duo's inner screen fits a board (src/lib/duo.ts): every stage is a column, side by side, as on the web,
 * four across and the rest a swipe away.
 */
export default function Pipeline() {
  const { business } = useBusiness();
  const params = useLocalSearchParams<{ pipeline?: string; stage?: string }>();
  const [pipelineId, setPipelineId] = React.useState<string | null>(params.pipeline ?? null);
  const board = useBoard(pipelineId);
  const [stageId, setStageId] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState(false);
  const now = useNow(60_000);
  const board4 = useTwoPanes();
  // On the iPhone Duo the pipeline and its stage are picked from one button in the column down the edge.
  const appleBar = useAppleBar();

  // The first open stage, until someone picks another; a new pipeline starts at its own first stage.
  const stages = board.stages;
  const current =
    stages.find((s) => s.id === stageId) ?? stages.find((s) => s.kind === 'open') ?? stages[0];

  const open = React.useCallback(
    (id: string) => router.push(businessHref(business.id, `leads/${id}`) as Href),
    [business.id],
  );
  const renderItem = React.useCallback(
    ({ item }: { item: LeadCard }) => (
      <LeadCardView lead={item} nextAction={item.nextAction} now={now} onPress={open} />
    ),
    [now, open],
  );

  const pick: ColumnChoice[] = [
    ...(board.pipelines.length > 1
      ? [
          {
            label: 'Pipeline',
            group: board.pipelines.map((p) => ({
              label: p.name,
              on: p.id === board.pipeline?.id,
              onPress: () => {
                setPipelineId(p.id);
                setStageId(null);
              },
            })),
          },
        ]
      : []),
    // The inner screen shows every stage side by side.
    ...(board4 || !stages.length
      ? []
      : [
          {
            label: 'Stage',
            group: stages.map((st) => ({
              label: `${st.name} · ${st.count}`,
              on: st.id === current?.id,
              onPress: () => setStageId(st.id),
            })),
          },
        ]),
  ];

  return (
    <Screen
      title={PIPELINE_WORDS.title}
      testID="pipeline"
      scroll={false}
      column={
        appleBar && pick.length
          ? [
              {
                label: current && !board4 ? current.name : (board.pipeline?.name ?? 'Pipeline'),
                sf: 'rectangle.split.3x1',
                testID: 'pipeline-pick',
                keep: true,
                choices: pick,
              },
            ]
          : undefined
      }
    >
      <View className="gap-2.5 border-b border-border bg-card px-3.5 pb-3 pt-3">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="min-w-0 flex-1 text-[13px] text-text-2" testID="pipeline-summary">
            {pipelineSummary(board.openCount, board.openValueCents)}
          </Text>
          {board.pipelines.length > 1 && !appleBar ? (
            <Pressable
              role="button"
              onPress={() => setPicking(true)}
              className="min-h-11 flex-row items-center gap-1.5 px-1"
              testID="pipeline-switch"
            >
              <Text className="text-[13px] font-medium text-accent-text">
                {board.pipeline?.name ?? ''}
              </Text>
              <Icon as={ChevronDown} className="size-4 text-accent-text" />
            </Pressable>
          ) : null}
        </View>
        {board4 ? null : (
          <>
            {appleBar ? null : (
              <StageChips
                stages={stages.map((s) => ({ id: s.id, name: s.name, count: s.count }))}
                stageId={current?.id ?? null}
                onChange={setStageId}
              />
            )}
            {current ? <StageTotals count={current.count} valueCents={current.valueCents} /> : null}
          </>
        )}
      </View>

      {board4 && stages.length ? (
        <Board stages={stages} renderItem={renderItem} />
      ) : (
        <FlatList
          data={current ? [...current.leads] : []}
          keyExtractor={(lead) => lead.id}
          renderItem={renderItem}
          contentContainerClassName="gap-2.5 p-3 pb-8"
          initialNumToRender={10}
          windowSize={7}
          keyboardShouldPersistTaps="handled"
          testID="pipeline-list"
          ListEmptyComponent={
            board.loading ? null : current ? (
              <StageEmpty name={current.name} />
            ) : (
              <View className="items-center gap-1 py-10" testID="pipeline-empty">
                <Text className="text-[15px] font-semibold">{PIPELINE_WORDS.noLeadsTitle}</Text>
                <Text className="px-6 text-center text-[13px] text-text-2">
                  {PIPELINE_WORDS.noLeadsBody}
                </Text>
              </View>
            )
          }
        />
      )}

      <Sheet
        open={picking}
        onClose={() => setPicking(false)}
        title="Pipeline"
        testID="pipeline-sheet"
      >
        <View className="gap-1">
          {board.pipelines.map((p) => (
            <Pressable
              key={p.id}
              role="button"
              onPress={() => {
                setPipelineId(p.id);
                setStageId(null);
                setPicking(false);
              }}
              className="min-h-14 justify-center rounded-menu px-3"
              testID={`pipeline-${p.name}`}
            >
              <Text className="text-[15px]">{p.name}</Text>
            </Pressable>
          ))}
        </View>
      </Sheet>
    </Screen>
  );
}

type Stage = ReturnType<typeof useBoard>['stages'][number];

/** The widest board shows four stages across; a column is never narrower than a lead's card reads well at. */
const ACROSS = 4;
const MIN_COLUMN = 220;

/** Every stage as a column, side by side (the Duo's inner screen): its name, count and value, then its leads. */
function Board({
  stages,
  renderItem,
}: {
  stages: readonly Stage[];
  renderItem: ({ item }: { item: LeadCard }) => React.ReactElement;
}) {
  const [width, setWidth] = React.useState(0);
  const column = Math.max(MIN_COLUMN, (width - 12) / Math.min(stages.length, ACROSS) - 12);
  return (
    <ScrollView
      horizontal
      className="flex-1"
      contentContainerClassName="gap-3 p-3"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      testID="pipeline-board"
    >
      {width
        ? stages.map((stage) => (
            <View
              key={stage.id}
              style={{ width: column }}
              className="gap-2"
              testID={`pipeline-column-${stage.id}`}
            >
              <View className="gap-0.5 px-1">
                <Text numberOfLines={1} className="text-[15px] font-semibold">
                  {`${stage.name} · ${stage.count}`}
                </Text>
                <StageTotals count={stage.count} valueCents={stage.valueCents} />
              </View>
              <FlatList
                data={[...stage.leads]}
                keyExtractor={(lead) => lead.id}
                renderItem={renderItem}
                contentContainerClassName="gap-2.5 pb-8"
                initialNumToRender={6}
                windowSize={5}
                ListEmptyComponent={<StageEmpty name={stage.name} />}
              />
            </View>
          ))
        : null}
    </ScrollView>
  );
}
