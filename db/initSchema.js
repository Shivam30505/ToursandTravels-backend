const pool = require('../config/db');

async function ensureColumn(tableName, columnName, definition) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [columnName]);

  if (rows.length === 0) {
    await pool.query(`ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${definition}`);
  }
}

async function initializeSchema() {
  try {
    // ── Create all tables in dependency order ──────────────────

    // 1. Tours (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS tours (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        destination VARCHAR(255) NOT NULL,
        description TEXT NOT NULL,
        price DECIMAL(10, 2) NOT NULL,
        duration VARCHAR(100) NOT NULL,
        image_url VARCHAR(500) DEFAULT NULL,
        payment_qr_url VARCHAR(500) DEFAULT NULL,
        available_capacity INT NOT NULL DEFAULT 20,
        from_date DATE DEFAULT NULL,
        to_date DATE DEFAULT NULL,
        highlights JSON DEFAULT NULL,
        itinerary JSON DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 2. Users (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL UNIQUE,
        phone VARCHAR(50) NOT NULL,
        password_hash VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 3. Contacts (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS contacts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 4. Inquiries (depends on tours)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS inquiries (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tour_id INT NOT NULL,
        name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(50) NOT NULL,
        message TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
      )
    `);

    // 5. Bookings (depends on tours)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS bookings (
        id INT AUTO_INCREMENT PRIMARY KEY,
        tour_id INT NOT NULL,
        full_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(50) NOT NULL,
        from_date DATE NOT NULL,
        to_date DATE NOT NULL,
        number_of_persons INT NOT NULL,
        travelers JSON NOT NULL,
        identity_proofs JSON NOT NULL,
        payment_screenshot_url VARCHAR(500) NOT NULL,
        status ENUM('Pending', 'Confirmed', 'Rejected') NOT NULL DEFAULT 'Pending',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
      )
    `);

    // 6. Drivers (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS drivers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        phone VARCHAR(50) NOT NULL,
        age INT NOT NULL,
        email VARCHAR(255) NOT NULL,
        address TEXT NOT NULL,
        years_of_experience INT NOT NULL,
        profile_photo_url VARCHAR(500) NOT NULL,
        license_number VARCHAR(100) NOT NULL,
        license_expiry_date DATE NOT NULL,
        license_document_url VARCHAR(500) NOT NULL,
        password_hash VARCHAR(255) DEFAULT NULL,
        approval_status ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Approved',
        status ENUM('Available', 'On Trip') NOT NULL DEFAULT 'Available',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 7. Vehicles (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS vehicles (
        id INT AUTO_INCREMENT PRIMARY KEY,
        vehicle_name VARCHAR(255) NOT NULL,
        vehicle_number VARCHAR(100) NOT NULL UNIQUE,
        seating_capacity INT NOT NULL,
        vehicle_type ENUM('Car', 'SUV', 'Tempo Traveller', 'Bus') NOT NULL,
        fuel_type ENUM('Petrol', 'Diesel', 'CNG', 'Electric') NOT NULL,
        image_url VARCHAR(500) NOT NULL,
        status ENUM('Available', 'On Trip') NOT NULL DEFAULT 'Available',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 8. Confirmed Trips (depends on bookings, tours, drivers, vehicles)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS confirmed_trips (
        id INT AUTO_INCREMENT PRIMARY KEY,
        booking_id INT NOT NULL UNIQUE,
        tour_id INT NOT NULL,
        customer_name VARCHAR(255) NOT NULL,
        customer_phone VARCHAR(50) NOT NULL,
        customer_email VARCHAR(255) NOT NULL,
        driver_id INT DEFAULT NULL,
        vehicle_id INT DEFAULT NULL,
        trip_status ENUM('Pending Assignment', 'Assigned', 'Completed') NOT NULL DEFAULT 'Pending Assignment',
        assigned_at TIMESTAMP NULL DEFAULT NULL,
        completed_at TIMESTAMP NULL DEFAULT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (booking_id) REFERENCES bookings(id) ON DELETE CASCADE,
        FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE,
        FOREIGN KEY (driver_id) REFERENCES drivers(id) ON DELETE SET NULL,
        FOREIGN KEY (vehicle_id) REFERENCES vehicles(id) ON DELETE SET NULL
      )
    `);

    // 9. Notifications (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        type ENUM('booking', 'enquiry', 'driver_request') NOT NULL,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        target_url VARCHAR(500) NOT NULL,
        entity_id INT NOT NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    // 10. User Notifications (no dependencies)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_notifications (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_email VARCHAR(255) NOT NULL,
        type ENUM('booking_confirmed', 'booking_rejected', 'trip_assigned') NOT NULL,
        title VARCHAR(255) NOT NULL,
        message TEXT NOT NULL,
        details JSON DEFAULT NULL,
        is_read TINYINT(1) NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_user_email (user_email)
      )
    `);

    // ── Migrate existing tables — add columns if missing ──────
    await ensureColumn('tours', 'payment_qr_url', 'VARCHAR(500) DEFAULT NULL');
    await ensureColumn('tours', 'available_capacity', 'INT NOT NULL DEFAULT 20');
    await ensureColumn('tours', 'from_date', 'DATE DEFAULT NULL');
    await ensureColumn('tours', 'to_date', 'DATE DEFAULT NULL');

    await ensureColumn('drivers', 'password_hash', 'VARCHAR(255) DEFAULT NULL');
    await ensureColumn('drivers', 'approval_status', "ENUM('Pending', 'Approved', 'Rejected') NOT NULL DEFAULT 'Approved'");

    // Migrate existing notifications table — add driver_request to ENUM
    try {
      await pool.query(`ALTER TABLE notifications MODIFY COLUMN type ENUM('booking', 'enquiry', 'driver_request') NOT NULL`);
    } catch (_) { /* column already up to date */ }

    console.log('✅ Database schema verified');
  } catch (error) {
    console.error('❌ Failed to initialize schema:', error.message);
  }
}

module.exports = {
  initializeSchema,
};
