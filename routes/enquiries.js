const express = require('express')

const router = express.Router()
const pool = require('../config/db')

router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, message, created_at FROM contacts ORDER BY created_at DESC'
    )
    res.json({ success: true, data: rows })
  } catch (error) {
    console.error('Error fetching enquiries:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch enquiries' })
  }
})

router.get('/:id', async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, name, email, message, created_at FROM contacts WHERE id = ?',
      [req.params.id]
    )
    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Enquiry not found' })
    }
    res.json({ success: true, data: rows[0] })
  } catch (error) {
    console.error('Error fetching enquiry:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch enquiry' })
  }
})

module.exports = router
