import { ADDON_OFFER_WORDS } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AddonPricesAdmin } from '@/components/admin/addon-prices-admin';
import { apiServer, unwrap } from '@/lib/api/server';

export const metadata: Metadata = { title: ADDON_OFFER_WORDS.title };

/**
 * Admin → Add-on prices (20261027040200, the owner's ask of 2026-12-03): what each add-on costs monthly and yearly, its
 * free trial and any sale, whether businesses can add it, its badge, and where it sits on every business's Add-ons
 * page. On the web only, like Money. For staff who manage add-ons (`platform.addons.manage`); anyone else gets the
 * not-found page.
 */
export default async function AdminAddonPricesPage() {
  const { api } = await apiServer();
  const me = unwrap(await api.POST('/v1/queries/platform.me', { body: {} }));
  if (!me.staff?.permissions.includes('platform.addons.manage')) notFound();
  const list = unwrap(await api.POST('/v1/queries/addon_offer.list', { body: {} }));
  return <AddonPricesAdmin list={list} />;
}
