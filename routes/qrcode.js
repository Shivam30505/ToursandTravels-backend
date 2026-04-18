const express = require('express');
const QRCode = require('qrcode');

const router = express.Router();

// ── GET /api/qrcode?amount=<amount> — Generate dynamic UPI QR code ──
router.get('/', async (req, res) => {
  try {
    const { amount } = req.query;

    if (!amount || isNaN(amount) || Number(amount) <= 0) {
      return res.status(400).json({
        success: false,
        message: 'A valid positive amount is required',
      });
    }

    const upiId = process.env.UPI_ID;
    const payeeName = process.env.UPI_PAYEE_NAME || 'TourVista';

    if (!upiId) {
      return res.status(500).json({
        success: false,
        message: 'UPI payment is not configured. Please contact the admin.',
      });
    }

    // Build UPI deep-link URI
    // NOTE: Do NOT use encodeURIComponent on pa= value — UPI apps expect
    // the raw VPA (e.g. user@bank) with @ unencoded.
    const formattedAmount = parseFloat(Number(amount).toFixed(2));
    const safeName = payeeName.replace(/\s+/g, '+');
    const upiUri = `upi://pay?pa=${upiId}&pn=${safeName}&am=${formattedAmount}&cu=INR`;

    // Generate QR code as a data URL (base64 PNG)
    const qrDataUrl = await QRCode.toDataURL(upiUri, {
      width: 400,
      margin: 2,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });

    res.json({
      success: true,
      qrDataUrl,
      upiUri,
      amount: Number(amount).toFixed(2),
      payeeName,
    });
  } catch (error) {
    console.error('Error generating QR code:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to generate payment QR code',
    });
  }
});

module.exports = router;
