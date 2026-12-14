-- This makes sure that foreign_key constraints are observed and that errors will be thrown for violations
PRAGMA foreign_keys=ON;

BEGIN TRANSACTION;

-- Store the public identity used across organiser and attendee pages.
CREATE TABLE IF NOT EXISTS site_settings (
    settings_id INTEGER PRIMARY KEY CHECK (settings_id = 1),
    site_name TEXT NOT NULL,
    site_description TEXT NOT NULL
);

-- Store draft and published events, including ticket inventory and prices.
CREATE TABLE IF NOT EXISTS events (
    event_id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    event_date TEXT NOT NULL,
    full_ticket_quantity INTEGER NOT NULL DEFAULT 0 CHECK (full_ticket_quantity >= 0),
    full_ticket_price REAL NOT NULL DEFAULT 0 CHECK (full_ticket_price >= 0),
    concession_ticket_quantity INTEGER NOT NULL DEFAULT 0 CHECK (concession_ticket_quantity >= 0),
    concession_ticket_price REAL NOT NULL DEFAULT 0 CHECK (concession_ticket_price >= 0),
    state TEXT NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'published')),
    created_at TEXT NOT NULL,
    modified_at TEXT NOT NULL,
    published_at TEXT
);

-- Store attendee bookings and their unique confirmation references.
CREATE TABLE IF NOT EXISTS bookings (
    booking_id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_id INTEGER NOT NULL,
    booking_reference TEXT NOT NULL UNIQUE,
    attendee_name TEXT NOT NULL,
    full_tickets INTEGER NOT NULL DEFAULT 0 CHECK (full_tickets >= 0),
    concession_tickets INTEGER NOT NULL DEFAULT 0 CHECK (concession_tickets >= 0),
    booked_at TEXT NOT NULL,
    FOREIGN KEY (event_id) REFERENCES events(event_id) ON DELETE CASCADE
);

INSERT INTO site_settings (settings_id, site_name, site_description)
VALUES (1, 'Community Event Manager', 'Plan and book local events from one simple website.');

INSERT INTO events (
    title,
    description,
    event_date,
    full_ticket_quantity,
    full_ticket_price,
    concession_ticket_quantity,
    concession_ticket_price,
    state,
    created_at,
    modified_at,
    published_at
)
VALUES (
    'Morning Yoga',
    'A relaxed beginner-friendly yoga session.',
    strftime('%Y-%m-%dT%H:%M', 'now', '+7 days'),
    20,
    12.00,
    10,
    8.00,
    'published',
    datetime('now', '-3 days'),
    datetime('now', '-2 days'),
    datetime('now', '-2 days')
);

INSERT INTO events (
    title,
    description,
    event_date,
    full_ticket_quantity,
    full_ticket_price,
    concession_ticket_quantity,
    concession_ticket_price,
    state,
    created_at,
    modified_at
)
VALUES (
    'Gallery Talk Draft',
    'A draft listing for a future evening talk.',
    strftime('%Y-%m-%dT%H:%M', 'now', '+14 days'),
    30,
    15.00,
    12,
    9.00,
    'draft',
    datetime('now', '-1 day'),
    datetime('now', '-1 day')
);

COMMIT;
