const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
const { initializeSchema } = require('./db/initSchema');

const app = express();
const PORT = process.env.PORT || 5000;

// ── Middleware ───────────────────────────────────────────────
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use('/images', express.static(path.join(__dirname, 'images')));

// ── Routes ──────────────────────────────────────────────────
const toursRoutes = require('./routes/tours');
const inquiriesRoutes = require('./routes/inquiries');
const contactsRoutes = require('./routes/contacts');
const enquiriesRoutes = require('./routes/enquiries');
const bookingsRoutes = require('./routes/bookings');
const notificationsRoutes = require('./routes/notifications');
const authRoutes = require('./routes/auth');
const driversRoutes = require('./routes/drivers');
const vehiclesRoutes = require('./routes/vehicles');
const confirmedTripsRoutes = require('./routes/confirmedTrips');
const userNotificationsRoutes = require('./routes/userNotifications');
const qrcodeRoutes = require('./routes/qrcode');

app.use('/api/tours', toursRoutes);
app.use('/api/inquiries', inquiriesRoutes);
app.use('/api/contacts', contactsRoutes);
app.use('/api/enquiries', enquiriesRoutes);
app.use('/api/bookings', bookingsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/drivers', driversRoutes);
app.use('/api/vehicles', vehiclesRoutes);
app.use('/api/confirmed-trips', confirmedTripsRoutes);
app.use('/api/user-notifications', userNotificationsRoutes);
app.use('/api/qrcode', qrcodeRoutes);

// ── Health Check ────────────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Tours & Travel API is running' });
});

// ── Auto-release drivers & vehicles after tour end ──────────
const pool = require('./config/db');

async function autoReleaseCompletedTrips() {
  try {
    // Find assigned trips where the tour's to_date is in the past
    const [trips] = await pool.query(
      `SELECT ct.id, ct.driver_id, ct.vehicle_id
       FROM confirmed_trips ct
       JOIN tours t ON t.id = ct.tour_id
       WHERE ct.trip_status = 'Assigned'
         AND t.to_date IS NOT NULL
         AND t.to_date < CURDATE()`
    );

    for (const trip of trips) {
      if (trip.driver_id) {
        await pool.query('UPDATE drivers SET status = ? WHERE id = ?', ['Available', trip.driver_id]);
      }
      if (trip.vehicle_id) {
        await pool.query('UPDATE vehicles SET status = ? WHERE id = ?', ['Available', trip.vehicle_id]);
      }
      await pool.query(
        `UPDATE confirmed_trips SET trip_status = 'Completed', completed_at = NOW() WHERE id = ?`,
        [trip.id]
      );
    }

    if (trips.length > 0) {
      console.log(`🔄 Auto-released ${trips.length} completed trip(s)`);
    }
  } catch (error) {
    console.error('❌ Auto-release error:', error.message);
  }
}

// ── Start Server ────────────────────────────────────────────
initializeSchema().finally(() => {
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });

  // Run auto-release on startup, then every hour
  autoReleaseCompletedTrips();
  setInterval(autoReleaseCompletedTrips, 60 * 60 * 1000);
});
