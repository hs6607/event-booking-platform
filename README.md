# Event Booking Platform

A full stack event booking application built with Express, EJS, and SQLite. It supports attendee event discovery and booking, organiser event management, settings, booking administration, ticket totals, revenue totals, and booking confirmation references.

## Setup

Requires Node.js 16 or newer and npm 8 or newer.

Install dependencies:

```bash
npm install
```

Build the SQLite database:

```bash
npm run build-db
```

Start the application:

```bash
npm start
```

The `build-db` step creates the local SQLite database from `db_schema.sql`. To remove the generated database and rebuild it, use:

```bash
npm run clean-db
npm run build-db
```

Open the site at:

```text
http://localhost:3000
```

## Pages to Check

- Home: `http://localhost:3000/`
- Organiser: `http://localhost:3000/organiser`
- Site settings: `http://localhost:3000/organiser/settings`
- Organiser bookings: `http://localhost:3000/organiser/bookings`
- Attendee: `http://localhost:3000/attendee`

## Features

- Attendee search for published events.
- Booking confirmation page with a unique booking reference.
- Organiser booking management with ticket and revenue totals.

## Tech

- Node.js and Express
- EJS templates
- SQLite

## Engineering notes

- Routes are separated by responsibility for attendee, organiser, and user workflows, keeping request handling out of the EJS templates.
- The SQLite schema uses related tables for users, events, and bookings so organiser totals and attendee confirmations can be derived from stored records.
- The application deliberately rebuilds its local database from `db_schema.sql`, making the demo state reproducible for reviewers.
