-- A broadcast's notification gets its own short words (the owner, 4 Dec 2026: "can we separate the message for the
-- email and the notification. the notification should be shorter so it fits."). The bell and phones show
-- `notification_text` under the title; left empty, the start of the message, cut short. The email still has the
-- whole message. 120 characters is what fits in the bell's three lines and on a phone's lock screen.
alter table platform.broadcasts
  add column notification_text text not null default ''
    check (length(notification_text) <= 120);

comment on column platform.broadcasts.notification_text is
  'The notification''s words under its title, on the bell and on phones; the start of the message when empty.';
