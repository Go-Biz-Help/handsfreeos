-- =============================================================================
-- More CRMs a business can move here from (20261027040600).
--
--        The owner, 3 Dec 2026, asked for an importer for every CRM with an
--        API: Pipedrive, Zoho CRM, Keap, ActiveCampaign, Close, Freshsales and
--        Copper join the systems already named (Salesforce, HubSpot, Jobber
--        and Housecall Pro were there from the start, 0064).
--
-- Only adds enum values, at the end and in this order, which the Drizzle
-- mirror copies. Nothing uses them in this file, so adding them inside the
-- migration's transaction is safe.
-- =============================================================================

alter type app.migration_source add value if not exists 'pipedrive';
alter type app.migration_source add value if not exists 'zoho';
alter type app.migration_source add value if not exists 'keap';
alter type app.migration_source add value if not exists 'activecampaign';
alter type app.migration_source add value if not exists 'close';
alter type app.migration_source add value if not exists 'freshsales';
alter type app.migration_source add value if not exists 'copper';
