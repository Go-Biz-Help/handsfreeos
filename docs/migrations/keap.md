# Moving a business here from Keap

Keap (once Infusionsoft) is read the same way GoHighLevel is: one adapter, `apps/worker/src/migrations/adapters/keap.ts`, and everything past the reading is the shared migration engine. "Moving a business here from another CRM" in `docs/operations.md` explains the engine; this page is only what is different about Keap.

## Connecting

Keap connects with a **key the business pastes**, never a sign-in, so there is nothing to register with Keap and no secret on the worker. Either key works:

- **Service Account Key** (best): an admin makes one in Keap under **Settings** → **API** → **Service Account Keys**. It reads the whole account.
- **Personal Access Token**: any user makes one in Keap under **Settings** → **API** → **Personal Access Tokens**. It reads what that user can see, so make it as an admin.

Both start with `KeapAK-` and are shown once. In HandsFreeOS: **Migrations** → **Connect a CRM** → **Keap**, and paste the key. No account id is asked for: the key is the account.

Before anything is stored, the worker checks the key really reads something: who it belongs to (`/v2/oauth/connect/userinfo`), then one contact. A key Keap does not know, or one that cannot read contacts, is turned away with what to make instead. Keap documents both `Authorization: Bearer <key>` and its own `X-Keap-API-Key` header; the bearer form is tried first, and if Keap only takes the other, the connection remembers that.

A key does not expire and cannot be refreshed. If it stops working, someone revoked it: make a new one and connect again. After the move, the business deletes the key in Keap, and our access ends there.

## What comes across

| Keap                                     | Here                                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Users (including people who left)        | Team members to match                                                                                          |
| Contact custom fields                    | Custom fields. Fields on companies, opportunities and orders stay with those records in the move report        |
| Tags                                     | Tags, by name                                                                                                  |
| Companies                                | Companies                                                                                                      |
| Contacts                                 | Customers: every email and number, the billing address, tags, custom fields, and "Person notes" in their notes |
| Classic opportunity stages               | One pipeline, "Opportunities"                                                                                  |
| Sales pipelines (the newer Services API) | One pipeline each, after the classic one                                                                       |
| Opportunities and deals                  | Leads, on the stage they were on. Won and lost are read from a classic stage's name                            |
| Appointments                             | One calendar, "Keap appointments", with every appointment on it                                                |
| Tasks and notes on a contact             | Tasks and notes on that customer. A to-do with no contact stays in Keap                                        |
| Products, with their options             | Products, with up to three options of up to forty choices                                                      |
| Orders                                   | Invoices: lines, tax, discounts, what was paid and the day it was paid                                         |
| Subscriptions                            | Plans, not started: Keap keeps billing until the business switches each one over                               |

Files on a contact come with the shared file copier once it lands.

## Limits worth knowing

- **Keap's limits are 10 requests a second, 240 a minute and 30,000 a day per key.** The adapter keeps one request every 260 ms per key and waits out a 429 as long as Keap asks. A very large account can run into the daily cap. Batches Keap turns away for it are kept as errors, and **Try again** the next day brings them.
- **Keap cannot be asked what changed**, so a later run re-reads each category and the engine compares.
- **Counts:** most come from v1's totals and are exact. Where only v2 answers, up to ten pages are read and the count is marked as an estimate past that.

## Before the first real Keap move

The adapter follows Keap's published REST API (v1, v2 and the Services API) and was tested against a stand-in, not a live Keap account. Before the first client: connect a test Keap account, scan it, bring it into a throwaway business, read the report, take it back with **Take it back**, and write down what actually came across, category by category. Check two things by eye that Keap's documentation leaves open: that a subscription's price here matches Keap's (its `billing_amount` is read as dollars), and that no task turned up as an appointment (Keap's newer appointments list is called "task appointments"; rows with no start time are left out of it).
