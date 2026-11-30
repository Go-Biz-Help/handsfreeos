/**
 * Postmark over plain HTTPS: sending with the server token (the business's own server's, once it has one), workspace
 * domains and servers with the account token.
 */
import { scryptSync } from 'node:crypto';
import { INBOUND_MX_HOST, ownershipHost } from '@hfos/core';
import { cnameInDns, dkimInDns, mxInDns, systemDns, tokenInDns, type DnsLookup } from './dns';
import { lookUp, lookUpName, systemNameServers } from './hosts';
import {
  EmailError,
  mailbox,
  SERVER_REFUSALS,
  type DomainState,
  type EmailDomains,
  type EmailServers,
  type EmailTransport,
} from './transport';

const API = 'https://api.postmarkapp.com';

interface Token {
  readonly header: 'X-Postmark-Server-Token' | 'X-Postmark-Account-Token';
  readonly value: string;
}

/**
 * How long Postmark has to answer: an email goes out from inside the outbox's transaction, as a text does
 * (telephony/twilio.ts), and Node's own limit is five minutes. A minute, since an email may carry attachments. One
 * that runs out is thrown as any failure to reach Postmark is, and retried the same.
 */
const CALL_MS = 60_000;

/** 4xx answers about the request (a bad address, a stopped recipient) are permanent; auth, throttling and outages retry. */
async function call<T>(
  token: Token,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    signal: AbortSignal.timeout(CALL_MS),
    headers: {
      Accept: 'application/json',
      [token.header]: token.value,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => ({}))) as { ErrorCode?: number; Message?: string };
  if (!res.ok || (json.ErrorCode ?? 0) !== 0) {
    const permanent =
      res.status === 422 ||
      (res.status >= 400 && res.status < 500 && ![401, 408, 429].includes(res.status));
    throw new EmailError(
      json.Message ?? `Postmark answered ${res.status}`,
      String(json.ErrorCode ?? res.status),
      permanent,
      res.status,
    );
  }
  return json as T;
}

interface PostmarkDomain {
  ID: number;
  Name: string;
  DKIMVerified: boolean;
  DKIMHost: string;
  DKIMTextValue: string;
  DKIMPendingHost: string;
  DKIMPendingTextValue: string;
  ReturnPathDomain: string;
  ReturnPathDomainVerified: boolean;
  ReturnPathDomainCNAMEValue: string;
}

/** The records to show: a new or rotating DKIM key is the pending one. */
const stateOf = (d: PostmarkDomain): DomainState => ({
  providerDomainId: String(d.ID),
  dkimHost: d.DKIMPendingHost || d.DKIMHost || null,
  dkimValue: d.DKIMPendingTextValue || d.DKIMTextValue || null,
  returnPathHost: d.ReturnPathDomain || null,
  returnPathValue: d.ReturnPathDomainCNAMEValue || 'pm.mtasv.net',
  dkimVerified: !!d.DKIMVerified,
  returnPathVerified: !!d.ReturnPathDomainVerified,
});

/**
 * Postmark keeps DKIM "verified" once it ever was, even after the record is removed, so what it calls verified
 * is looked up in DNS too (the key that signs now, not a pending one). Only a definite "not there" turns a check
 * off; a lookup that fails trusts Postmark.
 */
async function confirmedInDns(d: PostmarkDomain, dns: DnsLookup): Promise<DomainState> {
  const state = stateOf(d);
  const [dkim, returnPath] = await Promise.all([
    state.dkimVerified && d.DKIMHost && d.DKIMTextValue
      ? dkimInDns(dns, d.DKIMHost, d.DKIMTextValue)
      : null,
    state.returnPathVerified && d.ReturnPathDomain
      ? cnameInDns(dns, d.ReturnPathDomain, d.ReturnPathDomainCNAMEValue || 'pm.mtasv.net')
      : null,
  ]);
  return {
    ...state,
    dkimVerified: state.dkimVerified && dkim !== false,
    returnPathVerified: state.returnPathVerified && returnPath !== false,
  };
}

export function createPostmark(opts: {
  serverToken: string;
  accountToken: string | null;
  stream: string;
  /** The Broadcasts stream campaign email goes on; null until one is set up in Postmark. */
  broadcastStream?: string | null;
  /** DNS lookups for the domain checks (the system resolver unless a test passes its own). */
  dns?: DnsLookup;
  /** A domain's name servers, for where its DNS is managed (the system resolver unless a test passes its own). */
  nameServers?: (domain: string) => Promise<string[]>;
  /**
   * Where each receiving domain's server posts its mail (M19): our inbound webhook, with the basic auth Postmark
   * sends. Null leaves receiving at a business's own domain unavailable.
   */
  inboundHookUrl?: string | null;
  /**
   * Where each business's own server posts its delivery, bounce and complaint events (Postmark Part O): our events
   * webhook, with the basic auth Postmark sends. Null leaves businesses on the shared server.
   */
  eventsHook?: { url: string; user: string; password: string } | null;
  /**
   * How many servers the account's plan allows (Pro: 10), or null for no limit (Platform). Businesses' own servers
   * leave the last `RECEIVING_ROOM` of them for receiving domains.
   */
  serverLimit?: number | null;
}): { transport: EmailTransport; domains: EmailDomains; servers: EmailServers | null } {
  const server: Token = { header: 'X-Postmark-Server-Token', value: opts.serverToken };
  const serverToken = (value: string): Token => ({ header: 'X-Postmark-Server-Token', value });
  const account = (): Token => {
    if (!opts.accountToken)
      throw new EmailError('POSTMARK_ACCOUNT_TOKEN is not set', 'no_account_token', false);
    return { header: 'X-Postmark-Account-Token', value: opts.accountToken };
  };
  const dns = opts.dns ?? systemDns;
  const getDomain = async (id: string) =>
    stateOf(await call<PostmarkDomain>(account(), 'GET', `/domains/${id}`));
  const hook = opts.eventsHook ?? null;
  let hookDigest: string | null = null;
  /** The business's server, found by its id at the end of its name (the business's name may have changed). */
  const findSending = async (workspaceId: string): Promise<PostmarkServer | null> => {
    const list = await call<{ Servers: PostmarkServer[] }>(
      account(),
      'GET',
      `/servers?count=100&offset=0&name=${encodeURIComponent(workspaceId)}`,
    );
    return list.Servers.find((s) => s.Name.endsWith(` · ${workspaceId}`)) ?? null;
  };
  const tokenOf = async (s: PostmarkServer): Promise<string> => {
    const token =
      s.ApiTokens?.[0] ??
      (await call<PostmarkServer>(account(), 'GET', `/servers/${s.ID}`)).ApiTokens?.[0];
    if (!token) throw new EmailError(`Postmark server ${s.ID} has no API token`, 'no_token', false);
    return token;
  };

  return {
    transport: {
      name: 'postmark',
      async send(email) {
        if (email.bulk && !opts.broadcastStream)
          throw new EmailError('POSTMARK_BROADCAST_STREAM is not set', 'broadcast_not_ready', true);
        // The business's own server, except for campaign email while it has no Broadcasts stream of its own.
        const own =
          email.server && (!email.bulk || email.server.broadcastStream) ? email.server : null;
        const stream = email.bulk
          ? (own?.broadcastStream ?? opts.broadcastStream)
          : own
            ? OWN_STREAM
            : opts.stream;
        const token = own ? serverToken(own.token) : server;
        const res = await call<{ MessageID: string }>(token, 'POST', '/email', {
          From: mailbox(email.from.name, email.from.address),
          To: email.to.join(', '),
          ...(email.cc.length > 0 ? { Cc: email.cc.join(', ') } : {}),
          ...(email.replyTo ? { ReplyTo: email.replyTo } : {}),
          Subject: email.subject,
          TextBody: email.text,
          HtmlBody: email.html,
          // Our own Message-ID and thread headers, so replies find their conversation.
          Headers: [
            { Name: 'Message-ID', Value: email.messageIdHeader },
            ...(email.inReplyTo ? [{ Name: 'In-Reply-To', Value: email.inReplyTo }] : []),
            ...(email.references.length > 0
              ? [{ Name: 'References', Value: email.references.join(' ') }]
              : []),
            ...(email.headers ?? []).map((h) => ({ Name: h.name, Value: h.value })),
          ],
          Metadata: email.metadata,
          MessageStream: stream,
          TrackOpens: false,
          TrackLinks: 'None',
          ...(email.attachments.length > 0
            ? {
                Attachments: email.attachments.map((a) => ({
                  Name: a.name,
                  Content: a.content.toString('base64'),
                  ContentType: a.contentType,
                  ...(a.contentId ? { ContentID: `cid:${a.contentId}` } : {}),
                })),
              }
            : {}),
        });
        return { providerMessageId: res.MessageID, messageIdHeader: email.messageIdHeader };
      },
    },
    domains: {
      async create(domain) {
        try {
          return stateOf(
            await call<PostmarkDomain>(account(), 'POST', '/domains', {
              Name: domain,
              ReturnPathDomain: `pm-bounces.${domain}`,
            }),
          );
        } catch (e) {
          // 512: already created (a retry after a crash). Find it by name instead.
          if (!(e instanceof EmailError && e.code === '512')) throw e;
          const list = await call<{ Domains: { ID: number; Name: string }[] }>(
            account(),
            'GET',
            '/domains?count=500&offset=0',
          );
          const found = list.Domains.find((d) => d.Name.toLowerCase() === domain.toLowerCase());
          if (!found) throw e;
          return getDomain(String(found.ID));
        }
      },
      get: getDomain,
      async verify(id) {
        for (const step of ['verifyDkim', 'verifyReturnPath'])
          try {
            await call(account(), 'PUT', `/domains/${id}/${step}`);
          } catch (e) {
            // Records not in DNS yet: the state below says which.
            if (!(e instanceof EmailError && e.permanent)) throw e;
          }
        return confirmedInDns(await call<PostmarkDomain>(account(), 'GET', `/domains/${id}`), dns);
      },
      async remove(id) {
        try {
          await call(account(), 'DELETE', `/domains/${id}`);
        } catch (e) {
          if (!(e instanceof EmailError && (e.code === '510' || e.httpStatus === 404))) throw e;
        }
      },
      receives: (domain) => mxInDns(dns, domain, INBOUND_MX_HOST),
      owns: (domain, token) => tokenInDns(dns, ownershipHost(domain), token),
      async hosts(domain) {
        // As its own name servers give them now, like `receives`: the last step lists the old records still to
        // delete, and one deleted a minute ago must not read as still there.
        const [mxRecords, ns] = await Promise.all([
          lookUp(() => dns.mxNow(domain)),
          lookUpName(() => (opts.nameServers ?? systemNameServers)(domain)),
        ]);
        return {
          mx: mxRecords?.map((r) => r.exchange) ?? null,
          ns: ns.found,
          mxRecords,
          // No such name: its name servers and its mail records both say so.
          missing: ns.missing && mxRecords?.length === 0,
        };
      },
      async openInbound(domain) {
        if (!opts.inboundHookUrl)
          throw new EmailError('WORKER_PUBLIC_URL is not set', 'no_inbound_hook', false);
        // Only receiving: no sending, no raw copies, and the spam filter refusing only the worst (our own
        // folders sort the rest, from the score it adds).
        const settings = {
          InboundDomain: domain,
          InboundHookUrl: opts.inboundHookUrl,
          InboundSpamThreshold: INBOUND_SPAM_THRESHOLD,
          RawEmailEnabled: false,
          SmtpApiActivated: false,
        };
        const name = inboundServerName(domain);
        try {
          const made = await call<PostmarkServer>(account(), 'POST', '/servers', {
            Name: name,
            Color: 'Green',
            DeliveryType: 'Live',
            ...settings,
          });
          return String(made.ID);
        } catch (e) {
          // 603: a server by this name already (a retry, or a domain that received before and was unhooked).
          if (!(e instanceof EmailError && e.code === '603')) throw e;
        }
        const list = await call<{ Servers: PostmarkServer[] }>(
          account(),
          'GET',
          `/servers?count=100&offset=0&name=${encodeURIComponent(name)}`,
        );
        const found = list.Servers.find((s) => s.Name === name);
        if (!found)
          throw new EmailError(`No Postmark server named ${name}`, 'no_inbound_server', false);
        await call(account(), 'PUT', `/servers/${found.ID}`, settings);
        return String(found.ID);
      },
      async closeInbound(serverId) {
        try {
          await call(account(), 'DELETE', `/servers/${serverId}`);
          return;
        } catch (e) {
          // Gone already is what we were asking for.
          if (e instanceof EmailError && e.httpStatus === 404) return;
          // 604 and 605: this account may not remove servers through the API. Unhooked, it receives nothing, and
          // the same domain turned on again finds it by its name.
          if (!(e instanceof EmailError && (e.code === '604' || e.code === '605'))) throw e;
        }
        await call(account(), 'PUT', `/servers/${serverId}`, {
          InboundDomain: '',
          InboundHookUrl: '',
        });
      },
    },
    servers: hook && {
      // Kept in the database, so the password goes through a slow key derivation, never a plain hash. Worked out
      // once, the first time it's asked for.
      get hookDigest() {
        hookDigest ??= scryptSync(
          hook.password,
          `hfos-postmark-events:${hook.url}\n${hook.user}`,
          16,
        ).toString('hex');
        return hookDigest;
      },
      async open(workspaceId, businessName) {
        const found = await findSending(workspaceId);
        if (found) return { id: String(found.ID), token: await tokenOf(found) };
        if (opts.serverLimit) {
          const { TotalCount } = await call<{ TotalCount: number }>(
            account(),
            'GET',
            '/servers?count=1&offset=0',
          );
          if (TotalCount >= opts.serverLimit - RECEIVING_ROOM)
            throw new EmailError(
              `${TotalCount} of the plan’s ${opts.serverLimit} Postmark servers are in use, and the last ${RECEIVING_ROOM} are kept for receiving domains`,
              SERVER_REFUSALS.full,
              true,
            );
        }
        try {
          const made = await call<PostmarkServer>(account(), 'POST', '/servers', {
            Name: sendingServerName(businessName, workspaceId),
            Color: 'Blue',
            DeliveryType: 'Live',
            // Only sending, through the API, with nothing tracked: as the shared server sends.
            SmtpApiActivated: false,
            RawEmailEnabled: false,
            TrackOpens: false,
            TrackLinks: 'None',
          });
          return { id: String(made.ID), token: await tokenOf(made) };
        } catch (e) {
          // 603: made a moment ago by another try. Find it.
          if (!(e instanceof EmailError && e.code === '603')) throw e;
        }
        const again = await findSending(workspaceId);
        if (!again)
          throw new EmailError(`No Postmark server for ${workspaceId}`, 'no_sending_server', false);
        return { id: String(again.ID), token: await tokenOf(again) };
      },
      async openBroadcast(token) {
        const id = opts.broadcastStream;
        if (!id) return null;
        const t = serverToken(token);
        // Our own unsubscribe link, footer and List-Unsubscribe headers, as on the shared server (Postmark Part L).
        const subscriptions = { UnsubscribeHandlingType: 'Custom' };
        const { MessageStreams } = await call<{ MessageStreams: PostmarkStream[] }>(
          t,
          'GET',
          '/message-streams?MessageStreamType=Broadcasts&IncludeArchivedStreams=true',
        );
        const found = MessageStreams.find((s) => s.ID === id);
        if (!found) {
          await call(t, 'POST', '/message-streams', {
            ID: id,
            Name: 'Campaigns',
            MessageStreamType: 'Broadcasts',
            SubscriptionManagementConfiguration: subscriptions,
          });
          return id;
        }
        if (found.ArchivedAt) await call(t, 'POST', `/message-streams/${id}/unarchive`);
        if (found.SubscriptionManagementConfiguration?.UnsubscribeHandlingType !== 'Custom')
          await call(t, 'PATCH', `/message-streams/${id}`, {
            SubscriptionManagementConfiguration: subscriptions,
          });
        return id;
      },
      async hookEvents(token, broadcastStream) {
        const t = serverToken(token);
        const auth = { Username: hook.user, Password: hook.password };
        for (const stream of [OWN_STREAM, ...(broadcastStream ? [broadcastStream] : [])]) {
          const { Webhooks } = await call<{ Webhooks: PostmarkWebhook[] }>(
            t,
            'GET',
            `/webhooks?MessageStream=${encodeURIComponent(stream)}`,
          );
          const found = Webhooks.find((w) => w.Url === hook.url);
          if (!found) {
            await call(t, 'POST', '/webhooks', {
              Url: hook.url,
              MessageStream: stream,
              HttpAuth: auth,
              Triggers: {
                Open: { Enabled: false },
                Click: { Enabled: false },
                Delivery: { Enabled: true },
                Bounce: { Enabled: true, IncludeContent: false },
                SpamComplaint: { Enabled: true, IncludeContent: false },
                // Someone unsubscribing through a campaign's link at Postmark (Postmark Part L).
                SubscriptionChange: { Enabled: stream !== OWN_STREAM },
              },
            });
          } else if (
            found.HttpAuth?.Username !== auth.Username ||
            found.HttpAuth?.Password !== auth.Password
          )
            // Hooked up before the webhook password changed.
            await call(t, 'PUT', `/webhooks/${found.ID}`, { HttpAuth: auth });
        }
      },
      async close(serverId) {
        try {
          await call(account(), 'DELETE', `/servers/${serverId}`);
        } catch (e) {
          // Gone already is what we were asking for. 604 and 605: this account may not remove servers through the
          // API, so it stays, sending nothing, until someone deletes it in Postmark.
          if (
            e instanceof EmailError &&
            (e.httpStatus === 404 || e.code === '604' || e.code === '605')
          )
            return;
          throw e;
        }
      },
    },
  };
}

interface PostmarkServer {
  ID: number;
  Name: string;
  InboundDomain?: string;
  ApiTokens?: string[];
}

interface PostmarkStream {
  ID: string;
  ArchivedAt?: string | null;
  SubscriptionManagementConfiguration?: { UnsubscribeHandlingType?: string };
}

interface PostmarkWebhook {
  ID: number;
  Url: string;
  HttpAuth?: { Username?: string; Password?: string } | null;
}

/** Every Postmark server's own one-to-one stream: a business's server sends its one-to-one email there. */
const OWN_STREAM = 'outbound';

/**
 * How many of the plan's servers businesses' own sending servers leave free, for receiving domains (Postmark Part
 * N): a business that can't have its own server still sends, through the shared one, but a domain with no server
 * can't receive at all.
 */
export const RECEIVING_ROOM = 2;

/**
 * Each business's own sending server: its name, for people looking in Postmark, then its id, by which it is found
 * again ("Lone Star HVAC · 3f9a…").
 */
export function sendingServerName(businessName: string, workspaceId: string): string {
  const name = businessName
    .replace(/[^\p{L}\p{N} &'.,-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 30)
    .trim();
  return `${name || 'Business'} · ${workspaceId}`;
}

/**
 * Postmark blocks inbound mail scoring above this before it reaches us (0 to 30). High, so it refuses only the
 * worst: from 5 up, mail is kept in Spam (`SPAM_SCORE` in core), where a person can still find it.
 */
const INBOUND_SPAM_THRESHOLD = 15;

/** Each receiving domain's server, named after it so it is found again. */
export const inboundServerName = (domain: string): string => `Inbound · ${domain}`;
