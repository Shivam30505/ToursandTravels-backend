const express = require('express');

const router = express.Router();
const pool = require('../config/db');
const { saveDataUrlFile } = require('../utils/fileStorage');


const IMAGE_MIME_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

async function getTourColumnMap() {
  const [rows] = await pool.query('SHOW COLUMNS FROM tours');
  return new Set(rows.map((row) => row.Field));
}

function buildTourSelectColumns(columnMap) {
  return [
    'id',
    'name',
    'destination',
    'description',
    'price',
    'duration',
    'image_url',
    columnMap.has('available_capacity') ? 'available_capacity' : '20 AS available_capacity',
    columnMap.has('from_date') ? 'from_date' : 'NULL AS from_date',
    columnMap.has('to_date') ? 'to_date' : 'NULL AS to_date',
    'highlights',
    'itinerary',
    'created_at',
  ].join(', ');
}

async function saveTourImage(image) {
  return saveDataUrlFile(image, {
    allowedMimeTypes: IMAGE_MIME_TYPES,
    requiredMessage: 'Tour image is required',
    invalidTypeMessage: 'Only JPG, PNG, WEBP, and GIF images are supported',
  });
}

// ── GET /api/tours — Get all tours (list view) ─────────────
router.get('/', async (req, res) => {
  try {
    const tourColumns = await getTourColumnMap();
    const [rows] = await pool.query(
      `SELECT ${buildTourSelectColumns(tourColumns)}
       FROM tours
       ORDER BY id ASC`
    );
    res.json({ success: true, data: rows });
  } catch (error) {
    console.error('Error fetching tours:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch tours' });
  }
});

// ── POST /api/tours — Create a new tour ─────────────────────
router.post('/', async (req, res) => {
  try {
    const {
      name,
      destination,
      description,
      price,
      duration,
      available_capacity,
      from_date,
      to_date,
      highlights,
      itinerary,
      image,
    } = req.body;

    if (!name || !destination || !description || !price || available_capacity === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Name, destination, description, price, and available capacity are required',
      });
    }

    const parsedHighlights = Array.isArray(highlights) ? highlights.filter(Boolean) : [];
    const parsedItinerary = Array.isArray(itinerary) ? itinerary.filter((item) => item?.title && item?.desc) : [];

    if (parsedHighlights.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one highlight is required',
      });
    }
    if (parsedItinerary.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one itinerary day is required',
      });
    }

    const imageUrl = await saveTourImage(image);

    const [result] = await pool.query(
      `INSERT INTO tours (name, destination, description, price, duration, image_url, available_capacity, from_date, to_date, highlights, itinerary)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        name.trim(),
        destination.trim(),
        description.trim(),
        Number(price),
        (duration || '').trim(),
        imageUrl,
        Number(available_capacity),
        from_date || null,
        to_date || null,
        JSON.stringify(parsedHighlights),
        JSON.stringify(parsedItinerary),
      ]
    );

    const [rows] = await pool.query('SELECT * FROM tours WHERE id = ?', [result.insertId]);

    res.status(201).json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error creating tour:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to create tour',
    });
  }
});

// ── PUT /api/tours/:id — Update an existing tour ────────────
router.put('/:id', async (req, res) => {
  try {
    const {
      name,
      destination,
      description,
      price,
      duration,
      available_capacity,
      from_date,
      to_date,
      highlights,
      itinerary,
      image,
    } = req.body;

    const [existingRows] = await pool.query('SELECT * FROM tours WHERE id = ?', [req.params.id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: 'Tour not found' });
    }

    if (!name || !destination || !description || !price || available_capacity === undefined) {
      return res.status(400).json({
        success: false,
        message: 'Name, destination, description, price, and available capacity are required',
      });
    }

    const parsedHighlights = Array.isArray(highlights) ? highlights.filter(Boolean) : [];
    const parsedItinerary = Array.isArray(itinerary) ? itinerary.filter((item) => item?.title && item?.desc) : [];

    if (parsedHighlights.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one highlight is required' });
    }
    if (parsedItinerary.length === 0) {
      return res.status(400).json({ success: false, message: 'At least one itinerary day is required' });
    }

    const imageUrl = image?.dataUrl
      ? await saveTourImage(image)
      : existingRows[0].image_url;

    await pool.query(
      `UPDATE tours
       SET name = ?, destination = ?, description = ?, price = ?, duration = ?, image_url = ?, available_capacity = ?, from_date = ?, to_date = ?, highlights = ?, itinerary = ?
       WHERE id = ?`,
      [
        name.trim(),
        destination.trim(),
        description.trim(),
        Number(price),
        (duration || '').trim(),
        imageUrl,
        Number(available_capacity),
        from_date || null,
        to_date || null,
        JSON.stringify(parsedHighlights),
        JSON.stringify(parsedItinerary),
        req.params.id,
      ]
    );

    const [rows] = await pool.query('SELECT * FROM tours WHERE id = ?', [req.params.id]);
    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error updating tour:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to update tour',
    });
  }
});

// ── DELETE /api/tours/:id — Delete a tour ───────────────────
router.delete('/:id', async (req, res) => {
  try {
    const [result] = await pool.query('DELETE FROM tours WHERE id = ?', [req.params.id]);

    if (result.affectedRows === 0) {
      return res.status(404).json({ success: false, message: 'Tour not found' });
    }

    res.json({ success: true, message: 'Tour deleted successfully' });
  } catch (error) {
    console.error('Error deleting tour:', error);
    res.status(500).json({ success: false, message: 'Failed to delete tour' });
  }
});

// ── GET /api/tours/:id — Get single tour with full details ──
router.get('/:id', async (req, res) => {
  try {
    const tourColumns = await getTourColumnMap();
    const [rows] = await pool.query(
      `SELECT ${buildTourSelectColumns(tourColumns)} FROM tours WHERE id = ?`,
      [req.params.id]
    );

    if (rows.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: 'Tour not found' });
    }

    res.json({ success: true, data: rows[0] });
  } catch (error) {
    console.error('Error fetching tour:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch tour' });
  }
});

module.exports = router;
