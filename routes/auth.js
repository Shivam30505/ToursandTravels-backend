const express = require('express');
const crypto = require('crypto');

const router = express.Router();
const pool = require('../config/db');

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 6;
}

// ── POST /api/auth/signup — Register a user ─────────────────
router.post('/signup', async (req, res) => {
  try {
    const { full_name, email, phone, password, confirm_password } = req.body;

    if (!full_name || !email || !phone || !password || !confirm_password) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, phone number, password, and confirm password are required',
      });
    }

    if (!isValidPassword(password)) {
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

    const [existingUsers] = await pool.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existingUsers.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists',
      });
    }

    const [result] = await pool.query(
      'INSERT INTO users (full_name, email, phone, password_hash) VALUES (?, ?, ?, ?)',
      [full_name.trim(), normalizedEmail, phone.trim(), hashPassword(password)]
    );

    res.status(201).json({
      success: true,
      message: 'Account created successfully',
      data: {
        id: result.insertId,
        full_name: full_name.trim(),
        email: normalizedEmail,
        role: 'user',
      },
    });
  } catch (error) {
    console.error('Error signing up:', error);
    res.status(500).json({ success: false, message: 'Failed to create account' });
  }
});

// ── POST /api/auth/login — Login user or admin ─────────────
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
    const enteredPassword = String(password).trim();

    if (normalizedEmail === adminEmail && enteredPassword === adminPassword) {
      return res.json({
        success: true,
        message: 'Admin login successful',
        data: {
          email: adminEmail,
          full_name: 'Admin',
          role: 'admin',
        },
      });
    }

    // ── Check users table ──
    const [users] = await pool.query(
      'SELECT id, full_name, email, password_hash FROM users WHERE email = ?',
      [normalizedEmail]
    );

    if (users.length > 0 && users[0].password_hash === hashPassword(enteredPassword)) {
      const user = users[0];
      return res.json({
        success: true,
        message: 'Login successful',
        data: {
          id: user.id,
          full_name: user.full_name,
          email: user.email,
          role: 'user',
        },
      });
    }

    // ── Check drivers table (self-registered drivers with password) ──
    const [drivers] = await pool.query(
      'SELECT id, name, email, password_hash, approval_status FROM drivers WHERE email = ? AND password_hash IS NOT NULL',
      [normalizedEmail]
    );

    if (drivers.length > 0 && drivers[0].password_hash === hashPassword(enteredPassword)) {
      const driver = drivers[0];
      return res.json({
        success: true,
        message: 'Driver login successful',
        data: {
          id: driver.id,
          full_name: driver.name,
          email: driver.email,
          role: 'driver',
          approval_status: driver.approval_status,
        },
      });
    }

    return res.status(401).json({
      success: false,
      message: 'Invalid email or password',
    });
  } catch (error) {
    console.error('Error logging in:', error);
    res.status(500).json({ success: false, message: 'Failed to login' });
  }
});

module.exports = router;
