const express = require('express');

const router = express.Router();
const pool = require('../config/db');

router.get('/', async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit) || 20, 100);

    const [rows] = await pool.query(
      `SELECT
         id,
         type,
         title,
         message,
         target_url,
         entity_id,
         is_read,
         created_at
       FROM notifications
       ORDER BY is_read ASC, created_at DESC
       LIMIT ?`,
      [limit]
    );

    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch notifications' });
  }
});

router.patch('/:id/read', async (req, res) => {
  try {
    const [result] = await pool.query('UPDATE notifications SET is_read = 1 WHERE id = ?', [req.params.id]);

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
