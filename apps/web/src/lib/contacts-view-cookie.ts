/**
 * The cookie that keeps how Contacts' people list was last left, per business (lib/contacts-view.ts writes it, the
 * page reads it). Not a client module: the server page reads the name too.
 */
export const contactsViewCookie = (workspaceId: string): string => `hfos_contacts_${workspaceId}`;
