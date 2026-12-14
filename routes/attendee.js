/**
 * attendee.js
 * Public attendee routes for finding events and booking tickets.
 */

const crypto = require("crypto");
const express = require("express");
const router = express.Router();

const PUBLISHED_EVENT_BASE_SQL = `
    SELECT
        events.*,
        COALESCE(SUM(bookings.full_tickets), 0) AS full_tickets_booked,
        COALESCE(SUM(bookings.concession_tickets), 0) AS concession_tickets_booked
    FROM events
    LEFT JOIN bookings ON events.event_id = bookings.event_id
    WHERE events.state = 'published'
`;

function getOne(sql, params = []) {
    return new Promise(function (resolve, reject) {
        global.db.get(sql, params, function (err, row) {
            if (err) {
                reject(err);
                return;
            }

            resolve(row);
        });
    });
}

function getAll(sql, params = []) {
    return new Promise(function (resolve, reject) {
        global.db.all(sql, params, function (err, rows) {
            if (err) {
                reject(err);
                return;
            }

            resolve(rows);
        });
    });
}

function runCommand(sql, params = []) {
    return new Promise(function (resolve, reject) {
        global.db.run(sql, params, function (err) {
            if (err) {
                reject(err);
                return;
            }

            resolve({
                lastID: this.lastID,
                changes: this.changes
            });
        });
    });
}

function createReferenceCode() {
    const timePart = Date.now().toString(36).toUpperCase();
    const randomPart = crypto.randomBytes(3).toString("hex").toUpperCase();

    return `BK-${timePart}-${randomPart}`;
}

function ticketRequestFrom(body) {
    return {
        attendeeName: (body.attendee_name || "").trim(),
        fullTickets: Number(body.full_tickets || "0"),
        concessionTickets: Number(body.concession_tickets || "0")
    };
}

function bookingRequestIsInvalid(request) {
    const quantities = [request.fullTickets, request.concessionTickets];

    return !request.attendeeName ||
        quantities.some(function (quantity) {
            return !Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 0;
        }) ||
        request.fullTickets + request.concessionTickets < 1;
}

function remainingTickets(event) {
    return {
        full: event.full_ticket_quantity - event.full_tickets_booked,
        concession: event.concession_ticket_quantity - event.concession_tickets_booked
    };
}

async function rollbackAndThen(nextStep) {
    await runCommand("ROLLBACK");
    nextStep();
}

/**
 * @desc Display the attendee home page.
 * Inputs: optional search query.
 * Outputs: site settings and matching published events ordered by event date.
 */
router.get("/", async function (req, res, next) {
    const searchText = (req.query.search || "").trim();
    const searchPattern = `%${searchText}%`;
    const eventsSql = `
        ${PUBLISHED_EVENT_BASE_SQL}
        AND (? = '' OR events.title LIKE ? OR events.description LIKE ?)
        GROUP BY events.event_id
        ORDER BY events.event_date ASC
    `;

    try {
        // Database interaction: read public settings and published events filtered by attendee search.
        // Inputs: settings_id 1 and optional search text. Outputs: settings row and event rows.
        const [settings, events] = await Promise.all([
            getOne("SELECT * FROM site_settings WHERE settings_id = 1"),
            getAll(eventsSql, [searchText, searchPattern, searchPattern])
        ]);

        res.render("attendee-home.ejs", {
            settings,
            events,
            searchTerm: searchText
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Display one published event and its booking form.
 * Inputs: event id in the URL.
 * Outputs: selected event with current ticket availability.
 */
router.get("/events/:id", async function (req, res, next) {
    try {
        // Database interaction: read one published event with booking totals.
        // Inputs: event_id URL parameter. Outputs: matching published event row.
        const event = await getOne(
            `${PUBLISHED_EVENT_BASE_SQL} AND events.event_id = ? GROUP BY events.event_id`,
            [req.params.id]
        );

        if (!event) {
            res.status(404).send("Event not found");
            return;
        }

        res.render("attendee-event.ejs", {
            event,
            error: null,
            success: false
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Book tickets for one published event.
 * Inputs: event id, attendee name, full ticket count, and concession ticket count.
 * Outputs: saved booking and redirect to confirmation, or validation error.
 */
router.post("/events/:id/book", async function (req, res, next) {
    const ticketRequest = ticketRequestFrom(req.body);

    try {
        // Database interaction: begin a write transaction so ticket availability and insert stay consistent.
        // Inputs: none. Outputs: transaction lock until commit or rollback.
        await runCommand("BEGIN IMMEDIATE TRANSACTION");

        // Database interaction: fetch event availability inside the transaction.
        // Inputs: event_id URL parameter. Outputs: current booking totals for this event.
        const event = await getOne(
            `${PUBLISHED_EVENT_BASE_SQL} AND events.event_id = ? GROUP BY events.event_id`,
            [req.params.id]
        );

        if (!event) {
            await rollbackAndThen(function () {
                res.status(404).send("Event not found");
            });
            return;
        }

        const available = remainingTickets(event);
        const unavailable = ticketRequest.fullTickets > available.full ||
            ticketRequest.concessionTickets > available.concession;

        if (bookingRequestIsInvalid(ticketRequest) || unavailable) {
            await rollbackAndThen(function () {
                res.status(400).render("attendee-event.ejs", {
                    event,
                    error: "Please enter your name and choose ticket quantities that are still available.",
                    success: false
                });
            });
            return;
        }

        const bookingReference = createReferenceCode();

        // Database interaction: insert the booking before committing the transaction.
        // Inputs: event_id, generated reference, attendee name, and ticket quantities. Outputs: booking row.
        await runCommand(
            "INSERT INTO bookings (event_id, booking_reference, attendee_name, full_tickets, concession_tickets, booked_at) VALUES (?, ?, ?, ?, ?, datetime('now'))",
            [
                req.params.id,
                bookingReference,
                ticketRequest.attendeeName,
                ticketRequest.fullTickets,
                ticketRequest.concessionTickets
            ]
        );

        // Database interaction: commit the successful booking.
        // Inputs: active transaction. Outputs: persisted booking data.
        await runCommand("COMMIT");
        res.redirect(`/attendee/bookings/${bookingReference}`);
    } catch (err) {
        try {
            await runCommand("ROLLBACK");
        } catch (rollbackErr) {
            // Ignore rollback errors caused by SQLite already closing the transaction.
        }

        next(err);
    }
});

/**
 * @desc Display the booking confirmation page.
 * Inputs: booking reference in the URL.
 * Outputs: booking confirmation details.
 */
router.get("/bookings/:reference", async function (req, res, next) {
    const confirmationSql = `
        SELECT
            bookings.*,
            events.title,
            events.event_date,
            events.full_ticket_price,
            events.concession_ticket_price
        FROM bookings
        INNER JOIN events ON bookings.event_id = events.event_id
        WHERE bookings.booking_reference = ?
    `;

    try {
        // Database interaction: find one booking by reference and join its event details.
        // Inputs: booking reference URL parameter. Outputs: booking confirmation row.
        const booking = await getOne(confirmationSql, [req.params.reference]);

        if (!booking) {
            res.status(404).send("Booking not found");
            return;
        }

        res.render("booking-confirmation.ejs", {
            booking
        });
    } catch (err) {
        next(err);
    }
});

module.exports = router;
