import { APPEAL_DESK_WORDS as W, appealFeeSettled, twilioTicketLink } from '@hfos/core';
import * as React from 'react';
import { TextInput, View } from 'react-native';

import { desk, type Ok } from '@/admin/live';
import { Line, Section } from '@/components/admin/bits';
import { Copy, ExternalLink } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/label';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { errorMessage } from '@/lib/api';
import { copyText } from '@/lib/clipboard';
import { openWeb } from '@/lib/open-web';
import { workerPost } from '@/lib/worker';
import { useColors } from '@/theme';

export type StaffAppeal = NonNullable<Ok<'/v1/queries/registration.appeal.for_staff'>['appeal']>;

/**
 * A ticket that's a business's ask for Twilio to check its IRS letter by hand, on the phone's Support desk: the web's
 * panel (apps/web/src/components/admin/registration-appeal-panel.tsx), in core's words (`APPEAL_DESK_WORDS`), so it can
 * be filed from wherever the support person is (the owner, 2 Dec 2026). Twilio has no API for it and opens no ticket
 * from an email, so the job is: Open Twilio Help, pick the business's subaccount, paste the words, attach the letter,
 * then Sent to Twilio here. Twilio said no tells the business what Twilio answered. Twilio approving needs nothing:
 * the worker sees the brand approved on its next check and closes the appeal by itself.
 */
export function AppealCard({ appeal, onChanged }: { appeal: StaffAppeal; onChanged: () => void }) {
  const colors = useColors();
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState<'sent' | 'no' | 'letter' | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const r = appeal.reading;
  const paid = appealFeeSettled(appeal.feeStatus);
  const open = appeal.status === 'waiting' || appeal.status === 'sent';

  const openLetter = async () => {
    setBusy('letter');
    try {
      const { url } = await workerPost<{ url: string }>('/v1/telephony/irs-letter/link', {
        workspaceId: appeal.workspaceId,
        letterId: appeal.letterId,
        appealId: appeal.appealId,
      });
      await openWeb(url);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const openTwilio = async () => {
    if (!(await openWeb(twilioTicketLink(appeal.legalName, appeal.forTwilio))))
      toast.error(W.twilioDidntOpen);
  };

  const decide = async (what: 'sent' | 'no') => {
    const text = note.trim();
    if (what === 'no' && !text) {
      setProblem(W.needsAnswer);
      return;
    }
    setBusy(what);
    setProblem(null);
    try {
      const body = { appealId: appeal.appealId, ...(text ? { note: text } : {}) };
      if (what === 'sent') await desk('/v1/commands/registration.appeal.mark_sent', body);
      else await desk('/v1/commands/registration.appeal.turn_down', { ...body, note: text });
      setNote('');
      toast.show(what === 'sent' ? W.markedSent : W.markedNo);
      onChanged();
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title={W.title}
      detail={W.about(appeal.businessName, appeal.automatic)}
      testID="ticket-appeal"
    >
      <View className="rounded-control bg-card-2 px-3 py-2">
        <Text className="text-[13.5px] leading-[19px]" testID="ticket-appeal-status">
          {W.status[appeal.status]}
          {appeal.note ? ` ${W.note(appeal.note)}` : ''}
        </Text>
      </View>

      {appeal.status === 'waiting' ? (
        <View className="gap-1.5" testID="ticket-appeal-steps">
          {W.steps(appeal.accountSid).map((step, i) => (
            <Text key={step} selectable className="text-[13.5px] leading-[19px] text-text-2">
              {i + 1}. {step}
            </Text>
          ))}
          <Button
            variant="secondary"
            size="md"
            icon={ExternalLink}
            onPress={() => void openTwilio()}
            testID="appeal-open-twilio"
          >
            {W.openTwilio}
          </Button>
        </View>
      ) : null}

      <View className="gap-2">
        <Text className="text-[13.5px] font-semibold">{W.letterHeading}</Text>
        <Line label={W.rows.letter} value={W.letterWords(r.kind, r.issuedOn)} />
        <Line label={W.rows.nameOnIt} value={r.legalName ?? W.notFound} />
        <Line label={W.rows.einOnIt} value={r.ein ?? W.notFound} />
        <Line label={W.rows.nameSent} value={appeal.legalName} />
        {appeal.ein ? <Line label={W.rows.einSent} value={appeal.ein} /> : null}
        {appeal.brandSid ? <Line label={W.rows.brand} value={appeal.brandSid} /> : null}
        {appeal.accountSid ? <Line label={W.rows.subaccount} value={appeal.accountSid} /> : null}
        {appeal.rejectionReason ? (
          <Line label={W.rows.reason} value={appeal.rejectionReason} />
        ) : null}
        <Line
          label={W.rows.fee}
          value={appeal.feeStatus ? (W.fee[appeal.feeStatus] ?? appeal.feeStatus) : W.noFee}
          testID="ticket-appeal-fee"
        />
        <Button
          variant="secondary"
          size="md"
          icon={ExternalLink}
          loading={busy === 'letter'}
          onPress={() => void openLetter()}
          testID="appeal-open-letter"
        >
          {W.openLetter(appeal.letterName)}
        </Button>
      </View>

      <View className="gap-2">
        <View className="flex-row items-center justify-between gap-2">
          <Text className="text-[13.5px] font-semibold">{W.forTwilio}</Text>
          <Button
            variant="ghost"
            size="sm"
            icon={Copy}
            onPress={() => void copyText(appeal.forTwilio, W.copiedToast)}
            testID="appeal-copy"
          >
            {W.copy}
          </Button>
        </View>
        <View className="rounded-control bg-card-2 p-3">
          <Text selectable className="text-[13px] leading-[19px]" testID="appeal-for-twilio">
            {appeal.forTwilio}
          </Text>
        </View>
      </View>

      {open ? (
        <View className="gap-2">
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            textAlignVertical="top"
            placeholder={W.notePlaceholder(appeal.status === 'waiting' ? 'waiting' : 'sent')}
            placeholderTextColor={colors.text3}
            accessibilityLabel={W.notePlaceholder(appeal.status === 'waiting' ? 'waiting' : 'sent')}
            maxLength={2000}
            className="h-24 rounded-control border border-border-strong bg-card px-3 py-3 font-sans text-[15px] text-text"
            testID="appeal-note"
          />
          {problem ? <FieldError>{problem}</FieldError> : null}
          <View className="flex-row gap-2">
            {appeal.status === 'waiting' ? (
              <Button
                className="flex-1"
                size="md"
                loading={busy === 'sent'}
                disabled={!paid || busy !== null}
                onPress={() => void decide('sent')}
                testID="appeal-mark-sent"
              >
                {W.markSent}
              </Button>
            ) : null}
            <Button
              className="flex-1"
              variant="secondary"
              size="md"
              loading={busy === 'no'}
              disabled={busy !== null}
              onPress={() => void decide('no')}
              testID="appeal-turn-down"
            >
              {W.turnDown}
            </Button>
          </View>
          {appeal.status === 'waiting' && !paid ? (
            <Text className="text-xs text-text-3">{W.waitsForFee}</Text>
          ) : null}
        </View>
      ) : null}
    </Section>
  );
}
