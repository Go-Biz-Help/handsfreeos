'use client';
import { CONTACT_VIEWS_KEPT } from '@hfos/core';
import { deviceKey, readDevice, useDeviceValue, writeDevice } from './device-store';
import { contactsViewCookie } from './contacts-view-cookie';

/**
 * Contacts as the person last left it, and their saved views (1 Dec 2026). How it was left is a cookie, so the server
 * draws the page that way when the side menu opens it (customers/page.tsx); the views stay in this browser.
 */

/** Keeps how Contacts' people list was left: `query` is `contactViewQuery`'s, '' for the whole list. */
export function rememberContactsView(workspaceId: string, query: string): void {
  const name = contactsViewCookie(workspaceId);
  document.cookie = query
    ? `${name}=${encodeURIComponent(query)}; path=/; max-age=31536000; samesite=lax`
    : `${name}=; path=/; max-age=0; samesite=lax`;
}

export interface ContactView {
  readonly name: string;
  /** `contactViewQuery`'s, as the address carries it. */
  readonly query: string;
}

const NAME = 'contact-views';

function parse(raw: unknown): readonly ContactView[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (v): v is ContactView =>
        !!v && typeof v.name === 'string' && typeof v.query === 'string' && !!v.name.trim(),
    )
    .slice(0, CONTACT_VIEWS_KEPT);
}

export function useContactViews(userId: string, workspaceId: string): readonly ContactView[] {
  return useDeviceValue(userId ? deviceKey(NAME, userId, workspaceId) : null, parse);
}

/** Saves a view under its name (one of the same name is replaced), newest first. */
export function saveContactView(userId: string, workspaceId: string, view: ContactView): void {
  const key = deviceKey(NAME, userId, workspaceId);
  const was = parse(readDevice(key)).filter(
    (v) => v.name.trim().toLowerCase() !== view.name.trim().toLowerCase(),
  );
  writeDevice(
    key,
    [{ name: view.name.trim(), query: view.query }, ...was].slice(0, CONTACT_VIEWS_KEPT),
  );
}

export function removeContactView(userId: string, workspaceId: string, name: string): void {
  const key = deviceKey(NAME, userId, workspaceId);
  writeDevice(
    key,
    parse(readDevice(key)).filter((v) => v.name !== name),
  );
}
