import { MONEY_WORDS } from '@hfos/core';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MoneyPage } from '@/components/admin/money/money-page';
import { getPlatformMe } from '@/lib/api/server';

export const metadata: Metadata = { title: MONEY_WORDS.title };

/**
 * Admin → Money (20261027039800): HandsFreeOS's own books. What came in, what it cost, what's left with each provider
 * and when it runs out, and every money event. Staff admins only; anyone else in support gets the 404 page.
 *
 * The page reads in the browser, so its days are the person's own (their time zone), not the server's.
 */
export default async function AdminMoneyPage() {
  const platform = await getPlatformMe();
  if (!platform?.staff?.permissions.includes('platform.money.manage')) notFound();
  return <MoneyPage />;
}
