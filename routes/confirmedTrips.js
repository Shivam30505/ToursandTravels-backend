const express = require('express')
const fs = require('fs/promises')
const path = require('path')
const tls = require('tls')

const router = express.Router()
const pool = require('../config/db')

async function syncConfirmedTripsFromBookings() {
  await pool.query(
    `INSERT INTO confirmed_trips (
       booking_id,
       tour_id,
       customer_name,
       customer_phone,
       customer_email
     )
     SELECT
       b.id,
       b.tour_id,
       b.full_name,
       b.phone,
       b.email
     FROM bookings b
     LEFT JOIN confirmed_trips ct ON ct.booking_id = b.id
     WHERE b.status = 'Confirmed' AND ct.booking_id IS NULL`
  )
}

async function fetchConfirmedTrips(whereClause = '', params = []) {
  const [rows] = await pool.query(
    `SELECT
       ct.id,
       ct.booking_id,
       ct.tour_id,
       t.name AS tour_name,
       b.email AS booking_email,
       COALESCE(ct.customer_name, b.full_name) AS customer_name,
       COALESCE(ct.customer_phone, b.phone) AS customer_phone,
       COALESCE(ct.customer_email, b.email) AS customer_email,
       ct.driver_id,
       d.name AS driver_name,
       d.phone AS driver_phone,
       d.email AS driver_email,
       ct.vehicle_id,
       v.vehicle_name,
       v.vehicle_number,
       v.vehicle_type,
       v.fuel_type,
       v.image_url AS vehicle_image_url,
       ct.trip_status,
       ct.assigned_at,
       ct.completed_at,
       ct.created_at
     FROM confirmed_trips ct
     JOIN bookings b ON b.id = ct.booking_id
     JOIN tours t ON t.id = ct.tour_id
     LEFT JOIN drivers d ON d.id = ct.driver_id
     LEFT JOIN vehicles v ON v.id = ct.vehicle_id
     ${whereClause}
     ORDER BY FIELD(ct.trip_status, 'Pending Assignment', 'Assigned', 'Completed'), ct.created_at DESC`,
    params
  )

  return rows
}

async function getTripById(id) {
  const [rows] = await pool.query(
    `SELECT
       ct.id,
       ct.booking_id,
       ct.tour_id,
       t.name AS tour_name,
       b.email AS booking_email,
       COALESCE(ct.customer_name, b.full_name) AS customer_name,
       COALESCE(ct.customer_phone, b.phone) AS customer_phone,
       COALESCE(ct.customer_email, b.email) AS customer_email,
       ct.driver_id,
       d.name AS driver_name,
       d.phone AS driver_phone,
       d.email AS driver_email,
       ct.vehicle_id,
       v.vehicle_name,
       v.vehicle_number,
       v.vehicle_type,
       v.fuel_type,
       v.image_url AS vehicle_image_url,
       ct.trip_status,
       ct.assigned_at,
       ct.completed_at,
       ct.created_at
     FROM confirmed_trips ct
     JOIN bookings b ON b.id = ct.booking_id
     JOIN tours t ON t.id = ct.tour_id
     LEFT JOIN drivers d ON d.id = ct.driver_id
     LEFT JOIN vehicles v ON v.id = ct.vehicle_id
     WHERE ct.id = ?`,
    [id]
  )

  return rows[0] || null
}

function bufferToBase64Lines(buffer) {
  return buffer.toString('base64').match(/.{1,76}/g)?.join('\r\n') || ''
}

function getMimeTypeFromFileName(fileName = '') {
  const extension = path.extname(fileName).toLowerCase()
  if (extension === '.jpg' || extension === '.jpeg') return 'image/jpeg'
  if (extension === '.png') return 'image/png'
  if (extension === '.webp') return 'image/webp'
  if (extension === '.gif') return 'image/gif'
  return 'application/octet-stream'
}

function resolveStoredImagePath(imageUrl) {
  if (!imageUrl || !imageUrl.startsWith('/images/')) return null
  return path.join(__dirname, '..', 'images', imageUrl.replace(/^\/images\//, ''))
}

function createSmtpSession() {
  const socket = tls.connect(465, 'smtp.gmail.com', {
    servername: 'smtp.gmail.com',
  })

  let buffer = ''
  const pending = []
  let currentLines = []
  let bufferedResponse = null

  const waitForResponse = () => new Promise((resolve, reject) => {
    if (bufferedResponse) {
      const response = bufferedResponse
      bufferedResponse = null
      resolve(response)
      return
    }
    pending.push({ resolve, reject })
  })

  const parseBuffer = () => {
    let newlineIndex = buffer.indexOf('\n')
    while (newlineIndex >= 0) {
      const rawLine = buffer.slice(0, newlineIndex + 1)
      buffer = buffer.slice(newlineIndex + 1)
      const line = rawLine.replace(/\r?\n$/, '')
      if (line) {
        currentLines.push(line)
        const match = line.match(/^(\d{3})([ -])/)
        if (match && match[2] === ' ') {
          const response = currentLines.join('\n')
          currentLines = []
          const next = pending.shift()
          if (next) next.resolve(response)
          else bufferedResponse = response
        }
      }
      newlineIndex = buffer.indexOf('\n')
    }
  }

  socket.on('data', (chunk) => {
    buffer += chunk.toString('utf8')
    parseBuffer()
  })

  socket.on('error', (error) => {
    const next = pending.shift()
    if (next) next.reject(error)
  })

  socket.on('close', () => {
    while (pending.length > 0) {
      const next = pending.shift()
      if (next) next.reject(new Error('SMTP connection closed'))
    }
  })

  const sendCommand = async (command) => {
    socket.write(`${command}\r\n`)
    return waitForResponse()
  }

  return {
    socket,
    waitForResponse,
    sendCommand,
  }
}

async function sendTripEmail({ to, subject, html, plainText, vehicleImageUrl }) {
  const smtpUser = process.env.SMTP_USER
  const smtpPassword = (process.env.SMTP_APP_PASSWORD || '').replace(/\s+/g, '')

  if (!smtpUser || !smtpPassword) {
    throw new Error('SMTP credentials are not configured')
  }

  const { socket, waitForResponse, sendCommand } = createSmtpSession()

  await waitForResponse()
  await sendCommand(`EHLO ${process.env.SMTP_HELO_DOMAIN || 'tourvista.local'}`)
  await sendCommand('AUTH LOGIN')
  await sendCommand(Buffer.from(smtpUser).toString('base64'))
  await sendCommand(Buffer.from(smtpPassword).toString('base64'))
  await sendCommand(`MAIL FROM:<${smtpUser}>`)
  await sendCommand(`RCPT TO:<${to}>`)
  await sendCommand('DATA')

  const boundaryMixed = `mixed-${Date.now()}`
  const boundaryAlt = `alt-${Date.now()}`

  let message = [
    `From: "TourVista" <${smtpUser}>`,
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundaryMixed}"`,
    '',
    `--${boundaryMixed}`,
    `Content-Type: multipart/alternative; boundary="${boundaryAlt}"`,
    '',
    `--${boundaryAlt}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    plainText,
    '',
    `--${boundaryAlt}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    html,
    '',
    `--${boundaryAlt}--`,
  ].join('\r\n')

  if (vehicleImageUrl) {
    const imagePath = resolveStoredImagePath(vehicleImageUrl)
    if (imagePath) {
      const imageBuffer = await fs.readFile(imagePath)
      const fileName = path.basename(imagePath)
      const mimeType = getMimeTypeFromFileName(fileName)
      message += [
        '',
        `--${boundaryMixed}`,
        `Content-Type: ${mimeType}; name="${fileName}"`,
        'Content-Transfer-Encoding: base64',
        `Content-Disposition: inline; filename="${fileName}"`,
        'Content-ID: <vehicle-photo>',
        '',
        bufferToBase64Lines(imageBuffer),
        '',
      ].join('\r\n')
    }
  }

  message += `\r\n--${boundaryMixed}--\r\n`
  socket.write(`${message}\r\n.\r\n`)
  await waitForResponse()
  await sendCommand('QUIT')
  socket.end()
}

function buildTripEmailTemplate(trip) {
  const vehicleImageMarkup = trip.vehicle_image_url
    ? `<img src="cid:vehicle-photo" alt="Vehicle photo" style="width:100%;max-width:320px;border-radius:20px;object-fit:cover;border:1px solid #e2e8f0;" />`
    : ''

  return {
    subject: `Your TourVista trip details for ${trip.tour_name}`,
    plainText: `Hello ${trip.customer_name}, your trip has been assigned. Driver: ${trip.driver_name} (${trip.driver_phone}, ${trip.driver_email}). Vehicle: ${trip.vehicle_name} (${trip.vehicle_number}).`,
    html: `
      <div style="margin:0;padding:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;">
        <div style="max-width:720px;margin:0 auto;padding:24px;">
          <div style="background:linear-gradient(135deg,#0f172a,#0f6fff);border-radius:28px;padding:28px;color:#fff;">
            <div style="font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:rgba(255,255,255,.75);font-weight:700;">TourVista</div>
            <h1 style="margin:12px 0 0;font-size:28px;line-height:1.2;font-weight:900;">Your trip has been assigned</h1>
            <p style="margin:12px 0 0;color:rgba(255,255,255,.8);font-size:15px;line-height:1.7;">Hello ${trip.customer_name}, here are your assigned driver and vehicle details for ${trip.tour_name}.</p>
          </div>

          <div style="margin-top:20px;background:#fff;border:1px solid #e2e8f0;border-radius:24px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,.06);">
            <div style="display:grid;gap:16px;">
              <div style="padding:18px;border-radius:20px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:12px;font-weight:700;letter-spacing:.16em;color:#0f6fff;text-transform:uppercase;">Driver Details</div>
                <div style="margin-top:10px;font-size:15px;color:#0f172a;line-height:1.7;">
                  <div><strong>Name:</strong> ${trip.driver_name || 'Not assigned'}</div>
                  <div><strong>Phone Number:</strong> ${trip.driver_phone || '-'}</div>
                  <div><strong>Email ID:</strong> ${trip.driver_email || '-'}</div>
                </div>
              </div>

              <div style="padding:18px;border-radius:20px;background:#f8fafc;border:1px solid #e2e8f0;">
                <div style="font-size:12px;font-weight:700;letter-spacing:.16em;color:#0f6fff;text-transform:uppercase;">Vehicle Details</div>
                <div style="display:grid;grid-template-columns:1fr;gap:14px;margin-top:10px;">
                  <div style="font-size:15px;color:#0f172a;line-height:1.7;">
                    <div><strong>Name:</strong> ${trip.vehicle_name || 'Not assigned'}</div>
                    <div><strong>Number:</strong> ${trip.vehicle_number || '-'}</div>
                    <div><strong>Fuel Type:</strong> ${trip.fuel_type || '-'}</div>
                    <div><strong>Vehicle Type:</strong> ${trip.vehicle_type || '-'}</div>
                  </div>
                  <div>${vehicleImageMarkup}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `,
  }
}

router.get('/', async (req, res) => {
  try {
    await syncConfirmedTripsFromBookings()

    const requestedStatus = req.query.status
    const filters = []
    const params = []

    if (requestedStatus && requestedStatus !== 'All') {
      filters.push('ct.trip_status = ?')
      params.push(requestedStatus)
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : ''
    const rows = await fetchConfirmedTrips(whereClause, params)
    res.json({ success: true, data: rows })
  } catch (error) {
    console.error('Error fetching confirmed trips:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch confirmed trips' })
  }
})

router.post('/:id/send-mail', async (req, res) => {
  try {
    const trip = await getTripById(req.params.id)

    if (!trip) {
      return res.status(404).json({ success: false, message: 'Confirmed trip not found' })
    }

    if (!trip.customer_email) {
      return res.status(400).json({ success: false, message: 'Customer email is missing' })
    }

    if (!trip.driver_id || !trip.vehicle_id) {
      return res.status(400).json({ success: false, message: 'Assign a driver and vehicle before sending email' })
    }

    const { subject, html, plainText } = buildTripEmailTemplate(trip)

    await sendTripEmail({
      to: trip.customer_email,
      subject,
      html,
      plainText,
      vehicleImageUrl: trip.vehicle_image_url,
    })

    res.json({ success: true, message: 'Email sent successfully' })
  } catch (error) {
    console.error('Error sending trip email:', error)
    res.status(500).json({
      success: false,
      message: error.message || 'Failed to send email',
    })
  }
})

router.post('/:id/assign', async (req, res) => {
  const connection = await pool.getConnection()

  try {
    const { driver_id, vehicle_id } = req.body

    if (!driver_id || !vehicle_id) {
      return res.status(400).json({ success: false, message: 'Driver and vehicle are required' })
    }

    await connection.beginTransaction()

    const [tripRows] = await connection.query('SELECT * FROM confirmed_trips WHERE id = ?', [req.params.id])
    if (tripRows.length === 0) {
      await connection.rollback()
      return res.status(404).json({ success: false, message: 'Confirmed trip not found' })
    }

    const trip = tripRows[0]
    if (trip.trip_status === 'Completed') {
      await connection.rollback()
      return res.status(400).json({ success: false, message: 'Completed trips cannot be reassigned' })
    }

    const [driverRows] = await connection.query('SELECT id, status FROM drivers WHERE id = ?', [driver_id])
    const [vehicleRows] = await connection.query('SELECT id, status FROM vehicles WHERE id = ?', [vehicle_id])

    if (driverRows.length === 0) {
      await connection.rollback()
      return res.status(404).json({ success: false, message: 'Driver not found' })
    }

    if (vehicleRows.length === 0) {
      await connection.rollback()
      return res.status(404).json({ success: false, message: 'Vehicle not found' })
    }

    if (trip.driver_id && Number(trip.driver_id) !== Number(driver_id)) {
      await connection.query('UPDATE drivers SET status = ? WHERE id = ?', ['Available', trip.driver_id])
    }

    if (trip.vehicle_id && Number(trip.vehicle_id) !== Number(vehicle_id)) {
      await connection.query('UPDATE vehicles SET status = ? WHERE id = ?', ['Available', trip.vehicle_id])
    }

    const driverIsAvailable = driverRows[0].status === 'Available' || Number(trip.driver_id) === Number(driver_id)
    const vehicleIsAvailable = vehicleRows[0].status === 'Available' || Number(trip.vehicle_id) === Number(vehicle_id)

    if (!driverIsAvailable) {
      await connection.rollback()
      return res.status(400).json({ success: false, message: 'Selected driver is not available' })
    }

    if (!vehicleIsAvailable) {
      await connection.rollback()
      return res.status(400).json({ success: false, message: 'Selected vehicle is not available' })
    }

    await connection.query(
      `UPDATE confirmed_trips
       SET driver_id = ?, vehicle_id = ?, trip_status = 'Assigned', assigned_at = NOW()
       WHERE id = ?`,
      [driver_id, vehicle_id, req.params.id]
    )

    await connection.query('UPDATE drivers SET status = ? WHERE id = ?', ['On Trip', driver_id])
    await connection.query('UPDATE vehicles SET status = ? WHERE id = ?', ['On Trip', vehicle_id])

    await connection.commit()

    const updated = await getTripById(req.params.id)

    // ── Send user-side trip assignment notification ──
    try {
      await pool.query(
        `INSERT INTO user_notifications (user_email, type, title, message, details)
         VALUES (?, ?, ?, ?, ?)`,
        [
          (updated.customer_email || '').trim().toLowerCase(),
          'trip_assigned',
          `Trip Assigned — ${updated.tour_name}`,
          `Your driver and vehicle for ${updated.tour_name} have been assigned. Check the details below.`,
          JSON.stringify({
            tour_name: updated.tour_name,
            driver_name: updated.driver_name,
            driver_phone: updated.driver_phone,
            driver_email: updated.driver_email,
            vehicle_name: updated.vehicle_name,
            vehicle_number: updated.vehicle_number,
            vehicle_type: updated.vehicle_type,
            fuel_type: updated.fuel_type,
            vehicle_image_url: updated.vehicle_image_url,
          }),
        ]
      )
    } catch (notifError) {
      console.error('Error creating trip assignment notification:', notifError)
    }

    res.json({ success: true, data: updated })
  } catch (error) {
    await connection.rollback()
    console.error('Error assigning confirmed trip:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to assign trip' })
  } finally {
    connection.release()
  }
})

router.patch('/:id/complete', async (req, res) => {
  const connection = await pool.getConnection()

  try {
    await connection.beginTransaction()

    const [tripRows] = await connection.query('SELECT * FROM confirmed_trips WHERE id = ?', [req.params.id])
    if (tripRows.length === 0) {
      await connection.rollback()
      return res.status(404).json({ success: false, message: 'Confirmed trip not found' })
    }

    const trip = tripRows[0]
    if (trip.trip_status === 'Completed') {
      await connection.rollback()
      const updated = await getTripById(req.params.id)
      return res.json({ success: true, data: updated })
    }

    if (trip.driver_id) {
      await connection.query('UPDATE drivers SET status = ? WHERE id = ?', ['Available', trip.driver_id])
    }

    if (trip.vehicle_id) {
      await connection.query('UPDATE vehicles SET status = ? WHERE id = ?', ['Available', trip.vehicle_id])
    }

    await connection.query(
      `UPDATE confirmed_trips
       SET trip_status = 'Completed', completed_at = NOW()
       WHERE id = ?`,
      [req.params.id]
    )

    await connection.commit()

    const updated = await getTripById(req.params.id)
    res.json({ success: true, data: updated })
  } catch (error) {
    await connection.rollback()
    console.error('Error completing confirmed trip:', error)
    res.status(500).json({ success: false, message: error.message || 'Failed to complete trip' })
  } finally {
    connection.release()
  }
})

module.exports = router
