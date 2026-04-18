const express = require('express');
const router = express.Router();
const pool = require('../config/db');

// ── POST /api/inquiries — Submit an inquiry for a tour ──────
router.post('/', async (req, res) => {
  try {
    const { tour_id, name, email, phone, message } = req.body;

    // Validation
    if (!tour_id || !name || !email || !phone) {
      return res.status(400).json({
        success: false,
        message: 'Tour ID, name, email, and phone are required',
      });
    }

    // Verify tour exists
    const [tour] = await pool.query('SELECT id FROM tours WHERE id = ?', [
      tour_id,
    ]);
    if (tour.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Tour not found',
      });
    }

    // Insert inquiry
    const [result] = await pool.query(
      'INSERT INTO inquiries (tour_id, name, email, phone, message) VALUES (?, ?, ?, ?, ?)',
      [tour_id, name, email, phone, message || '']
    );

    res.status(201).json({
      success: true,
      message: 'Inquiry submitted successfully',
      data: { id: result.insertId },
    });
  } catch (error) {
    console.error('Error submitting inquiry:', error);
    res
      .status(500)
      .json({ success: false, message: 'Failed to submit inquiry' });
  }
});

module.exports = router;
