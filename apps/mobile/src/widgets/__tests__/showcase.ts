import { buildWidgetsData, type WidgetAppointment, type WidgetsInput } from '@hfos/core';

/**
 * A full day for the widgets' pictures (apps/mobile/widget-pictures, docs/phone-widgets.md): Saturday 28 Nov 2026,
 * 9:40 AM in Houston, with one appointment under way. The iPhone pictures read the copy this builds, saved beside
 * them as showcase.json; `pictures.test.ts` checks the file is fresh.
 */
const NOW = Date.parse('2026-11-28T15:40:00Z');

function appt(
  id: string,
  start: string,
  end: string,
  service: string,
  customer: string,
  address: string,
): WidgetAppointment {
  return {
    id,
    title: service,
    startsAt: start,
    endsAt: end,
    status: 'scheduled',
    source: 'manual',
    calendarName: 'Service calls',
    calendarColor: '#2d69d8',
    customers: [{ id: `c-${id}`, name: customer } as never],
    staff: [],
    resources: [],
    address,
    capacity: 1,
    seatsTaken: 1,
    serviceName: service,
  };
}

export const SHOWCASE_INPUT: WidgetsInput = {
  now: NOW,
  timeZone: 'America/Chicago',
  business: { id: '11111111-1111-4111-8111-111111111111', name: 'Lone Star HVAC' },
  showBusiness: false,
  hideNames: false,
  appointments: [
    appt(
      'a1',
      '2026-11-28T15:00:00Z',
      '2026-11-28T16:30:00Z',
      'AC tune-up',
      'Maria Lopez',
      '418 Mason Rd, Katy, TX 77450',
    ),
    appt(
      'a2',
      '2026-11-28T17:30:00Z',
      '2026-11-28T18:30:00Z',
      'Duct cleaning',
      'Mike Johnson',
      '12 Oak Hollow Dr, Houston, TX 77001',
    ),
    appt(
      'a3',
      '2026-11-28T20:00:00Z',
      '2026-11-28T21:00:00Z',
      'Furnace repair',
      'Sara Lee',
      '77 Brazos St, Sugar Land, TX 77478',
    ),
    appt(
      'a4',
      '2026-11-28T22:30:00Z',
      '2026-11-28T23:00:00Z',
      'Estimate',
      'Tom Becker',
      '9 Cypress Creek Pkwy, Cypress, TX 77429',
    ),
    appt(
      'b1',
      '2026-11-29T15:00:00Z',
      '2026-11-29T16:00:00Z',
      'AC tune-up',
      'Jen Park',
      '3 Elm St, Houston, TX 77002',
    ),
  ],
  tasks: [
    { id: 't1', dueAt: '2026-11-28', allDay: true },
    { id: 't2', dueAt: '2026-11-28T22:00:00Z', allDay: false },
  ],
  needs: {
    items: [
      { id: 'n1', kind: 'hot_lead', title: 'Dana Fox', detail: 'Asked for a quote', urgent: true },
      {
        id: 'n2',
        kind: 'customer_waiting',
        title: 'Sam Ortiz',
        detail: 'Replied to your text',
        urgent: false,
      },
      {
        id: 'n3',
        kind: 'estimate_waiting',
        title: 'Rita Gomez',
        detail: 'Estimate sent Tuesday',
        urgent: false,
      },
      {
        id: 'n4',
        kind: 'invoice_overdue',
        title: 'Ben Carter',
        detail: '$900.50, 6 days late',
        urgent: false,
      },
    ],
    total: 4,
    urgent: 1,
  },
  money: {
    outstandingCents: 420000,
    outstandingCount: 5,
    overdueCents: 90050,
    overdueCount: 1,
    todayCents: 35000,
    weekCents: 210000,
  },
  can: { contacts: true, receipts: true, invoices: true },
  addons: [
    {
      addonId: 'outreach',
      name: 'Social Outreach',
      // What the add-on's keeper reports (core's outreachWidgetFacts): 6 of today's 20, and 5 waiting.
      facts: {
        figures: [
          { label: 'First messages', value: '6 of 20', tone: null },
          { label: 'Replies to OK', value: '2', tone: 'accent' },
          { label: 'To OK', value: '3', tone: 'accent' },
        ],
        note: '5 messages wait for your OK.',
        path: 'a/outreach?view=waiting',
      },
    },
  ],
};

export const SHOWCASE = buildWidgetsData(SHOWCASE_INPUT);
export const SHOWCASE_HIDDEN = buildWidgetsData({ ...SHOWCASE_INPUT, hideNames: true });
export const SHOWCASE_NOW = NOW;
