'use client';
/**
 * The IRS letter box (core's `messaging/irs-letter.ts`): the business adds its CP 575 or 147C, the AI reads which
 * letter it is, the legal name, the EIN and the date off it, and the registration checks theirs match. The same box
 * sits on a brand the carriers turned down over its EIN, where the letter goes with the appeal to Twilio.
 *
 * The letter is kept where nobody can open it with their own session: "Open it" asks the worker for a short link.
 */
import {
  dayWords,
  IRS_LETTER_KIND_WORDS,
  IRS_LETTER_MAX_BYTES,
  IRS_LETTER_TYPES,
  IRS_LETTER_WORDS,
} from '@hfos/core';
import { FileText, Loader2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { errorMessage } from '@/lib/api/client';
import { irsLetterLink, readIrsLetter, type IrsLetter } from '@/lib/api/worker';
import { cn } from '@/lib/utils';

/** The file as base64, without the `data:` prefix the browser puts in front. */
function base64Of(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''));
    reader.onerror = () => reject(new Error('That file couldn’t be read. Try again.'));
    reader.readAsDataURL(file);
  });
}

/** What the AI read, in one short line per part: what the business checks against its own answers. */
export function LetterReading({ letter }: { letter: IrsLetter }) {
  const r = letter.reading;
  return (
    <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[13px]">
      <dt className="text-text-3">Letter</dt>
      <dd>
        {IRS_LETTER_KIND_WORDS[r.kind]}
        {r.issuedOn ? `, dated ${dayWords(r.issuedOn)}` : ''}
      </dd>
      <dt className="text-text-3">Name</dt>
      <dd>{r.legalName ?? 'Not found on it'}</dd>
      <dt className="text-text-3">EIN</dt>
      <dd>{r.ein ?? 'Not found on it'}</dd>
    </dl>
  );
}

export function IrsLetterBox({
  workspaceId,
  letter,
  onRead,
  className,
}: {
  workspaceId: string;
  /** The letter in use here, or null for none yet. */
  letter: IrsLetter | null;
  onRead: (letter: IrsLetter) => void;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const add = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    if (!(IRS_LETTER_TYPES as readonly string[]).includes(file.type)) {
      setProblem('Add a PDF, or a photo of the letter (JPG, PNG or WebP).');
      return;
    }
    if (file.size > IRS_LETTER_MAX_BYTES) {
      setProblem('That file is over 10 MB. Add a smaller PDF, or a photo of the letter.');
      return;
    }
    setReading(true);
    try {
      const read = await readIrsLetter({
        workspaceId,
        name: file.name.slice(0, 255) || 'IRS letter',
        mimeType: file.type,
        data: await base64Of(file),
      });
      onRead(read);
    } catch (e) {
      setProblem(errorMessage(e));
    } finally {
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };

  const open = async () => {
    if (!letter) return;
    setOpening(true);
    try {
      const { url } = await irsLetterLink({ workspaceId, letterId: letter.letterId });
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setOpening(false);
    }
  };

  return (
    <div
      className={cn('rounded-card border border-border bg-card-2 p-3.5', className)}
      data-testid="irs-letter-box"
    >
      <input
        ref={input}
        type="file"
        accept={IRS_LETTER_TYPES.join(',')}
        className="hidden"
        data-testid="irs-letter-file"
        onChange={(e) => void add(e.target.files?.[0])}
      />
      {letter ? (
        <div className="flex items-start gap-3">
          <FileText className="mt-0.5 size-4 shrink-0 text-text-3" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{letter.name}</p>
            <LetterReading letter={letter} />
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={open} disabled={opening}>
                {opening ? <Loader2 className="size-3.5 animate-spin" /> : null}
                Open it
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => input.current?.click()}
                disabled={reading}
              >
                {IRS_LETTER_WORDS.again}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <div>
          <p className="text-[13px] font-medium">{IRS_LETTER_WORDS.title}</p>
          <p className="mt-0.5 text-[13px] text-text-2">{IRS_LETTER_WORDS.hint}</p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2.5"
            onClick={() => input.current?.click()}
            disabled={reading}
          >
            {reading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Upload className="size-3.5" />
            )}
            {reading ? IRS_LETTER_WORDS.reading : IRS_LETTER_WORDS.pick}
          </Button>
          <p className="mt-2 text-[12px] text-text-3">{IRS_LETTER_WORDS.lost}</p>
        </div>
      )}
      {letter && reading ? (
        <p className="mt-2 flex items-center gap-1.5 text-[13px] text-text-2">
          <Loader2 className="size-3.5 animate-spin" /> {IRS_LETTER_WORDS.reading}
        </p>
      ) : null}
      {problem ? (
        <p className="mt-2 text-[13px] text-danger-text" role="alert">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
