const express = require('express');
const crypto = require('crypto');

const router = express.Router();
const pool = require('../config/db');
const { saveDataUrlFile } = require('../utils/fileStorage');
const { createNotification } = require('../utils/notifications');

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

const PHOTO_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const LICENSE_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

async function saveDriverPhoto(photo) {
  return saveDataUrlFile(photo, {
    subdirectory: 'driver-photo',
    allowedMimeTypes: PHOTO_MIME_TYPES,
    requiredMessage: 'Driver profile photo is required',
    invalidTypeMessage: 'Driver photo must be JPG, PNG, WEBP, or GIF',
  });
}

async function saveDriverLicense(license) {
  return saveDataUrlFile(license, {
    subdirectory: 'driver-license',
    allowedMimeTypes: LICENSE_MIME_TYPES,
    requiredMessage: 'Driver license document is required',
    invalidTypeMessage: 'License document must be PDF, JPG, PNG, WEBP, or GIF',
  });
}

function parseStatus(status) {
  if (status === 'On Trip') return 'On Trip';
  return 'Available';
}

// ── GET /api/drivers ────────────────────────────────────────
router.get('/', async (req, res) => {
  try {
    const requestedStatus = req.query.status;
    const approvalStatus = req.query.approval_status;
    const filters = [];
    const params = [];

    if (requestedStatus && requestedStatus !== 'All') {
      filters.push('status = ?');
      params.push(parseStatus(requestedStatus));
    }

    if (approvalStatus && approvalStatus !== 'All') {
      filters.push('approval_status = ?');
      params.push(approvalStatus);
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `SELECT id, name, phone, age, email, address, years_of_experience, profile_photo_url, license_number, license_expiry_date, license_document_url, approval_status, status, created_at
       FROM drivers
       ${whereClause}
       ORDER BY id ASC`
      ,
      params
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching drivers:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch drivers' });
  }
});

// ── POST /api/drivers ───────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const {
      name,
      phone,
      age,
      email,
      address,
      years_of_experience,
      license_number,
      license_expiry_date,
      profile_photo,
      license_document,
    } = req.body;

    if (
      !name ||
      !phone ||
      !age ||
      !email ||
      !address ||
      !years_of_experience ||
      !license_number ||
      !license_expiry_date ||
      !profile_photo ||
      !license_document
    ) {
      return res.status(400).json({
        success: false,
        message: 'All driver fields are required',
      });
    }

    const profilePhotoUrl = await saveDriverPhoto(profile_photo);
    const licenseDocumentUrl = await saveDriverLicense(license_document);

    const [result] = await pool.query(
      `INSERT INTO drivers (
        name,
        phone,
        age,
        email,
        address,
        years_of_experience,
        profile_photo_url,
        license_number,
        license_expiry_date,
        license_document_url,
        status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        phone.trim(),
        Number(age),
        email.trim().toLowerCase(),
        address.trim(),
        Number(years_of_experience),
        profilePhotoUrl,
        license_number.trim(),
        license_expiry_date,
        licenseDocumentUrl,
        'Available',
      ]
    );

    const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [result.insertId]);
    res.status(201).json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error creating driver:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create driver',
    });
  }
});

// ── PUT /api/drivers/:id ────────────────────────────────────
router.put('/:id', async (req, res) => {
  try {
    const [existingRows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [req.params.id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    const {
      name,
      phone,
      age,
      email,
      address,
      years_of_experience,
      license_number,
      license_expiry_date,
      profile_photo,
      license_document,
      status,
    } = req.body;

    if (
      !name ||
      !phone ||
      !age ||
      !email ||
      !address ||
      !years_of_experience ||
      !license_number ||
      !license_expiry_date
    ) {
      return res.status(400).json({
        success: false,
        message: 'All driver fields except files are required',
      });
    }

    const profilePhotoUrl = profile_photo?.dataUrl
      ? await saveDriverPhoto(profile_photo)
      : existingRows[0].profile_photo_url;
    const licenseDocumentUrl = license_document?.dataUrl
      ? await saveDriverLicense(license_document)
      : existingRows[0].license_document_url;

    await pool.query(
      `UPDATE drivers
       SET name = ?, phone = ?, age = ?, email = ?, address = ?, years_of_experience = ?, profile_photo_url = ?, license_number = ?, license_expiry_date = ?, license_document_url = ?, status = ?
       WHERE id = ?`,
      [
        name.trim(),
        phone.trim(),
        Number(age),
        email.trim().toLowerCase(),
        address.trim(),
        Number(years_of_experience),
        profilePhotoUrl,
        license_number.trim(),
        license_expiry_date,
        licenseDocumentUrl,
        parseStatus(status || existingRows[0].status),
        req.params.id,
      ]
    );

    const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error updating driver:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update driver',
    });
  }
});

// ── DELETE /api/drivers/:id ─────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM drivers WHERE id = ?', [req.params.id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    res.json({ success: true, message: 'Driver deleted successfully' });
  } catch (error) {
    console.error('Error deleting driver:', error);
    res.status(500).json({ success: false, message: 'Failed to delete driver' });
  }
});

// ── PATCH /api/drivers/:id/status ──────────────────────────
router.patch('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const nextStatus = parseStatus(status);

    const [result] = await pool.query('UPDATE drivers SET status = ? WHERE id = ?', [
      nextStatus,
      req.params.id,
    ]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error updating driver status:', error);
    res.status(500).json({ success: false, message: 'Failed to update driver status' });
  }
});

// ── POST /api/drivers/register — Driver self-registration ───
router.post('/register', async (req, res) => {
  try {
    const {
      name,
      phone,
      age,
      email,
      address,
      years_of_experience,
      license_number,
      license_expiry_date,
      profile_photo,
      license_document,
      password,
      confirm_password,
    } = req.body;

    if (
      !name ||
      !phone ||
      !age ||
      !email ||
      !address ||
      !years_of_experience ||
      !license_number ||
      !license_expiry_date ||
      !profile_photo ||
      !license_document ||
      !password ||
      !confirm_password
    ) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required',
      });
    }

    if (typeof password !== 'string' || password.length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long',
      });
    }

    if (password !== confirm_password) {
      return res.status(400).json({
        success: false,
        message: 'Password and confirm password must match',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check for duplicate email in drivers table
    const [existingDrivers] = await pool.query(
      'SELECT id FROM drivers WHERE email = ?',
      [normalizedEmail]
    );
    if (existingDrivers.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'A driver with this email already exists',
      });
    }

    const profilePhotoUrl = await saveDriverPhoto(profile_photo);
    const licenseDocumentUrl = await saveDriverLicense(license_document);

    const [result] = await pool.query(
      `INSERT INTO drivers (
        name, phone, age, email, address, years_of_experience,
        profile_photo_url, license_number, license_expiry_date,
        license_document_url, password_hash, approval_status, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', 'Available')`,
      [
        name.trim(),
        phone.trim(),
        Number(age),
        normalizedEmail,
        address.trim(),
        Number(years_of_experience),
        profilePhotoUrl,
        license_number.trim(),
        license_expiry_date,
        licenseDocumentUrl,
        hashPassword(password),
      ]
    );

    // Create admin notification
    await createNotification({
      type: 'driver_request',
      title: 'New driver registration request',
      message: `${name.trim()} has registered as a driver and is awaiting approval`,
      target_url: '/dashboard/drivers',
      entity_id: result.insertId,
    });

    const [rows] = await pool.query(
      'SELECT id, name, email, approval_status FROM drivers WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      success: true,
      message: 'Driver registration submitted for approval',
      data: {
        id: rows[0].id,
        full_name: rows[0].name,
        email: rows[0].email,
        role: 'driver',
        approval_status: rows[0].approval_status,
      },
    });
  } catch (error) {
    console.error('Error registering driver:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to register driver',
    });
  }
});

// ── GET /api/drivers/:id/profile — Driver's own profile ─────
router.get('/:id/profile', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, phone, age, email, address, years_of_experience,
              profile_photo_url, license_number, license_expiry_date,
              license_document_url, approval_status, status, created_at
       FROM drivers WHERE id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error fetching driver profile:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch driver profile' });
  }
});

// ── PATCH /api/drivers/:id/approval — Admin approve/reject ──
router.patch('/:id/approval', async (req, res) => {
  try {
    const { approval_status } = req.body;

    if (!['Approved', 'Rejected'].includes(approval_status)) {
      return res.status(400).json({
        success: false,
        message: 'approval_status must be Approved or Rejected',
      });
    }

    const [result] = await pool.query(
      'UPDATE drivers SET approval_status = ? WHERE id = ?',
      [approval_status, req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Driver not found' });
    }

    const [rows] = await pool.query('SELECT * FROM drivers WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error updating driver approval:', error);
    res.status(500).json({ success: false, message: 'Failed to update driver approval' });
  }
});

// ── GET /api/drivers/:id/trips — Driver's assigned trips ────
router.get('/:id/trips', async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT ct.id, ct.booking_id, ct.tour_id, ct.customer_name, ct.customer_phone,
              ct.customer_email, ct.trip_status, ct.assigned_at, ct.completed_at, ct.created_at,
              t.name AS tour_name, t.destination, t.duration, t.from_date, t.to_date,
              v.vehicle_name, v.vehicle_number
       FROM confirmed_trips ct
       JOIN tours t ON t.id = ct.tour_id
       LEFT JOIN vehicles v ON v.id = ct.vehicle_id
       WHERE ct.driver_id = ?
       ORDER BY ct.created_at DESC`,
      [req.params.id]
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching driver trips:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch driver trips' });
  }
});

module.exports = router;
