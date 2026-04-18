const express = require('express');

const router = express.Router();
const pool = require('../config/db');
const { saveDataUrlFile } = require('../utils/fileStorage');
const { createNotification } = require('../utils/notifications');


const IDENTITY_MIME_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const SCREENSHOT_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function parseJson(value, fallback = []) {
  if (!value) return fallback;
  if (Array.isArray(value) || typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}



async function saveIdentityProofs(files) {
  return Promise.all(
    files.map((file) =>
      saveDataUrlFile(file, {
        subdirectory: 'identity-proof',
        allowedMimeTypes: IDENTITY_MIME_TYPES,
        requiredMessage: 'Identity proof file is required',
        invalidTypeMessage: 'Identity proofs must be PDF, JPG, PNG, or WEBP files',
      })
    )
  );
}

async function savePaymentScreenshot(file) {
  return saveDataUrlFile(file, {
    subdirectory: 'payment-screenshot',
    allowedMimeTypes: SCREENSHOT_MIME_TYPES,
    requiredMessage: 'Payment screenshot is required',
    invalidTypeMessage: 'Payment screenshot must be JPG, PNG, or WEBP',
  });
}

async function upsertConfirmedTrip(booking) {
  await pool.query(
    `INSERT INTO confirmed_trips (
       booking_id,
       tour_id,
       customer_name,
       customer_phone,
       customer_email
     ) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       tour_id = VALUES(tour_id),
       customer_name = VALUES(customer_name),
       customer_phone = VALUES(customer_phone),
       customer_email = VALUES(customer_email)`,
    [booking.id, booking.tour_id, booking.full_name, booking.phone, booking.email]
  );
}

async function releaseConfirmedTripResources(trip) {
  if (trip?.driver_id) {
    await pool.query('UPDATE drivers SET status = ? WHERE id = ?', ['Available', trip.driver_id]);
  }

  if (trip?.vehicle_id) {
    await pool.query('UPDATE vehicles SET status = ? WHERE id = ?', ['Available', trip.vehicle_id]);
  }
}

// ── GET /api/bookings — List bookings for admin ─────────────
router.get('/', async (req, res) => {
  try {
    const requestedStatus = req.query.status;
    const filters = [];
    const params = [];

    if (requestedStatus && requestedStatus !== 'All') {
      filters.push('b.status = ?');
      params.push(requestedStatus);
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `SELECT
         b.id,
         b.tour_id,
         t.name AS tour_name,
         b.full_name,
         b.email,
         b.phone,
         b.from_date,
         b.to_date,
         b.number_of_persons,
         b.status,
         b.created_at
       FROM bookings b
       JOIN tours t ON t.id = b.tour_id
       ${whereClause}
       ORDER BY FIELD(b.status, 'Pending', 'Confirmed', 'Rejected'), b.created_at DESC`,
      params
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching bookings:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch bookings' });
  }
});

// ── GET /api/bookings/:id — Full booking detail ─────────────
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         b.*,
         t.name AS tour_name,
         t.destination,
         t.duration,
         t.price,
         t.image_url,
         t.available_capacity
       FROM bookings b
       JOIN tours t ON t.id = b.tour_id
       WHERE b.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const booking = rows[0];
    booking.travelers = parseJson(booking.travelers, []);
    booking.identity_proofs = parseJson(booking.identity_proofs, []);

    res.json({ success: true, data: booking });
  } catch (error) {
    console.error('Error fetching booking:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch booking' });
  }
});

// ── POST /api/bookings — Create a booking ───────────────────
router.post('/', async (req, res) => {
  try {
    const {
      tour_id,
      full_name,
      email,
      phone,
      from_date,
      to_date,
      number_of_persons,
      travelers,
      identity_proofs,
      payment_screenshot,
    } = req.body;

    if (!tour_id || !full_name || !email || !phone || !from_date || !to_date || !number_of_persons) {
      return res.status(400).json({
        success: false,
        message: 'All booking data fields are required',
      });
    }

    const travelerList = parseJson(travelers, []);
    if (travelerList.length !== Number(number_of_persons)) {
      return res.status(400).json({
        success: false,
        message: 'Traveler details must match the number of persons',
      });
    }

    const validTravelers = travelerList.every(
      (traveler) => traveler?.name && traveler?.age && traveler?.gender
    );
    if (!validTravelers) {
      return res.status(400).json({
        success: false,
        message: 'Each traveler must have name, age, and gender',
      });
    }

    const proofFiles = parseJson(identity_proofs, []);
    if (proofFiles.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one identity proof is required',
      });
    }

    const [tourRows] = await pool.query(
      'SELECT id, available_capacity FROM tours WHERE id = ?',
      [tour_id]
    );
    if (tourRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Tour not found' });
    }

    const tour = tourRows[0];

    if (Number(number_of_persons) > Number(tour.available_capacity)) {
      return res.status(400).json({
        success: false,
        message: 'Requested travelers exceed the available tour capacity',
      });
    }

    const identityProofUrls = await saveIdentityProofs(proofFiles);
    const paymentScreenshotUrl = await savePaymentScreenshot(payment_screenshot);

    const [result] = await pool.query(
      `INSERT INTO bookings (
        tour_id,
        full_name,
        email,
        phone,
        from_date,
        to_date,
        number_of_persons,
        travelers,
        identity_proofs,
        payment_screenshot_url,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        Number(tour_id),
        full_name.trim(),
        email.trim(),
        phone.trim(),
        from_date,
        to_date,
        Number(number_of_persons),
        JSON.stringify(travelerList),
        JSON.stringify(identityProofUrls),
        paymentScreenshotUrl,
      ]
    );

    await createNotification({
      type: 'booking',
      title: 'New booking request',
      message: `${full_name.trim()} submitted a booking for tour #${tour_id}`,
      target_url: `/dashboard/bookings/${result.insertId}`,
      entity_id: result.insertId,
    });

    res.status(201).json({
      success: true,
      message: 'Booking submitted successfully',
      data: { id: result.insertId },
    });
  } catch (error) {
    console.error('Error creating booking:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to submit booking',
    });
  }
});

// ── PATCH /api/bookings/:id/status — Update booking status ──
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    if (!['Confirmed', 'Rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Invalid booking status' });
    }

    const [rows] = await pool.query(
      `SELECT b.id, b.status, b.number_of_persons, b.tour_id, b.full_name, b.phone, b.email, t.available_capacity
       FROM bookings b
       JOIN tours t ON t.id = b.tour_id
       WHERE b.id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Booking not found' });
    }

    const booking = rows[0];
    const [tripRows] = await pool.query('SELECT * FROM confirmed_trips WHERE booking_id = ?', [booking.id]);
    const confirmedTrip = tripRows[0] || null;

    if (status === 'Confirmed' && booking.status !== 'Confirmed') {
      if (booking.available_capacity < booking.number_of_persons) {
        return res.status(400).json({
          success: false,
          message: 'Not enough tour capacity to confirm this booking',
        });
      }

      await pool.query(
        'UPDATE tours SET available_capacity = available_capacity - ? WHERE id = ?',
        [booking.number_of_persons, booking.tour_id]
      );
    }

    if (status === 'Rejected' && booking.status === 'Confirmed') {
      await pool.query(
        'UPDATE tours SET available_capacity = available_capacity + ? WHERE id = ?',
        [booking.number_of_persons, booking.tour_id]
      );
    }

    if (status === 'Confirmed') {
      await upsertConfirmedTrip({
        id: booking.id,
        tour_id: booking.tour_id,
        full_name: booking.full_name,
        phone: booking.phone,
        email: booking.email,
      });
    }

    if (status === 'Rejected' && confirmedTrip) {
      await releaseConfirmedTripResources(confirmedTrip);
      await pool.query('DELETE FROM confirmed_trips WHERE booking_id = ?', [booking.id]);
    }

    await pool.query('UPDATE bookings SET status = ? WHERE id = ?', [status, req.params.id]);

    const [updatedRows] = await pool.query(
      `SELECT
         b.*,
         t.name AS tour_name,
         t.destination,
         t.duration,
         t.price,
         t.image_url,
         t.available_capacity
       FROM bookings b
       JOIN tours t ON t.id = b.tour_id
       WHERE b.id = ?`,
      [req.params.id]
    );

    const updated = updatedRows[0];
    updated.travelers = parseJson(updated.travelers, []);
    updated.identity_proofs = parseJson(updated.identity_proofs, []);

    // ── Send user-side notification ──
    try {
      const notifType = status === 'Confirmed' ? 'booking_confirmed' : 'booking_rejected';
      const notifTitle = status === 'Confirmed'
        ? `Booking Confirmed — ${updated.tour_name}`
        : `Booking Rejected — ${updated.tour_name}`;
      const notifMessage = status === 'Confirmed'
        ? `Great news! Your booking for ${updated.tour_name} (${updated.destination}) has been confirmed. We're preparing your trip details.`
        : `We're sorry, your booking for ${updated.tour_name} (${updated.destination}) has been rejected. Please contact us for more information.`;
      const notifDetails = {
        booking_id: updated.id,
        tour_id: updated.tour_id,
        tour_name: updated.tour_name,
        destination: updated.destination,
        number_of_persons: updated.number_of_persons,
        price: updated.price,
        status,
      };

      await pool.query(
        `INSERT INTO user_notifications (user_email, type, title, message, details)
         VALUES (?, ?, ?, ?, ?)`,
        [booking.email.trim().toLowerCase(), notifType, notifTitle, notifMessage, JSON.stringify(notifDetails)]
      );
    } catch (notifError) {
      console.error('Error creating user notification:', notifError);
    }

    res.json({ success: true, data: updated });
  } catch (error) {
    console.error('Error updating booking status:', error);
    res.status(500).json({ success: false, message: 'Failed to update booking status' });
  }
});

module.exports = router;
