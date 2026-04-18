const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { createNotification } = require('../utils/notifications');

// ── POST /api/contacts — Submit a contact form message ──────
router.post('/', async (req, res) => {
  try {
    const { name, email, message } = req.body;

    // Validation
    if (!name || !email || !message) {
      return res.status(400).json({
        success: false,
        message: 'Name, email, and message are required',
      });
    }

    // Insert contact message
    const [result] = await pool.query(
      'INSERT INTO contacts (name, email, message) VALUES (?, ?, ?)',
      [name, email, message]
    );

    await createNotification({
      type: 'enquiry',
      title: 'New enquiry received',
      message: `${name.trim()} sent a new enquiry`,
      target_url: `/dashboard/enquiries/${result.insertId}`,
      entity_id: result.insertId,
    });

    res.status(201).json({
      success: true,
      message: 'Message sent successfully',
      data: { id: result.insertId },
    });
  } catch (error) {
    console.error('Error submitting contact:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to send message' });
  }
});

module.exports = router;
