const express = require('express')

const router = express.Router()
const pool = require('../config/db')
const { saveDataUrlFile } = require('../utils/fileStorage')

const IMAGE_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
}

const VEHICLE_TYPES = new Set(['Car', 'SUV', 'Tempo Traveller', 'Bus'])
const FUEL_TYPES = new Set(['Petrol', 'Diesel', 'CNG', 'Electric'])

function parseStatus(status) {
  return status === 'On Trip' ? 'On Trip' : 'Available'
}

function parseVehicleType(value) {
  return VEHICLE_TYPES.has(value) ? value : 'Car'
}

function parseFuelType(value) {
  return FUEL_TYPES.has(value) ? value : 'Petrol'
}

async function saveVehicleImage(image) {
  return saveDataUrlFile(image, {
    subdirectory: 'vehicle',
    allowedMimeTypes: IMAGE_MIME_TYPES,
    requiredMessage: 'Vehicle image is required',
    invalidTypeMessage: 'Vehicle image must be JPG, PNG, WEBP, or GIF',
  })
}

router.get('/', async (req, res) => {
  try {
    const requestedStatus = req.query.status;
    const filters = [];
    const params = [];

    if (requestedStatus && requestedStatus !== 'All') {
      filters.push('status = ?');
      params.push(parseStatus(requestedStatus));
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';

    const [rows] = await pool.query(
      `SELECT id, vehicle_name, vehicle_number, seating_capacity, vehicle_type, fuel_type, image_url, status, created_at
       FROM vehicles
       ${whereClause}
       ORDER BY id ASC`
      ,
      params
    )
    res.json({ success: true, data: rows })
  } catch (error) {
    console.error('Error fetching vehicles:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch vehicles' })
  }
})

router.post('/', async (req, res) => {
  try {
    const { vehicle_name, vehicle_number, seating_capacity, vehicle_type, fuel_type, image } = req.body

    if (!vehicle_name || !vehicle_number || !seating_capacity || !vehicle_type || !fuel_type || !image) {
      return res.status(400).json({ success: false, message: 'All vehicle fields are required' })
    }

    const imageUrl = await saveVehicleImage(image)

    const [result] = await pool.query(
      `INSERT INTO vehicles (
        vehicle_name, vehicle_number, seating_capacity, vehicle_type, fuel_type, image_url, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        vehicle_name.trim(),
        vehicle_number.trim().toUpperCase(),
        Number(seating_capacity),
        parseVehicleType(vehicle_type),
        parseFuelType(fuel_type),
        imageUrl,
        'Available',
      ]
    )

    const [rows] = await pool.query('SELECT * FROM vehicles WHERE id = ?', [result.insertId])
    res.status(201).json({ success: true, data: rows[0] })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Vehicle number must be unique' })
    }
    console.error('Error creating vehicle:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to create vehicle' })
  }
})

router.put('/:id', async (req, res) => {
  try {
    const [existingRows] = await pool.query('SELECT * FROM vehicles WHERE id = ?', [req.params.id])
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' })
    }

    const { vehicle_name, vehicle_number, seating_capacity, vehicle_type, fuel_type, image, status } = req.body

    if (!vehicle_name || !vehicle_number || !seating_capacity || !vehicle_type || !fuel_type) {
      return res.status(400).json({ success: false, message: 'All vehicle fields except image are required' })
    }

    const imageUrl = image?.dataUrl ? await saveVehicleImage(image) : existingRows[0].image_url

    await pool.query(
      `UPDATE vehicles
       SET vehicle_name = ?, vehicle_number = ?, seating_capacity = ?, vehicle_type = ?, fuel_type = ?, image_url = ?, status = ?
       WHERE id = ?`,
      [
        vehicle_name.trim(),
        vehicle_number.trim().toUpperCase(),
        Number(seating_capacity),
        parseVehicleType(vehicle_type),
        parseFuelType(fuel_type),
        imageUrl,
        parseStatus(status || existingRows[0].status),
        req.params.id,
      ]
    )

    const [rows] = await pool.query('SELECT * FROM vehicles WHERE id = ?', [req.params.id])
    res.json({ success: true, data: rows[0] })
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(400).json({ success: false, message: 'Vehicle number must be unique' })
    }
    console.error('Error updating vehicle:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to update vehicle' })
  }
})

router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM vehicles WHERE id = ?', [req.params.id])
    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' })
    }
    res.json({ success: true, message: 'Vehicle deleted successfully' })
  } catch (error) {
    console.error('Error deleting vehicle:', error)
    res.status(500).json({ success: false, message: 'Failed to delete vehicle' })
  }
})

router.patch('/:id/status', async (req, res) => {
  try {
    const nextStatus = parseStatus(req.body.status)
    const [result] = await pool.query('UPDATE vehicles SET status = ? WHERE id = ?', [nextStatus, req.params.id])

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Vehicle not found' })
    }

    const [rows] = await pool.query('SELECT * FROM vehicles WHERE id = ?', [req.params.id])
    res.json({ success: true, data: rows[0] })
  } catch (error) {
    console.error('Error updating vehicle status:', error)
    res.status(500).json({ success: false, message: 'Failed to update vehicle status' })
  }
})

module.exports = router
