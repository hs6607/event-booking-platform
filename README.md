# Event Booking Platform

A full stack event booking application built with Express, EJS, and SQLite. It supports attendee event discovery and booking, organiser event management, settings, booking administration, ticket totals, revenue totals, and booking confirmation references.

## Setup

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
npm run start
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
