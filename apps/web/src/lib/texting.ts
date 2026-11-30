import { businessAddressOf, callRingsOf, can, ringingPhoneNames } from '@hfos/core';
import type { ApiClient } from '@hfos/api-client';
import type { ComponentProps } from 'react';
import type { TextingPage } from '@/components/settings/texting-page';
import { getMe, getWorkspace, unwrapPage } from '@/lib/api/server';
import { brandedOriginFor } from '@/lib/hosting/branded-origin';
import { requestOrigin } from '@/lib/hosting/request-origin';

/**
 * Everything Settings → Texting & calls shows, for that page and for the setup wizard's number step. Null when
 * this person can't manage the business's channels.
 */
export async function loadTexting(
  api: ApiClient,
  workspaceId: string,
): Promise<ComponentProps<typeof TextingPage> | null> {
  const [
    got,
    status,
    me,
    members,
    ports,
    site,
    widgets,
    forms,
    imports,
    twilio,
    draft,
    guided,
    brandedOrigin,
    origin,
    callRings,
    myPhones,
  ] = await Promise.all([
    getWorkspace(workspaceId),
    api.POST('/v1/queries/phone.setup_status', { body: { workspaceId } }).then(unwrapPage),
    getMe(),
    api.POST('/v1/queries/workspace.members', { body: { workspaceId } }).then(unwrapPage),
    // Numbers being brought from another carrier (M17). Its own query rather than a field on setup_status,
    // because it is `channels.manage` only — the losing carrier's paperwork is not everyone's to see.
    api.POST('/v1/queries/number_port.list', { body: { workspaceId } }).then(unwrapPage),
    // What is already public, for the registration wizard's hosted opt-in: it has to know what it still
    // has to create, and a carrier reviewing the campaign has to be given addresses that actually open.
    api.POST('/v1/queries/booking_site.get', { body: { workspaceId } }).then(unwrapPage),
    api.POST('/v1/queries/chat_widget.list', { body: { workspaceId } }).then(unwrapPage),
    api.POST('/v1/queries/form.list', { body: { workspaceId } }).then(unwrapPage),
    // Numbers already in Twilio on their way here — the business's own account, or GoHighLevel's LC Phone —
    // and the Twilio accounts the organization connected to bring them from.
    api
      .POST('/v1/queries/number_import.list', {
        body: { workspaceId, includeFinished: true },
      })
      .then(unwrapPage),
    api.POST('/v1/queries/twilio_connection.list', { body: { workspaceId } }).then(unwrapPage),
    // The registration's answers as they were left, so the wizard picks up where it stopped.
    api.POST('/v1/queries/registration.get_draft', { body: { workspaceId } }).then(unwrapPage),
    // The guided phone setup's answers, when it was started and left: the page offers to carry on. Only an offer,
    // so a read that fails leaves it out rather than taking the whole page down with it (the API ships some
    // minutes after this app does, and until then it has no such route).
    api.POST('/v1/queries/guided_setup.get_draft', { body: { workspaceId, setup: 'phone' } }).then(
      (r) => r.data ?? null,
      () => null,
    ),
    // Where the business's simple page is, for a business without a website of its own.
    brandedOriginFor(api, workspaceId),
    requestOrigin(),
    // Where calls ring for them, at the top (for the founder in a customer's business, its owner's), and who is
    // "you" in the number's team list. Only for that card, so a failed read leaves it out.
    api.POST('/v1/queries/call_rings.get', { body: { workspaceId } }).then(
      (r) => r.data ?? null,
      () => null,
    ),
    // The phones they're signed in on, for that card's app row: which can ring. A failed read leaves it out too.
    api.POST('/v1/queries/push_device.list', { body: {} }).then(
      (r) => r.data ?? null,
      () => null,
    ),
  ]);
  if (!can(got.workspace.permissions, 'channels.manage')) return null;
  // Everyone who works the inbox, for choosing who each number rings (M17).
  const inbox = members.members.filter((m) => can(m.permissions, 'inbox.use'));
  const people = inbox.map((m) => ({
    userId: m.userId,
    name: m.fullName.trim() || m.email,
  }));
  // A paused widget is not a page a reviewer can open, and a form that was never published is not either,
  // so neither counts as a live surface however recently it was made.
  // With more than one chat, the one offering the box to get texts is the registration's.
  const liveWidget =
    widgets.items.find((w) => !w.paused && w.smsConsent) ??
    widgets.items.find((w) => !w.paused) ??
    null;
  const liveForm = forms.items.find((f) => f.status === 'live') ?? null;
  const settings = (got.workspace.settings ?? {}) as Record<string, unknown>;
  // Settings → Workspace's website, which setup's quick questions fill in too. Without one, the business's simple
  // page is its website: the start page of its own domain once that's serving, or the booking page's address.
  const website = typeof settings['website'] === 'string' ? settings['website'] || null : null;
  const page = site.site?.page
    ? (brandedOrigin ?? (origin ? `${origin}${site.site.path}` : null))
    : null;
  return {
    workspaceId,
    businessName: got.workspace.name,
    industry: got.workspace.industry,
    businessWebsite: website ?? page,
    // Setup's address, which a first registration starts from.
    businessAddress: businessAddressOf(settings),
    status,
    me: { fullName: me.user.fullName, email: me.user.email },
    // Where calls ring for them (call_rings.set), and who they are in the number's team list.
    rings: {
      ...(callRings ?? {
        person: { userId: me.user.id, name: me.user.fullName, yours: true },
        rings: callRingsOf(me.user.settings, workspaceId),
        cell: null,
      }),
      // This browser's person's phones: only theirs to show, never the founder's in place of the owner's.
      phones:
        myPhones && (callRings?.person.yours ?? true) ? ringingPhoneNames(myPhones.devices) : null,
    },
    people,
    ports: ports.ports,
    portsFromMigration: ports.fromMigration,
    imports: imports.imports,
    importsFromMigration: imports.fromMigration,
    twilio,
    inboxPerPerson: got.workspace.inboxPerPerson,
    registrationDraft: draft.answers,
    guidedDraft: guided?.answers && guided.savedAt ? { savedAt: guided.savedAt } : null,
    surfaces: {
      siteSlug: site.site?.slug ?? null,
      chatPublicKey: liveWidget?.publicKey ?? null,
      // The registration's chat: whether it already asks for details with the texts box, its sites, and whether
      // it's been seen on them.
      chat: liveWidget
        ? {
            id: liveWidget.id,
            smsConsent: liveWidget.smsConsent,
            askFor: liveWidget.askFor,
            allowedOrigins: liveWidget.allowedOrigins,
            install: liveWidget.install,
          }
        : null,
      contactFormSlug: liveForm?.slug ?? null,
      bookingEnabled: site.site?.enabled ?? false,
      // The chat's code loads from the business's own domain once one is serving, as Settings → Website chat's does.
      snippetOrigin: brandedOrigin,
      // For "Email your web person": the forms a website could show, and every chat (hidden ones too) for its switch.
      liveForms: forms.items
        .filter((f) => f.status === 'live' && f.mode === 'form')
        .map((f) => ({ formId: f.formId, name: f.name, embedOrigins: f.embedOrigins })),
      chats: widgets.items.map((w) => ({
        id: w.id,
        allowedOrigins: w.allowedOrigins,
        smsConsent: w.smsConsent,
        paused: w.paused,
        hiddenUntilTexting: w.hiddenUntilTexting,
      })),
    },
  };
}
