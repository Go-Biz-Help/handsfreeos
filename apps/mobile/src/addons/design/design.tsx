import {
  PAGE_DRAW_ACTION,
  wordsBackSteps,
  wordsBoxes,
  wordsProblem,
  wordsSteps,
  type DesignPageDrawOutput,
  type PageDrawFor,
  type PhoneWordsBox,
} from '@hfos/core/addons/design/phone';
import { DESIGN_LIMITS } from '@hfos/core/addons/design/doc';
import type { DesignGetOutput, DesignStep } from '@hfos/core/addons/design/schemas';
import { pageSizeOf, pageSizeOn } from '@hfos/core/addons/design/sizes';
import { agoWords, DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import * as React from 'react';
import { Image, useWindowDimensions, View } from 'react-native';

import { change } from '@/changes';
import { ChevronLeft, ChevronRight, Lock, Share } from '@/components/icons';
import { Screen } from '@/components/shell/screen';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { FieldError, Label } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { api, unwrap } from '@/lib/api';
import { workerPost } from '@/lib/worker';

import { NeedsSignal, Note, refusalWords, useDesignAnswer, useDesignContext } from './kit';
import { CantShare, sharePicture } from './share';

/**
 * One design on the phone (docs/designstudio.md, "On the phone"): a page of it as a picture the worker draws, its
 * other pages a press away, Share, and its words.
 *
 * - **Share** sends the page on screen as a sharper picture through the phone's share sheet.
 * - **Words** lists each box of words in the order it's read. Changing one changes what the box says and nothing
 *   else: a change in steps (`design.design.change`), which keeps what the design was as an earlier version first.
 *   Undo, on the toast, puts the words back. Words typed on one page stay typed while another is looked at, and
 *   Save words saves them all.
 * - A locked box shows its words and can't be changed here.
 *
 * It needs signal: the phone keeps none of it.
 */

const DRAW_PATH = `/v1/addons/design/actions/${PAGE_DRAW_ACTION}`;
/** The most room the page's picture takes down the screen, and the screen's own padding either side of it. */
const PAGE_TALLEST = 460;
const SIDES = 24;

const drawPage = (workspaceId: string, designId: string, page: number, what: PageDrawFor) =>
  workerPost<DesignPageDrawOutput>(DRAW_PATH, {
    workspaceId,
    input: { designId, page, for: what },
  });

export function DesignScreen({ designId, page }: { designId: string; page?: string }) {
  const ctx = useDesignContext();
  const ws = ctx.workspaceId;
  const answer = useDesignAnswer<DesignGetOutput>(
    async () =>
      unwrap(
        await api.POST('/v1/queries/design.design.get', { body: { workspaceId: ws, designId } }),
      ),
    `design:${ws}:${designId}`,
    W.title,
  );
  const design = answer.data;
  const pages = design?.doc.pages.length ?? 1;
  const [asked, setAsked] = React.useState(() => Math.max(1, Math.floor(Number(page) || 1)));
  const pageNo = Math.min(asked, pages);
  // The same page drawn again after its words changed: the picture it had stays up until the new one comes.
  const drawn = useDesignAnswer<DesignPageDrawOutput>(
    design ? () => drawPage(ws, designId, pageNo, 'show') : null,
    `design-page:${ws}:${designId}:${pageNo}:${design?.revision ?? 0}`,
    W.title,
    { moreOf: `design-page:${ws}:${designId}:${pageNo}` },
  );

  const [typed, setTyped] = React.useState<Record<string, string>>({});
  const revision = design?.revision ?? null;
  // What's typed is about the design as it was read: once it's read again, the boxes start from what it says now.
  React.useEffect(() => setTyped({}), [revision]);
  const [busy, setBusy] = React.useState<'save' | 'undo' | 'share' | null>(null);
  const { reload } = answer;

  const send = async (
    what: 'save' | 'undo',
    steps: DesignStep[],
    done: () => void,
  ): Promise<void> => {
    setBusy(what);
    try {
      await change('design.design.change', { workspaceId: ws, designId, steps });
      done();
    } catch (e) {
      toast.error(refusalWords(e));
    } finally {
      setBusy(null);
      // Refused or done, the screen shows the design as it is now.
      reload();
    }
  };

  const save = (boxes: readonly PhoneWordsBox[]) => {
    const steps = wordsSteps(boxes, typed);
    if (!steps.length) return;
    const back = wordsBackSteps(boxes, typed);
    void send('save', steps, () =>
      toast.show(W.phone.words.saved(steps.length), {
        action: {
          label: W.phone.words.undo,
          onPress: () => void send('undo', back, () => toast.show(W.phone.words.undone)),
        },
      }),
    );
  };

  const share = async () => {
    setBusy('share');
    try {
      await sharePicture(await drawPage(ws, designId, pageNo, 'share'));
    } catch (e) {
      toast.error(e instanceof CantShare ? e.message : refusalWords(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <DesignView
      design={design}
      error={answer.error}
      loading={answer.loading}
      pageNo={pageNo}
      picture={drawn.data}
      pictureError={drawn.error}
      typed={typed}
      busy={busy}
      online={ctx.online}
      timeZone={ctx.timeZone}
      onPage={setAsked}
      onType={(id, text) => setTyped((t) => ({ ...t, [id]: text }))}
      onSave={save}
      onShare={() => void share()}
      onRetry={reload}
      onRetryPicture={drawn.reload}
    />
  );
}

export function DesignView({
  design,
  error,
  loading,
  pageNo,
  picture,
  pictureError,
  typed,
  busy,
  online,
  timeZone,
  now = Date.now(),
  onPage,
  onType,
  onSave,
  onShare,
  onRetry,
  onRetryPicture,
}: {
  design: DesignGetOutput | null;
  error: string | null;
  loading: boolean;
  /** The page on screen, counted from 1. */
  pageNo: number;
  /** That page as the worker drew it; null while it's being drawn. */
  picture: DesignPageDrawOutput | null;
  pictureError: string | null;
  /** What's been typed over a box's words, by the box's id. */
  typed: Readonly<Record<string, string>>;
  busy: 'save' | 'undo' | 'share' | null;
  online: boolean;
  timeZone: string;
  now?: number;
  onPage: (page: number) => void;
  onType: (boxId: string, text: string) => void;
  /** Saves what's typed, over every page's boxes. */
  onSave: (boxes: readonly PhoneWordsBox[]) => void;
  onShare: () => void;
  onRetry: () => void;
  onRetryPicture: () => void;
}) {
  const { width: screenWide } = useWindowDimensions();
  const size = React.useMemo(() => (design ? pageSizeOf(design) : null), [design]);
  const byPage = React.useMemo(
    () => (design && size ? design.doc.pages.map((_, i) => wordsBoxes(design.doc, i, size)) : []),
    [design, size],
  );
  if (!design || !size) {
    return (
      <Screen title={W.title} leading="back" testID="design-design">
        {error ? (
          <NeedsSignal words={error} onRetry={onRetry} />
        ) : loading ? (
          <Note testID="design-loading">{W.phone.loading}</Note>
        ) : null}
      </Screen>
    );
  }
  const pages = design.doc.pages.length;
  const boxes = byPage[pageNo - 1] ?? [];
  const all = byPage.flat();
  const changed = wordsSteps(all, typed).length;
  const problem = changed ? wordsProblem(all, typed) : null;
  const off = busy !== null || !online;
  // As wide as the screen has room for, and no taller than a story stays in view at: in the shape of the page
  // that's showing, which may be a size of its own.
  const showing = pageSizeOn(design.doc.pages[pageNo - 1], size);
  const ratio = showing.width / showing.height;
  const tall = Math.min((screenWide - SIDES) / ratio, PAGE_TALLEST);
  const frame = { width: Math.round(tall * ratio), height: Math.round(tall) };
  return (
    <Screen title={design.name} leading="back" testID="design-design">
      <View className="items-center">
        <View
          className="items-center justify-center overflow-hidden rounded-card border border-border bg-card-2"
          style={frame}
          testID="design-page"
        >
          {picture ? (
            <Image
              source={{ uri: `data:${picture.mimeType};base64,${picture.data}` }}
              accessibilityLabel={W.phone.pictureOf(design.name, pageNo, pages)}
              accessibilityIgnoresInvertColors
              className="size-full"
              resizeMode="contain"
              testID="design-page-picture"
            />
          ) : pictureError ? (
            <View className="items-center gap-3 px-5">
              <Text className="text-center text-[14px] leading-[20px] text-text-2">
                {pictureError}
              </Text>
              <Button
                size="sm"
                variant="secondary"
                onPress={onRetryPicture}
                testID="design-page-retry"
              >
                {W.phone.tryAgain}
              </Button>
            </View>
          ) : (
            <Text className="text-[13.5px] text-text-3" testID="design-page-drawing">
              {W.phone.drawing}
            </Text>
          )}
        </View>
      </View>
      {pages > 1 ? (
        <View className="flex-row items-center justify-between" testID="design-pager">
          <Button
            size="sm"
            variant="secondary"
            icon={ChevronLeft}
            disabled={pageNo <= 1}
            onPress={() => onPage(pageNo - 1)}
            accessibilityLabel={W.phone.pageBefore}
            testID="design-page-before"
          >
            {W.phone.pageBefore}
          </Button>
          <Text className="text-[13.5px] text-text-2" testID="design-page-count">
            {W.phone.page(pageNo, pages)}
          </Text>
          <Button
            size="sm"
            variant="secondary"
            icon={ChevronRight}
            disabled={pageNo >= pages}
            onPress={() => onPage(pageNo + 1)}
            accessibilityLabel={W.phone.pageNext}
            testID="design-page-next"
          >
            {W.phone.pageNext}
          </Button>
        </View>
      ) : null}
      <View className="gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text className="text-[13px] text-text-2">{design.size}</Text>
          {design.template ? <Badge>{W.phone.template}</Badge> : null}
        </View>
        <Text className="text-[12.5px] text-text-3" testID="design-changed">
          {W.phone.changedBy(
            agoWords(new Date(design.updatedAt), new Date(now), timeZone),
            design.editedBy,
          )}
        </Text>
      </View>
      <Button
        icon={Share}
        loading={busy === 'share'}
        disabled={off && busy !== 'share'}
        onPress={onShare}
        testID="design-share"
      >
        {busy === 'share' ? W.phone.sharing : pages > 1 ? W.phone.sharePage : W.phone.share}
      </Button>
      <Note>{W.phone.shareHint}</Note>
      <Card className="gap-3 p-4" testID="design-words">
        <View className="gap-1">
          <Text className="text-[15px] font-semibold">{W.phone.words.title}</Text>
          <Note>{boxes.length ? W.phone.words.about : W.phone.words.none}</Note>
        </View>
        {boxes.map((box) => (
          <WordsBox
            key={box.id}
            box={box}
            text={typed[box.id] ?? box.text}
            disabled={busy === 'save' || busy === 'undo'}
            onType={(text) => onType(box.id, text)}
          />
        ))}
        {all.length ? (
          <>
            <FieldError testID="design-words-problem">{problem}</FieldError>
            <Button
              variant="secondary"
              loading={busy === 'save' || busy === 'undo'}
              disabled={!changed || problem !== null || (off && busy !== 'save' && busy !== 'undo')}
              onPress={() => onSave(all)}
              testID="design-words-save"
            >
              {W.phone.words.save}
            </Button>
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

/** One box of words: what kind it is, and its words to change. A locked one is shown, and says why it can't be. */
function WordsBox({
  box,
  text,
  disabled,
  onType,
}: {
  box: PhoneWordsBox;
  text: string;
  disabled: boolean;
  onType: (text: string) => void;
}) {
  const label = `design-words-${box.id}-label`;
  return (
    <View className="gap-1.5" testID={`design-words-${box.id}`}>
      <View className="flex-row items-center gap-1.5">
        <Label nativeID={label}>{W.phone.words.kinds[box.kind]}</Label>
        {box.locked ? <Icon as={Lock} className="size-3.5 text-text-3" /> : null}
      </View>
      <Input
        aria-labelledby={label}
        multiline
        className="h-auto min-h-[48px] py-2.5"
        style={{ textAlignVertical: 'top' }}
        value={text}
        onChangeText={onType}
        maxLength={DESIGN_LIMITS.text}
        editable={!box.locked && !disabled}
        invalid={!box.locked && !text.trim()}
        testID={`design-words-input-${box.id}`}
      />
      {box.locked ? <Note testID="design-words-locked">{W.phone.words.locked}</Note> : null}
    </View>
  );
}
