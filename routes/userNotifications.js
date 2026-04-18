const express = require('express');

const router = express.Router();
const pool = require('../config/db');

// ── GET /api/user-notifications — List notifications for a user ──
router.get('/', async (req, res) => {
  try {
    const email = (req.query.email || '').trim().toLowerCase();

    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    const limit = Math.min(Number(req.query.limit) || 30, 100);

    const [rows] = await pool.query(
      `SELECT id, user_email, type, title, message, is_read, created_at
       FROM user_notifications
       WHERE user_email = ?
       ORDER BY is_read ASC, created_at DESC
       LIMIT ?`,
      [email, limit]
    );

    const [unreadRows] = await pool.query(
      'SELECT COUNT(*) AS count FROM user_notifications WHERE user_email = ? AND is_read = 0',
      [email]
    );

    res.json({
      success: true,
      data: rows,
      unread_count: unreadRows[0].count,
    });
  } catch (error) {
    console.error('Error fetching user notifications:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch notifications' });
  }
});

// ── GET /api/user-notifications/:id — Single notification with details ──
router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM user_notifications WHERE id = ?',
      [req.params.id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    // Auto-mark as read
    if (!rows[0].is_read) {
      await pool.query('UPDATE user_notifications SET is_read = 1 WHERE id = ?', [req.params.id]);
    }

    const notification = rows[0];

    // Parse details JSON
    if (notification.details && typeof notification.details === 'string') {
      try {
        notification.details = JSON.parse(notification.details);
      } catch {
        notification.details = {};
      }
    }

    res.json({ success: true, data: notification });
  } catch (error) {
    console.error('Error fetching notification:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch notification' });
  }
});

// ── PATCH /api/user-notifications/:id/read — Mark as read ──
router.patch('/:id/read', async (req, res) => {
  try {
    const [result] = await pool.query(
      'UPDATE user_notifications SET is_read = 1 WHERE id = ?',
      [req.params.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found' });
    }

    res.json({ success: true, message: 'Notification marked as read' });
  } catch (error) {
    console.error('Error updating notification:', error);
    res.status(500).json({ success: false, message: 'Failed to update notification' });
  }
});

module.exports = router;
