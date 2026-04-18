const pool = require('../config/db');

async function createNotification({ type, title, message, target_url, entity_id }) {
  await pool.query(
    `INSERT INTO notifications (type, title, message, target_url, entity_id, is_read)
     VALUES (?, ?, ?, ?, ?, 0)`,
    [type, title, message, target_url, entity_id]
  );
}

module.exports = {
  createNotification,
};
