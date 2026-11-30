import { can, lookOf } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EmailPage } from '@/components/settings/email-page';
import { apiServer, getWorkspace, unwrapPage } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Email' };

/** Owners and admins set up the workspace's sending address, its own domain and connected mailboxes here. */
export default async function EmailSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ workspaceId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { workspaceId } = await params;
  // Coming back from Microsoft's or Google's sign-in: how it went.
  const { mailbox } = await searchParams;
  const { api, userId } = await apiServer();
  const got = await getWorkspace(workspaceId);
  if (!can(got.workspace.permissions, 'channels.manage')) notFound();
  const [status, blocked, unmatched, senderRules, members, tags, signature] = await Promise.all([
    api.POST('/v1/queries/email.setup_status', { body: { workspaceId } }).then(unwrapPage),
    api
      .POST('/v1/queries/email_suppression.list', { body: { workspaceId, limit: 50 } })
      .then(unwrapPage),
    api
      .POST('/v1/queries/email.unmatched_list', { body: { workspaceId, limit: 50 } })
      .then(unwrapPage),
    api.POST('/v1/queries/email_sender_rule.list', { body: { workspaceId } }).then(unwrapPage),
    api.POST('/v1/queries/workspace.members', { body: { workspaceId } }).then(unwrapPage),
    api.POST('/v1/queries/tag.list', { body: { workspaceId } }).then(unwrapPage),
    api.POST('/v1/queries/email_signature.get', { body: { workspaceId } }).then(unwrapPage),
  ]);
  // Everyone who works the inbox can be given an address of their own (M19).
  const people = members.members
    .filter((m) => can(m.permissions, 'inbox.use'))
    .map((m) => ({ userId: m.userId, name: m.fullName.trim() || m.email }));
  return (
    <>
      <EmailPage
        workspaceId={workspaceId}
        status={status}
        blocked={blocked.items}
        unmatched={unmatched.items}
        senderRules={senderRules.items}
        people={people}
        myUserId={userId}
        tags={tags.tags}
        mailboxResult={typeof mailbox === 'string' ? mailbox : null}
        look={lookOf(got.workspace.settings)}
        canChangeLook={can(got.workspace.permissions, 'workspace.update')}
        signature={signature}
      />
    </>
  );
}
