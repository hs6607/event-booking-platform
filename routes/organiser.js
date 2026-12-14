/**
 * organiser.js
 * Organiser-facing routes for settings, event publishing, and booking review.
 */

const express = require("express");
const router = express.Router();

const EVENT_WITH_SALES_SQL = `
    SELECT
        events.*,
        COALESCE(SUM(bookings.full_tickets), 0) AS full_tickets_booked,
        COALESCE(SUM(bookings.concession_tickets), 0) AS concession_tickets_booked
    FROM events
    LEFT JOIN bookings ON events.event_id = bookings.event_id
    WHERE events.state = ?
    GROUP BY events.event_id
    ORDER BY events.event_date ASC
`;

function fetchOne(sql, params = []) {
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

function fetchMany(sql, params = []) {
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

function runSql(sql, params = []) {
    return new Promise(function (resolve, reject) {
        global.db.run(sql, params, function (err) {
            if (err) {
                reject(err);
                return;
            }

            resolve({
                changes: this.changes,
                lastID: this.lastID
            });
        });
    });
}

function readSiteSettings() {
    // Database interaction: fetch the single settings row used by organiser and attendee pages.
    // Inputs: fixed settings_id 1. Outputs: current public site name and description.
    return fetchOne("SELECT * FROM site_settings WHERE settings_id = 1");
}

function isWholeNonNegativeNumber(value) {
    return Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

function isValidMoneyValue(value) {
    return Number.isFinite(value) && value >= 0;
}

/**
 * @desc Display the organiser home page.
 * Inputs: none.
 * Outputs: organiser dashboard with settings, published events, and draft events.
 */
router.get("/", async function (req, res, next) {
    try {
        const [settings, publishedEvents, draftEvents] = await Promise.all([
            readSiteSettings(),

            // Database interaction: read published events with booking totals.
            // Inputs: state 'published'. Outputs: published event records plus booked-ticket counts.
            fetchMany(EVENT_WITH_SALES_SQL, ["published"]),

            // Database interaction: read draft events with booking totals.
            // Inputs: state 'draft'. Outputs: draft event records plus booked-ticket counts.
            fetchMany(EVENT_WITH_SALES_SQL, ["draft"])
        ]);

        res.render("organiser-home.ejs", {
            settings,
            publishedEvents,
            draftEvents
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Display the organiser bookings page.
 * Inputs: none.
 * Outputs: booking list with event details, ticket totals, and revenue summary.
 */
router.get("/bookings", async function (req, res, next) {
    const bookingListSql = `
        SELECT
            bookings.*,
            events.title,
            events.event_date,
            events.full_ticket_price,
            events.concession_ticket_price,
            (bookings.full_tickets * events.full_ticket_price) +
            (bookings.concession_tickets * events.concession_ticket_price) AS booking_total
        FROM bookings
        INNER JOIN events ON bookings.event_id = events.event_id
        ORDER BY events.event_date ASC, bookings.booked_at DESC
    `;

    const totalsSql = `
        SELECT
            COALESCE(SUM(bookings.full_tickets), 0) AS full_tickets_booked,
            COALESCE(SUM(bookings.concession_tickets), 0) AS concession_tickets_booked,
            COALESCE(SUM(
                (bookings.full_tickets * events.full_ticket_price) +
                (bookings.concession_tickets * events.concession_ticket_price)
            ), 0) AS total_revenue
        FROM bookings
        INNER JOIN events ON bookings.event_id = events.event_id
    `;

    try {
        // Database interaction: read all bookings and calculate organiser-level totals.
        // Inputs: none. Outputs: booking rows and aggregate ticket/revenue values.
        const [bookings, totals] = await Promise.all([
            fetchMany(bookingListSql),
            fetchOne(totalsSql)
        ]);

        res.render("organiser-bookings.ejs", {
            bookings,
            totals
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Cancel a booking from the organiser bookings page.
 * Inputs: booking id in the URL.
 * Outputs: removed booking, then redirect back to booking management.
 */
router.post("/bookings/:id/cancel", async function (req, res, next) {
    try {
        // Database interaction: remove one booking by booking_id.
        // Inputs: booking_id URL parameter. Outputs: booking row deleted if it exists.
        await runSql("DELETE FROM bookings WHERE booking_id = ?", [req.params.id]);
        res.redirect("/organiser/bookings");
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Create a blank draft event.
 * Inputs: none.
 * Outputs: new draft event, then redirect to its edit page.
 */
router.post("/events/create", async function (req, res, next) {
    const newDraftSql = `
        INSERT INTO events (
            title,
            description,
            event_date,
            state,
            created_at,
            modified_at
        )
        VALUES (
            'Untitled event',
            '',
            strftime('%Y-%m-%dT%H:%M', 'now', '+7 days'),
            'draft',
            datetime('now'),
            datetime('now')
        )
    `;

    try {
        // Database interaction: insert an editable draft with starter values.
        // Inputs: server-defined defaults. Outputs: new event_id.
        const result = await runSql(newDraftSql);
        res.redirect(`/organiser/events/${result.lastID}/edit`);
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Display the site settings form.
 * Inputs: none.
 * Outputs: settings form populated from the database.
 */
router.get("/settings", async function (req, res, next) {
    try {
        res.render("settings.ejs", {
            settings: await readSiteSettings(),
            error: null
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Update the site settings.
 * Inputs: site_name and site_description form fields.
 * Outputs: updated settings or validation message.
 */
router.post("/settings", async function (req, res, next) {
    const editedSettings = {
        site_name: (req.body.site_name || "").trim(),
        site_description: (req.body.site_description || "").trim()
    };

    if (!editedSettings.site_name || !editedSettings.site_description) {
        res.status(400).render("settings.ejs", {
            settings: editedSettings,
            error: "Please complete both settings fields."
        });
        return;
    }

    try {
        // Database interaction: update the single site settings row.
        // Inputs: validated name and description. Outputs: persisted site settings.
        await runSql(
            "UPDATE site_settings SET site_name = ?, site_description = ? WHERE settings_id = 1",
            [editedSettings.site_name, editedSettings.site_description]
        );

        res.redirect("/organiser");
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Display the event edit page.
 * Inputs: event id in the URL.
 * Outputs: event form populated with the selected event.
 */
router.get("/events/:id/edit", async function (req, res, next) {
    try {
        // Database interaction: fetch one event by event_id.
        // Inputs: event_id URL parameter. Outputs: selected event row.
        const event = await fetchOne("SELECT * FROM events WHERE event_id = ?", [req.params.id]);

        if (!event) {
            res.status(404).send("Event not found");
            return;
        }

        res.render("edit-event.ejs", {
            event,
            error: null
        });
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Save changes to an event.
 * Inputs: event id in the URL and event form fields.
 * Outputs: saved event or validation message.
 */
router.post("/events/:id/edit", async function (req, res, next) {
    const submittedEvent = {
        event_id: req.params.id,
        title: (req.body.title || "").trim(),
        description: (req.body.description || "").trim(),
        event_date: req.body.event_date,
        full_ticket_quantity: Number(req.body.full_ticket_quantity),
        full_ticket_price: Number(req.body.full_ticket_price),
        concession_ticket_quantity: Number(req.body.concession_ticket_quantity),
        concession_ticket_price: Number(req.body.concession_ticket_price)
    };

    const pricesAreInvalid = [
        submittedEvent.full_ticket_price,
        submittedEvent.concession_ticket_price
    ].some(function (price) {
        return !isValidMoneyValue(price);
    });

    const quantitiesAreInvalid = [
        submittedEvent.full_ticket_quantity,
        submittedEvent.concession_ticket_quantity
    ].some(function (quantity) {
        return !isWholeNonNegativeNumber(quantity);
    });

    if (
        !submittedEvent.title ||
        !submittedEvent.description ||
        !submittedEvent.event_date ||
        pricesAreInvalid ||
        quantitiesAreInvalid
    ) {
        res.status(400).render("edit-event.ejs", {
            event: submittedEvent,
            error: "Please complete the title, description, date, and all ticket fields with valid values."
        });
        return;
    }

    const saveEventSql = `
        UPDATE events
        SET
            title = ?,
            description = ?,
            event_date = ?,
            full_ticket_quantity = ?,
            full_ticket_price = ?,
            concession_ticket_quantity = ?,
            concession_ticket_price = ?,
            modified_at = datetime('now')
        WHERE event_id = ?
    `;

    try {
        // Database interaction: update event details and modified timestamp.
        // Inputs: validated form values and event_id. Outputs: updated event row.
        const result = await runSql(saveEventSql, [
            submittedEvent.title,
            submittedEvent.description,
            submittedEvent.event_date,
            submittedEvent.full_ticket_quantity,
            submittedEvent.full_ticket_price,
            submittedEvent.concession_ticket_quantity,
            submittedEvent.concession_ticket_price,
            submittedEvent.event_id
        ]);

        if (result.changes === 0) {
            res.status(404).send("Event not found");
            return;
        }

        res.redirect("/organiser");
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Publish a draft event.
 * Inputs: event id in the URL.
 * Outputs: published event with publication timestamp.
 */
router.post("/events/:id/publish", async function (req, res, next) {
    try {
        // Database interaction: switch one draft event to published and stamp published_at.
        // Inputs: event_id URL parameter. Outputs: updated event state.
        await runSql(
            "UPDATE events SET state = 'published', published_at = datetime('now'), modified_at = datetime('now') WHERE event_id = ? AND state = 'draft'",
            [req.params.id]
        );

        res.redirect("/organiser");
    } catch (err) {
        next(err);
    }
});

/**
 * @desc Delete an event.
 * Inputs: event id in the URL.
 * Outputs: deleted event and related bookings, then redirect to organiser home.
 */
router.post("/events/:id/delete", async function (req, res, next) {
    try {
        // Database interaction: delete one event; booking rows are removed by the foreign-key cascade.
        // Inputs: event_id URL parameter. Outputs: removed event if it exists.
        await runSql("DELETE FROM events WHERE event_id = ?", [req.params.id]);
        res.redirect("/organiser");
    } catch (err) {
        next(err);
    }
});

module.exports = router;
