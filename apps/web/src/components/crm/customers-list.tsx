'use client';
import {
  Archive,
  Bookmark,
  Building2,
  ChevronRight,
  Copy,
  ExternalLink,
  Phone,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { DeleteDialog } from '@/components/bin/delete-dialog';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Select } from '@/components/ui/input';
import { Segmented } from '@/components/ui/segmented';
import { apiBrowser, errorMessage, unwrap } from '@/lib/api/client';
import {
  BIN_WORDS,
  CONTACT_SORTS,
  CONTACT_VIEW_WORDS,
  contactSortOf,
  contactViewQuery,
  CONTACTS_WORDS,
  COPY_WORDS,
  lowerLabel,
  ROW_MENU_WORDS,
  telHref,
  type ContactSort,
} from '@hfos/core';
import { CustomRecordDialog } from '@/components/relationships/custom-record-dialog';
import { RecordIcon } from '@/components/relationships/record-icon';
import { useCan, useWorkspaceShell } from '@/components/shell/workspace-shell';
import type {
  CompanyList,
  CompanySummary,
  CustomField,
  CustomRecordList,
  CustomRecordSummary,
  CustomRecordType,
  PersonList,
  PersonSummary,
  Tag,
} from '@/lib/api/types';
import { addressLine } from '@/lib/format';
import {
  rememberContactsView,
  removeContactView,
  saveContactView,
  useContactViews,
} from '@/lib/contacts-view';
import { keepRows, keptRows, placeHere, useKeptScroll } from '@/lib/kept-place';
import { useTicks } from '@/lib/ticks';
import { copyText } from '@/components/ui/copy-field';
import { onRowContextMenu, RowMenuButton, type RowMenuItem } from '@/components/ui/row-menu';
import { useLiveRefresh } from '@/lib/realtime/live-provider';
import { cn, relativeTime } from '@/lib/utils';
import { TagChip } from './chips';
import { CompanyDialog } from './company-dialog';
import { PersonDialog } from './person-dialog';

/**
 * On a desktop the table scrolls inside its card (the shell gives the page the viewport's height) and the
 * column names stay pinned at the top; the header cells carry their own background and bottom rule because
 * a sticky cell leaves its row behind. Phones show a list and scroll the page as usual.
 */
const scrollingCard = 'overflow-hidden md:min-h-[200px] md:flex-1 md:overflow-y-auto';
const stickyHead = 'sticky top-0 z-10 bg-card-2 px-3 py-2.5 shadow-[inset_0_-1px_0_var(--border)]';

export interface CustomerFilters {
  q: string;
  tagId: string;
  /** Who they are assigned to: their owner, or anyone on their team. */
  assignedUserId: string;
  /** Only the leads, or only the clients; '' for everyone. */
  standing: '' | 'lead' | 'client';
  archived: boolean;
  /** How the people are sorted (their tab only). */
  sort: ContactSort;
}

export function CustomersList({
  workspaceId,
  tab,
  filters,
  tags,
  owners,
  people,
  companies,
  counts,
  canImport,
  canDelete = false,
  kinds = [],
  kind = null,
  records = null,
  kindFields = [],
}: {
  workspaceId: string;
  tab: 'people' | 'companies' | 'records';
  filters: CustomerFilters;
  tags: Tag[];
  owners: { id: string; fullName: string }[];
  people: PersonList | null;
  companies: CompanyList | null;
  counts: { people: number; companies: number };
  canImport: boolean;
  /** May delete customers for good (records.delete): ticks beside each person, to delete several at once. */
  canDelete?: boolean;
  /** The kinds of records the business keeps (0101): a tab each, beside People and Companies. */
  kinds?: CustomRecordType[];
  /** The kind whose tab this is, its records, and its fields (for Add). */
  kind?: CustomRecordType | null;
  records?: CustomRecordList | null;
  kindFields?: CustomField[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(filters.q);
  const [adding, setAdding] = useState(false);
  useLiveRefresh(['person', 'company', 'tag', 'custom_record', 'relationship']);
  /**
   * What a typed search found. The box puts the search in the address, so a link, a reload or the page drawn again
   * shows the same, and the browser asks for the one list, the way the tables below ask for more of it. Going there
   * through the router had the server draw the whole page again at every pause in typing: seven look-ups for one
   * list. Once the server's own list is for the same search (a live change drew the page again), that one shows.
   */
  const [found, setFound] = useState<{
    q: string;
    /** The tab and the other filters it was asked with. */
    rest: string;
    people: PersonList | null;
    companies: CompanyList | null;
    records: CustomRecordList | null;
  } | null>(null);
  const [searching, setSearching] = useState(false);
  const rest = JSON.stringify([
    tab,
    kind?.id ?? null,
    filters.tagId,
    filters.assignedUserId,
    filters.standing,
    filters.archived,
  ]);
  /** Which search is the newest, the pause in typing that waits to ask, and the search the box last put in the address. */
  const asked = useRef(0);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const put = useRef<string | null>(null);
  const drawnFor = useRef(rest);
  const mine = found && found.rest === rest && found.q !== filters.q ? found : null;
  const shown: CustomerFilters = mine ? { ...filters, q: mine.q } : filters;
  const shownPeople = mine ? mine.people : people;
  const shownCompanies = mine ? mine.companies : companies;
  const shownRecords = mine ? mine.records : records;

  /**
   * "Add a contact" from a search that found nobody (`#add=person&name=…`): the dialog opens with what was typed as
   * the name, when the list opens and whenever the fragment changes on it (the box, already on Contacts). It travels
   * after `#`, so it never reaches the server, and the fragment is dropped once read.
   */
  const canWrite = useCan('records.write');
  const [addName, setAddName] = useState<string | undefined>(undefined);
  useEffect(() => {
    const read = () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      if (hash.get('add') !== 'person') return;
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
      if (!canWrite || tab !== 'people') return;
      setAddName((hash.get('name') ?? '').trim().slice(0, 120));
      setAdding(true);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [canWrite, tab]);

  // Filters live in the URL so the server renders the right page and links are shareable.
  function hrefOf(next: Partial<CustomerFilters> & { tab?: 'people' | 'companies' }) {
    const params = new URLSearchParams();
    // The box as it stands: a filter picked before the pause in typing ends takes the search with it.
    const merged = { ...filters, q, tab, ...next };
    if (merged.tab === 'companies') params.set('tab', 'companies');
    if (merged.tab === 'records' && kind) params.set('kind', kind.id);
    if (merged.q.trim()) params.set('q', merged.q.trim());
    if (merged.tagId) params.set('tag', merged.tagId);
    if (merged.assignedUserId) params.set('assigned', merged.assignedUserId);
    if (merged.standing) params.set('show', merged.standing === 'lead' ? 'leads' : 'clients');
    if (merged.archived) params.set('archived', '1');
    if (merged.tab === 'people' && merged.sort !== 'name') params.set('sort', merged.sort);
    const qs = params.toString();
    return `${pathname}${qs ? `?${qs}` : ''}`;
  }
  /** Another filter: the server draws the page, so a search waiting to be asked, or on its way, is its to answer. */
  function navigate(next: Partial<CustomerFilters> & { tab?: 'people' | 'companies' }) {
    clearTimeout(pause.current);
    asked.current += 1;
    setSearching(false);
    const href = hrefOf(next);
    // Kept first: the plain list (all cleared) must not be sent back to the old view by the page.
    if (tab === 'people')
      rememberContactsView(workspaceId, contactViewQuery(href.split('?')[1] ?? ''));
    startTransition(() => router.replace(href));
  }

  // How the people list is left is how the side menu opens it next time (customers/page.tsx), a link here included.
  useEffect(() => {
    if (tab === 'people')
      rememberContactsView(workspaceId, contactViewQuery(window.location.search));
  }, [
    tab,
    workspaceId,
    filters.standing,
    filters.tagId,
    filters.assignedUserId,
    filters.archived,
    filters.sort,
  ]);

  const { userId } = useWorkspaceShell();
  const views = useContactViews(userId, workspaceId);
  const [savingView, setSavingView] = useState(false);
  const viewNow = contactViewQuery(hrefOf({ q: '' }).split('?')[1] ?? '');
  const filtered =
    !!filters.standing ||
    !!filters.tagId ||
    !!filters.assignedUserId ||
    filters.archived ||
    filters.sort !== 'name';
  /** A saved view, or the whole list: its filters, keeping what's typed in the box. */
  function openView(query: string) {
    const v = new URLSearchParams(query);
    const show = v.get('show');
    navigate({
      standing: show === 'leads' ? 'lead' : show === 'clients' ? 'client' : '',
      tagId: v.get('tag') ?? '',
      assignedUserId: v.get('assigned') ?? '',
      archived: v.get('archived') === '1',
      sort: contactSortOf(v.get('sort')),
    });
  }
  /** The one list a search changes, asked by the browser. A search typed since then wins. */
  async function search(typed: string) {
    const turn = ++asked.current;
    put.current = typed;
    // Only the address changes (Next's router hears of it, and asks the server nothing).
    window.history.replaceState(null, '', hrefOf({ q: typed }));
    if (typed === filters.q) {
      // Back at the search the server drew: its list is here already.
      setFound(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    try {
      const api = apiBrowser();
      const lists: Pick<NonNullable<typeof found>, 'people' | 'companies' | 'records'> = {
        people: null,
        companies: null,
        records: null,
      };
      // What the page itself asks (customers/page.tsx), with the search typed.
      const body = {
        workspaceId,
        q: typed || undefined,
        tagId: filters.tagId || undefined,
        assignedUserId: filters.assignedUserId || undefined,
        standing: filters.standing || undefined,
        includeArchived: filters.archived,
        limit: 50,
      };
      if (tab === 'people')
        lists.people = unwrap(
          await api.POST('/v1/queries/person.list', { body: { ...body, sort: filters.sort } }),
        );
      else if (tab === 'companies')
        lists.companies = unwrap(await api.POST('/v1/queries/company.list', { body }));
      else if (kind)
        lists.records = unwrap(
          await api.POST('/v1/queries/custom_record.list', {
            body: {
              workspaceId,
              typeId: kind.id,
              q: typed || undefined,
              includeArchived: filters.archived,
              limit: 50,
            },
          }),
        );
      if (turn === asked.current) setFound({ q: typed, rest, ...lists });
    } catch (e) {
      if (turn === asked.current) toast.error(errorMessage(e));
    } finally {
      if (turn === asked.current) setSearching(false);
    }
  }
  useEffect(() => {
    // As the server reads it (the page's own `q`).
    const typed = q.trim().slice(0, 120);
    if (typed === shown.q) return;
    pause.current = setTimeout(() => void search(typed), 300);
    return () => clearTimeout(pause.current);
  }, [q, shown.q]);
  // The server drew the page for another tab, filter or search (a link): the box says what the list is for, and what
  // the browser found is over. When it only caught up with the search the box put in the address (a live change drew
  // the page again), the box is left alone: the person may be typing in it.
  useEffect(() => {
    const sameRest = drawnFor.current === rest;
    drawnFor.current = rest;
    if (sameRest && put.current === filters.q) return;
    clearTimeout(pause.current);
    asked.current += 1;
    put.current = null;
    setSearching(false);
    setFound(null);
    setQ(filters.q);
  }, [filters.q, rest]);

  const base = `/app/w/${workspaceId}/customers`;
  const count =
    tab === 'people'
      ? (shownPeople?.items.length ?? 0)
      : tab === 'companies'
        ? (shownCompanies?.items.length ?? 0)
        : (shownRecords?.items.length ?? 0);
  const tabs: { key: string; label: string; href: string; current: boolean }[] = [
    { key: 'people', label: `People · ${counts.people}`, href: base, current: tab === 'people' },
    {
      key: 'companies',
      label: `Companies · ${counts.companies}`,
      href: `${base}?tab=companies`,
      current: tab === 'companies',
    },
    ...kinds.map((k) => ({
      key: k.key,
      label: `${k.plural} · ${k.recordCount}`,
      href: `${base}?kind=${k.id}`,
      current: tab === 'records' && kind?.id === k.id,
    })),
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-full gap-0.5 overflow-x-auto border-b border-border [scrollbar-width:none]">
          {tabs.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.current ? 'page' : undefined}
              data-testid={`customers-tab-${t.key}`}
              className={cn(
                '-mb-px flex h-10 flex-none items-center border-b-2 px-3 text-sm font-medium transition-colors',
                t.current
                  ? 'border-accent text-accent-text'
                  : 'border-transparent text-text-2 hover:text-text',
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
        <div className="flex gap-2">
          {canImport ? (
            <ButtonLink href={`/app/w/${workspaceId}/imports/new`} variant="secondary">
              <Upload className="h-[18px] w-[18px]" strokeWidth={1.5} />
              Import
            </ButtonLink>
          ) : null}
          <Button onClick={() => setAdding(true)} data-testid="customers-add">
            <Plus className="h-[18px] w-[18px]" strokeWidth={1.5} />
            {tab === 'people'
              ? 'Add person'
              : tab === 'companies'
                ? 'Add company'
                : `Add ${lowerLabel(kind?.singular ?? 'record')}`}
          </Button>
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2.5">
        <Input
          focusOnOpen
          type="search"
          inputSize="sm"
          className="w-full sm:w-[320px]"
          placeholder={
            tab === 'records'
              ? `Search ${lowerLabel(kind?.plural ?? 'records')} by name or any field`
              : 'Search by name, phone, email or street'
          }
          aria-label={CONTACTS_WORDS.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="customers-search"
        />
        {tab === 'records' ? null : (
          <>
            <Segmented
              ariaLabel={CONTACTS_WORDS.standing}
              value={filters.standing || 'all'}
              onChange={(v) => navigate({ standing: v === 'all' ? '' : v })}
              options={[
                { value: 'all', label: CONTACTS_WORDS.all, testId: 'customers-standing-all' },
                {
                  value: 'lead',
                  label: CONTACTS_WORDS.leads,
                  title: CONTACTS_WORDS.clientRule,
                  testId: 'customers-standing-lead',
                },
                {
                  value: 'client',
                  label: CONTACTS_WORDS.clients,
                  title: CONTACTS_WORDS.clientRule,
                  testId: 'customers-standing-client',
                },
              ]}
            />
            <Select
              selectSize="sm"
              className="w-[150px]"
              aria-label="Tag"
              value={filters.tagId}
              onChange={(e) => navigate({ tagId: e.target.value })}
            >
              <option value="">Any tag</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
            <Select
              selectSize="sm"
              className="w-[170px]"
              aria-label="Assigned to"
              value={filters.assignedUserId}
              onChange={(e) => navigate({ assignedUserId: e.target.value })}
              data-testid="customers-assigned"
            >
              <option value="">Assigned to anyone</option>
              {owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.fullName}
                </option>
              ))}
            </Select>
          </>
        )}
        {tab === 'people' ? (
          <Select
            selectSize="sm"
            className="w-[170px]"
            aria-label={CONTACT_VIEW_WORDS.sort}
            value={filters.sort}
            onChange={(e) => navigate({ sort: contactSortOf(e.target.value) })}
            data-testid="customers-sort"
          >
            {CONTACT_SORTS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ) : null}
        <Button
          variant={filters.archived ? 'secondary' : 'ghost'}
          size="sm"
          onClick={() => navigate({ archived: !filters.archived })}
          aria-pressed={filters.archived}
          data-testid="customers-archived"
        >
          <Archive className="h-4 w-4" strokeWidth={1.5} />
          {filters.archived ? 'Showing archived' : 'Show archived'}
        </Button>
        {tab === 'people' ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" data-testid="customers-views">
                <Bookmark className="h-4 w-4" strokeWidth={1.5} />
                {views.find((v) => v.query === viewNow)?.name ?? CONTACT_VIEW_WORDS.views}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[220px]">
              <DropdownMenuItem onSelect={() => openView('')} data-testid="customers-view-everyone">
                {CONTACT_VIEW_WORDS.everyone}
              </DropdownMenuItem>
              {views.map((v) => (
                <DropdownMenuItem
                  key={v.name}
                  onSelect={() => openView(v.query)}
                  data-testid="customers-view"
                  className="group justify-between gap-3"
                >
                  <span className="truncate">{v.name}</span>
                  <button
                    type="button"
                    aria-label={CONTACT_VIEW_WORDS.remove(v.name)}
                    className="rounded p-0.5 text-text-3 opacity-60 hover:bg-card-3 hover:text-text group-hover:opacity-100"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      removeContactView(userId, workspaceId, v.name);
                      toast.success(CONTACT_VIEW_WORDS.removed(v.name));
                    }}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  viewNow ? setSavingView(true) : toast(CONTACT_VIEW_WORDS.nothingToSave)
                }
                data-testid="customers-view-save"
              >
                {CONTACT_VIEW_WORDS.save}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        {tab === 'people' && filtered ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => openView('')}
            data-testid="customers-clear"
          >
            {CONTACT_VIEW_WORDS.clear}
          </Button>
        ) : null}
        <span className="flex-1" />
        <span className="text-[13px] text-text-3" aria-live="polite">
          {pending || searching ? 'Updating…' : `${count} shown`}
        </span>
      </div>

      {tab === 'people' ? (
        <PeopleTable
          workspaceId={workspaceId}
          filters={shown}
          initial={shownPeople!}
          onAdd={() => setAdding(true)}
          canImport={canImport}
          canDelete={canDelete}
        />
      ) : tab === 'companies' ? (
        <CompaniesTable
          workspaceId={workspaceId}
          filters={shown}
          initial={shownCompanies!}
          onAdd={() => setAdding(true)}
          canImport={canImport}
        />
      ) : kind && shownRecords ? (
        <RecordsTable
          workspaceId={workspaceId}
          filters={shown}
          kind={kind}
          initial={shownRecords}
          onAdd={() => setAdding(true)}
        />
      ) : null}

      {tab === 'people' ? (
        <PersonDialog
          workspaceId={workspaceId}
          tags={tags}
          open={adding}
          onOpenChange={(o) => {
            setAdding(o);
            if (!o) setAddName(undefined);
          }}
          defaultName={addName}
        />
      ) : tab === 'companies' ? (
        <CompanyDialog
          workspaceId={workspaceId}
          tags={tags}
          open={adding}
          onOpenChange={setAdding}
        />
      ) : kind ? (
        <CustomRecordDialog
          workspaceId={workspaceId}
          kind={kind}
          fields={kindFields}
          open={adding}
          onOpenChange={setAdding}
        />
      ) : null}
      <SaveViewDialog
        open={savingView}
        onOpenChange={setSavingView}
        onSave={(name) => {
          saveContactView(userId, workspaceId, { name, query: viewNow });
          toast.success(CONTACT_VIEW_WORDS.saved(name));
        }}
      />
    </>
  );
}

/** Names the filters and sort on the list now, for Views. */
function SaveViewDialog({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) setName('');
      }}
    >
      <DialogContent title={CONTACT_VIEW_WORDS.saveTitle} description={CONTACT_VIEW_WORDS.saveBody}>
        <form
          className="mt-4 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onSave(name.trim().slice(0, 60));
            onOpenChange(false);
            setName('');
          }}
        >
          <Input
            autoFocus
            aria-label={CONTACT_VIEW_WORDS.nameLabel}
            placeholder={CONTACT_VIEW_WORDS.namePlaceholder}
            value={name}
            maxLength={60}
            onChange={(e) => setName(e.target.value)}
            data-testid="customers-view-name"
          />
          <div className="flex justify-end">
            <Button type="submit" disabled={!name.trim()} data-testid="customers-view-save-go">
              {CONTACT_VIEW_WORDS.saveButton}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The rows Show more brought in, on top of the server's first page. Back to the list brings them back (they're kept
 * for this tab, `lib/kept-place.ts`), so the person lands among the rows they left, with `ready` once they're in.
 */
function useMore<T extends { id: string }>(key: string, initialCursor: string | null) {
  const [extra, setExtra] = useState<{ key: string; items: T[]; cursor: string | null }>({
    key,
    items: [],
    cursor: initialCursor,
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const kept = keptRows<T>(placeHere(), key);
    if (kept && kept.items.length) setExtra({ key, items: [...kept.items], cursor: kept.cursor });
    setReady(true);
  }, [key]);
  const current = extra.key === key ? extra : { key, items: [] as T[], cursor: initialCursor };
  return {
    items: current.items,
    cursor: current.cursor,
    ready,
    append: (items: T[], cursor: string | null) => {
      const all = [...current.items, ...items];
      setExtra({ key, items: all, cursor });
      keepRows(placeHere(), key, all, cursor);
    },
  };
}

function emptyState(
  filters: CustomerFilters,
  kind: 'people' | 'companies',
  onAdd: () => void,
  canImport: boolean,
  workspaceId: string,
) {
  const searched = filters.q || filters.tagId || filters.assignedUserId;
  const filtered = searched || filters.standing;
  // "No clients yet" rather than "No people yet" when leads or clients is chosen.
  const noun =
    kind === 'people' && filters.standing
      ? lowerLabel(filters.standing === 'lead' ? CONTACTS_WORDS.leads : CONTACTS_WORDS.clients)
      : kind;
  return (
    <EmptyState
      title={
        searched ? `No ${noun} match` : filters.archived ? `No archived ${noun}` : `No ${noun} yet`
      }
      actions={
        filtered ? undefined : (
          <>
            {canImport ? (
              <ButtonLink href={`/app/w/${workspaceId}/imports/new`} variant="secondary" size="sm">
                Import a spreadsheet
              </ButtonLink>
            ) : null}
            <Button size="sm" onClick={onAdd}>
              Add {kind === 'people' ? 'a person' : 'a company'}
            </Button>
          </>
        )
      }
    >
      {searched
        ? 'Try a different search, or add them.'
        : filtered
          ? CONTACTS_WORDS.clientRule
          : `Add one, or import a spreadsheet.`}
    </EmptyState>
  );
}

function PeopleTable({
  workspaceId,
  filters,
  initial,
  onAdd,
  canImport,
  canDelete,
}: {
  workspaceId: string;
  filters: CustomerFilters;
  initial: PersonList;
  onAdd: () => void;
  canImport: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const key = JSON.stringify({ filters, first: initial.items[0]?.id, n: initial.items.length });
  const more = useMore<PersonSummary>(key, initial.nextCursor);
  // Back to the list lands where the person left it.
  const box = useRef<HTMLDivElement>(null);
  useKeptScroll(key, box, more.ready);
  const [busy, setBusy] = useState(false);
  const items = [...initial.items, ...more.items];
  // Ticked to delete several at once (Shift-click ticks a run); only those still shown count.
  const ticks = useTicks(items.map((p) => p.id));
  const [deleting, setDeleting] = useState(false);
  /** One person deleted from their row's menu, rather than the ones ticked. */
  const [deletingOne, setDeletingOne] = useState<{ id: string; fullName: string } | null>(null);
  const picked = items.filter((p) => ticks.ticked.has(p.id));
  const all = ticks.all;
  const personHref = (id: string) => `/app/w/${workspaceId}/customers/people/${id}`;
  /** A row's right-click and ⋯: open it, call or copy without opening it, or delete it. */
  const menuOf = (p: (typeof items)[number]): RowMenuItem[] => {
    const tel = telHref(p.phoneE164);
    return [
      { key: 'open', label: ROW_MENU_WORDS.open, href: personHref(p.id) },
      {
        key: 'open-tab',
        label: ROW_MENU_WORDS.openNewTab,
        icon: ExternalLink,
        href: personHref(p.id),
        newTab: true,
      },
      'separator',
      ...(tel && p.phone
        ? [{ key: 'call', label: ROW_MENU_WORDS.call(p.phone), icon: Phone, href: tel }]
        : []),
      ...(p.phone
        ? [
            {
              key: 'copy-phone',
              label: COPY_WORDS.copyPhone,
              icon: Copy,
              onSelect: () => void copyText(p.phone!, COPY_WORDS.copiedPhone),
            },
          ]
        : []),
      ...(p.email
        ? [
            {
              key: 'copy-email',
              label: COPY_WORDS.copyEmail,
              icon: Copy,
              onSelect: () => void copyText(p.email!, COPY_WORDS.copiedEmail),
            },
          ]
        : []),
      ...(canDelete
        ? [
            'separator' as const,
            {
              key: 'delete',
              label: ROW_MENU_WORDS.delete,
              icon: Trash2,
              danger: true,
              onSelect: () => setDeletingOne({ id: p.id, fullName: p.fullName }),
            },
          ]
        : []),
    ];
  };
  async function loadMore() {
    if (!more.cursor) return;
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/queries/person.list', {
          body: {
            workspaceId,
            q: filters.q || undefined,
            tagId: filters.tagId || undefined,
            assignedUserId: filters.assignedUserId || undefined,
            standing: filters.standing || undefined,
            includeArchived: filters.archived,
            sort: filters.sort,
            cursor: more.cursor,
            limit: 50,
          },
        }),
      );
      more.append(out.items, out.nextCursor);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (items.length === 0)
    return <Card>{emptyState(filters, 'people', onAdd, canImport, workspaceId)}</Card>;
  return (
    <>
      {picked.length > 0 ? (
        <div
          className="mb-3 hidden items-center gap-3 rounded-menu bg-card-2 px-3.5 py-2 text-[13px] md:flex"
          data-testid="people-picked"
        >
          <span className="font-medium">{picked.length} selected</span>
          <Button
            variant="secondary"
            size="sm"
            className="text-danger-text hover:text-danger-text"
            onClick={() => setDeleting(true)}
            data-testid="people-delete"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
            {BIN_WORDS.menu}
          </Button>
          <span className="flex-1" />
          <Button variant="ghost" size="sm" onClick={ticks.clear}>
            Clear
          </Button>
        </div>
      ) : null}
      <Card ref={box} className={scrollingCard}>
        <table className="hidden w-full text-sm md:table" data-testid="people-table">
          <thead>
            <tr className="text-left text-xs font-medium text-text-2">
              {canDelete ? (
                <th className={cn(stickyHead, 'w-10 pl-4 pr-0')}>
                  <input
                    type="checkbox"
                    aria-label="Select everyone shown"
                    className="h-4 w-4 cursor-pointer accent-accent"
                    checked={all}
                    onChange={(e) => ticks.setAll(e.target.checked)}
                    data-testid="people-select-all"
                  />
                </th>
              ) : null}
              <th className={cn(stickyHead, 'w-[30%] px-4')}>Person</th>
              <th className={stickyHead}>Contact</th>
              <th className={stickyHead}>Tags</th>
              <th className={stickyHead}>Open leads</th>
              <th className={stickyHead}>Last activity</th>
              <th className={cn(stickyHead, 'w-12')}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => (
              <tr
                key={p.id}
                className="group border-t border-border hover:bg-card-2/60"
                onContextMenu={onRowContextMenu(() => menuOf(p))}
                data-testid={`person-row-${p.id}`}
              >
                {canDelete ? (
                  <td className="w-10 py-2.5 pl-4 pr-0">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.fullName}`}
                      className="h-4 w-4 cursor-pointer accent-accent"
                      checked={ticks.ticked.has(p.id)}
                      onChange={ticks.onTick(p.id)}
                      data-testid={`person-select-${p.id}`}
                    />
                  </td>
                ) : null}
                <td className="px-4 py-2.5">
                  <Link
                    href={`/app/w/${workspaceId}/customers/people/${p.id}`}
                    className="flex items-center gap-3 rounded-control focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                    data-nav-row
                  >
                    <Avatar name={p.fullName} seed={p.id} />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium">
                          {p.fullName}
                          {p.archivedAt ? (
                            <span className="ml-2 text-xs font-normal text-text-3">(archived)</span>
                          ) : null}
                        </span>
                        {p.client ? <Badge variant="ok">{CONTACTS_WORDS.client}</Badge> : null}
                      </span>
                      <span className="truncate text-xs text-text-3">
                        {p.company?.name ?? addressLine(p.address) ?? ''}
                      </span>
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex flex-col">
                    <span className="text-[13px]">{p.phone ?? ''}</span>
                    <span className="text-xs text-text-3">{p.email ?? ''}</span>
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex flex-wrap gap-1.5">
                    {p.tags.map((t) => (
                      <TagChip key={t.id} name={t.name} color={t.color} />
                    ))}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  {p.openLeads ? (
                    <Badge variant="accent">{p.openLeads} open</Badge>
                  ) : (
                    <span className="text-[13px] text-text-3">none</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-[13px] text-text-2">
                  {p.lastActivityAt ? relativeTime(p.lastActivityAt) : ''}
                </td>
                <td className="w-12 py-1 pl-0 pr-2">
                  <RowMenuButton
                    items={() => menuOf(p)}
                    label={ROW_MENU_WORDS.actionsFor(p.fullName)}
                    className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                    testId={`person-menu-${p.id}`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="flex flex-col divide-y divide-border md:hidden">
          {items.map((p) => (
            <li key={p.id}>
              <Link
                href={`/app/w/${workspaceId}/customers/people/${p.id}`}
                className="flex min-h-[64px] items-center gap-3 px-4 py-3 active:bg-card-2"
                data-nav-row
              >
                <Avatar name={p.fullName} seed={p.id} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-medium">{p.fullName}</span>
                  <span className="truncate text-xs text-text-3">
                    {p.company?.name ?? p.phone ?? p.email ?? addressLine(p.address)}
                  </span>
                </span>
                {p.client ? <Badge variant="ok">{CONTACTS_WORDS.client}</Badge> : null}
                {p.openLeads ? <Badge variant="accent">{p.openLeads} open</Badge> : null}
                <ChevronRight className="h-[18px] w-[18px] text-text-3" strokeWidth={1.5} />
              </Link>
            </li>
          ))}
        </ul>
        {more.cursor ? (
          <div className="flex justify-center border-t border-border p-3">
            <Button variant="ghost" size="sm" loading={busy} onClick={loadMore}>
              Show more
            </Button>
          </div>
        ) : null}
      </Card>
      {canDelete ? (
        <DeleteDialog
          workspaceId={workspaceId}
          kind="person"
          ids={deletingOne ? [deletingOne.id] : picked.map((p) => p.id)}
          names={deletingOne ? [deletingOne.fullName] : picked.map((p) => p.fullName)}
          open={deleting || deletingOne !== null}
          onOpenChange={(next) => {
            if (next) return;
            setDeleting(false);
            setDeletingOne(null);
          }}
          onDeleted={() => {
            if (!deletingOne) ticks.clear();
            router.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function CompaniesTable({
  workspaceId,
  filters,
  initial,
  onAdd,
  canImport,
}: {
  workspaceId: string;
  filters: CustomerFilters;
  initial: CompanyList;
  onAdd: () => void;
  canImport: boolean;
}) {
  const key = JSON.stringify({ filters, first: initial.items[0]?.id, n: initial.items.length });
  const more = useMore<CompanySummary>(key, initial.nextCursor);
  // Back to the list lands where the person left it.
  const box = useRef<HTMLDivElement>(null);
  useKeptScroll(key, box, more.ready);
  const [busy, setBusy] = useState(false);
  const items = [...initial.items, ...more.items];
  async function loadMore() {
    if (!more.cursor) return;
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/queries/company.list', {
          body: {
            workspaceId,
            q: filters.q || undefined,
            tagId: filters.tagId || undefined,
            assignedUserId: filters.assignedUserId || undefined,
            standing: filters.standing || undefined,
            includeArchived: filters.archived,
            cursor: more.cursor,
            limit: 50,
          },
        }),
      );
      more.append(out.items, out.nextCursor);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (items.length === 0)
    return <Card>{emptyState(filters, 'companies', onAdd, canImport, workspaceId)}</Card>;
  return (
    <Card ref={box} className={scrollingCard}>
      <table className="hidden w-full text-sm md:table" data-testid="companies-table">
        <thead>
          <tr className="text-left text-xs font-medium text-text-2">
            <th className={cn(stickyHead, 'w-[32%] px-4')}>Company</th>
            <th className={stickyHead}>Contact</th>
            <th className={stickyHead}>Tags</th>
            <th className={stickyHead}>People</th>
            <th className={stickyHead}>Open leads</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => (
            <tr
              key={c.id}
              className="border-t border-border hover:bg-card-2/60"
              data-testid={`company-row-${c.id}`}
            >
              <td className="px-4 py-2.5">
                <Link
                  href={`/app/w/${workspaceId}/customers/companies/${c.id}`}
                  className="flex items-center gap-3 rounded-control focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring"
                  data-nav-row
                >
                  <span className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-control bg-card-3 text-text">
                    <Building2 className="h-4 w-4" strokeWidth={1.5} />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate font-medium">
                        {c.name}
                        {c.archivedAt ? (
                          <span className="ml-2 text-xs font-normal text-text-3">(archived)</span>
                        ) : null}
                      </span>
                      {c.client ? <Badge variant="ok">{CONTACTS_WORDS.client}</Badge> : null}
                    </span>
                    <span className="truncate text-xs text-text-3">{addressLine(c.address)}</span>
                  </span>
                </Link>
              </td>
              <td className="px-3 py-2.5">
                <span className="flex flex-col">
                  <span className="text-[13px]">{c.phone ?? ''}</span>
                  <span className="text-xs text-text-3">{c.email ?? c.website ?? ''}</span>
                </span>
              </td>
              <td className="px-3 py-2.5">
                <span className="flex flex-wrap gap-1.5">
                  {c.tags.map((t) => (
                    <TagChip key={t.id} name={t.name} color={t.color} />
                  ))}
                </span>
              </td>
              <td className="px-3 py-2.5 text-[13px]">{c.peopleCount}</td>
              <td className="px-3 py-2.5">
                {c.openLeads ? (
                  <Badge variant="accent">{c.openLeads} open</Badge>
                ) : (
                  <span className="text-[13px] text-text-3">none</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-col divide-y divide-border md:hidden">
        {items.map((c) => (
          <li key={c.id}>
            <Link
              href={`/app/w/${workspaceId}/customers/companies/${c.id}`}
              className="flex min-h-[64px] items-center gap-3 px-4 py-3 active:bg-card-2"
            >
              <span className="inline-flex h-8 w-8 flex-none items-center justify-center rounded-control bg-card-3 text-text">
                <Building2 className="h-4 w-4" strokeWidth={1.5} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{c.name}</span>
                <span className="truncate text-xs text-text-3">
                  {c.phone ?? addressLine(c.address)}
                </span>
              </span>
              {c.client ? <Badge variant="ok">{CONTACTS_WORDS.client}</Badge> : null}
              {c.openLeads ? <Badge variant="accent">{c.openLeads} open</Badge> : null}
              <ChevronRight className="h-[18px] w-[18px] text-text-3" strokeWidth={1.5} />
            </Link>
          </li>
        ))}
      </ul>
      {more.cursor ? (
        <div className="flex justify-center border-t border-border p-3">
          <Button variant="ghost" size="sm" loading={busy} onClick={loadMore}>
            Show more
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

/** The records of one of the business's own kinds: its pets, its vehicles, its properties. */
function RecordsTable({
  workspaceId,
  filters,
  kind,
  initial,
  onAdd,
}: {
  workspaceId: string;
  filters: CustomerFilters;
  kind: CustomRecordType;
  initial: CustomRecordList;
  onAdd: () => void;
}) {
  const key = JSON.stringify({
    filters,
    kind: kind.id,
    first: initial.items[0]?.id,
    n: initial.items.length,
  });
  const more = useMore<CustomRecordSummary>(key, initial.nextCursor);
  // Back to the list lands where the person left it.
  const box = useRef<HTMLDivElement>(null);
  useKeptScroll(key, box, more.ready);
  const [busy, setBusy] = useState(false);
  const items = [...initial.items, ...more.items];
  const href = (id: string) => `/app/w/${workspaceId}/customers/records/${id}`;
  const relatedLine = (r: CustomRecordSummary) =>
    r.related.map((x) => `${x.name} (${x.label})`).join(', ');
  async function loadMore() {
    if (!more.cursor) return;
    setBusy(true);
    try {
      const out = unwrap(
        await apiBrowser().POST('/v1/queries/custom_record.list', {
          body: {
            workspaceId,
            typeId: kind.id,
            q: filters.q || undefined,
            includeArchived: filters.archived,
            cursor: more.cursor,
            limit: 50,
          },
        }),
      );
      more.append(out.items, out.nextCursor);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (items.length === 0)
    return (
      <Card>
        <EmptyState
          title={
            filters.q
              ? `No ${lowerLabel(kind.plural)} match`
              : filters.archived
                ? `No archived ${lowerLabel(kind.plural)}`
                : `No ${lowerLabel(kind.plural)} yet`
          }
          actions={
            filters.q ? undefined : (
              <Button size="sm" onClick={onAdd}>
                Add {lowerLabel(kind.singular)}
              </Button>
            )
          }
        >
          {filters.q
            ? 'Try a different search.'
            : `Add one here, or from a customer’s page under Relationships.`}
        </EmptyState>
      </Card>
    );
  return (
    <Card ref={box} className={scrollingCard}>
      <table className="hidden w-full text-sm md:table" data-testid="records-table">
        <thead>
          <tr className="text-left text-xs font-medium text-text-2">
            <th className={cn(stickyHead, 'w-[34%] px-4')}>{kind.singular}</th>
            <th className={stickyHead}>Related to</th>
            <th className={stickyHead}>Updated</th>
          </tr>
        </thead>
        <tbody>
          {items.map((r) => (
            <tr
              key={r.id}
              className="border-t border-border hover:bg-card-2/60"
              data-testid={`record-row-${r.id}`}
            >
              <td className="px-4 py-2.5">
                <Link href={href(r.id)} className="flex items-center gap-3">
                  <RecordIcon icon={kind.icon} size="md" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">
                      {r.name}
                      {r.archivedAt ? (
                        <span className="ml-2 text-xs font-normal text-text-3">(archived)</span>
                      ) : null}
                    </span>
                    <span className="truncate text-xs text-text-3">{r.detail ?? ''}</span>
                  </span>
                </Link>
              </td>
              <td className="px-3 py-2.5 text-[13px] text-text-2">{relatedLine(r)}</td>
              <td className="px-3 py-2.5 text-[13px] text-text-2">{relativeTime(r.updatedAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="flex flex-col divide-y divide-border md:hidden">
        {items.map((r) => (
          <li key={r.id}>
            <Link
              href={href(r.id)}
              className="flex min-h-[64px] items-center gap-3 px-4 py-3 active:bg-card-2"
            >
              <RecordIcon icon={kind.icon} size="md" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{r.name}</span>
                <span className="truncate text-xs text-text-3">
                  {relatedLine(r) || r.detail || ''}
                </span>
              </span>
              <ChevronRight className="h-[18px] w-[18px] text-text-3" strokeWidth={1.5} />
            </Link>
          </li>
        ))}
      </ul>
      {more.cursor ? (
        <div className="flex justify-center border-t border-border p-3">
          <Button variant="ghost" size="sm" loading={busy} onClick={loadMore}>
            Show more
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
