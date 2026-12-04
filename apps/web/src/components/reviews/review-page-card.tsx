'use client';
/**
 * The business's own review page on Reviews: the link to send, a QR code for the counter or a truck door, and
 * whether its "Post on Google" button has somewhere to go (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md part 1): the
 * link in Settings → Workspace, or Google's own once Google is connected (part 3).
 */
import { reviewPagePath, settingEntry, settingHref } from '@hfos/core';
import { Download, ExternalLink, MessageSquareHeart } from 'lucide-react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';
import { CopyField } from '@/components/ui/copy-field';
import { usePublicOrigin } from '@/lib/use-origin';

/** Where a setting is, as settings search opens it. */
const hrefOf = (workspaceId: string, key: string): string => {
  const entry = settingEntry(key);
  return entry ? settingHref(workspaceId, entry) : `/app/w/${workspaceId}/settings`;
};

export function ReviewPageCard({
  workspaceId,
  site,
  googleLink,
  brandedOrigin,
  canEditLink,
}: {
  workspaceId: string;
  site: string | null;
  googleLink: string | null;
  /** Their own domain when one is serving (M17): the link to copy and the QR code are on it. */
  brandedOrigin: string | null;
  /** Whether this person may set the review link (Settings → Workspace). */
  canEditLink: boolean;
}) {
  const origin = usePublicOrigin(brandedOrigin);
  const link = site && origin ? `${origin}${reviewPagePath(site)}` : null;
  const [qr, setQr] = useState<string | null>(null);

  useEffect(() => {
    // Wait for the real origin: a QR code made from a relative path sends whoever scans it nowhere.
    if (!link) return;
    void QRCode.toDataURL(link, { margin: 1, width: 512 })
      .then(setQr)
      .catch(() => setQr(null));
  }, [link]);

  return (
    <Card className="space-y-3 p-4" data-testid="review-page-card">
      <div className="flex items-start gap-3">
        <MessageSquareHeart className="mt-0.5 size-5 shrink-0 text-text-3" strokeWidth={1.75} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[14px] font-medium text-text">Your review page</h2>
          <p className="mt-0.5 text-[12.5px] text-text-3">
            Send it to customers, or show the QR code. They pick stars and post a review here
            {googleLink ? ' or on Google' : ''}. Anyone who picks 1 to 3 stars can also tell you
            privately first, and you get a task to get back to them.
          </p>
        </div>
      </div>
      {link ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1 space-y-2">
            <CopyField value={link} label="Copy the link" copied="Copied the link" />
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text"
              data-testid="review-page-open"
            >
              Open it <ExternalLink className="size-3.5" aria-hidden />
            </a>
          </div>
          {qr ? (
            <div className="flex items-center gap-3">
              {/* A data: URL made in this browser: no loader, no request. */}
              <img
                src={qr}
                alt="QR code for your review page"
                className="size-24 rounded-card border border-border"
                data-testid="review-page-qr"
              />
              <a
                href={qr}
                download={`${site}-review-qr.png`}
                className="inline-flex h-9 items-center gap-2 rounded-control border border-border-strong bg-card px-3 text-sm font-medium text-text shadow-1 hover:bg-card-2"
              >
                <Download className="size-4" strokeWidth={1.75} />
                Download
              </a>
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-[13px] text-text-2">
          Your pages don’t have a web address yet. Set one in{' '}
          <Link
            href={hrefOf(workspaceId, 'calendars.booking_site')}
            className="font-medium text-accent-text"
          >
            Settings → Calendars → Booking site
          </Link>
          , and your review page is ready.
        </p>
      )}
      {!googleLink && (
        <p className="text-[12.5px] text-text-3" data-testid="review-page-no-google">
          {canEditLink ? (
            <>
              To offer Google on it too, connect Google below, or add your Google review link in{' '}
              <Link
                href={hrefOf(workspaceId, 'workspace.review_link')}
                className="font-medium text-accent-text"
              >
                Settings → Workspace
              </Link>
              .
            </>
          ) : (
            'To offer Google on it too, an owner can connect Google below, or add the Google review link in Settings → Workspace.'
          )}
        </p>
      )}
    </Card>
  );
}
