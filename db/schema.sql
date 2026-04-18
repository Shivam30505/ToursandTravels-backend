-- ============================================================
-- Tours & Travel Database Schema
-- ============================================================

CREATE DATABASE IF NOT EXISTS tours_travel_db;
USE tours_travel_db;

-- ── Tours Table ─────────────────────────────────────────────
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
);

-- ── Bookings Table ──────────────────────────────────────────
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
);

-- ── Legacy Inquiries Table ──────────────────────────────────
CREATE TABLE IF NOT EXISTS inquiries (
  id INT AUTO_INCREMENT PRIMARY KEY,
  tour_id INT NOT NULL,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50) NOT NULL,
  message TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tour_id) REFERENCES tours(id) ON DELETE CASCADE
);

-- ── Contacts Table ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS contacts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Drivers Table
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
);

-- Vehicles Table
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
);

-- Confirmed Trips Table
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
);

-- Notifications Table
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('booking', 'enquiry', 'driver_request') NOT NULL,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  target_url VARCHAR(500) NOT NULL,
  entity_id INT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================
-- Seed Data — 6 Sample Tours
-- ============================================================

INSERT INTO tours (name, destination, description, price, duration, image_url, payment_qr_url, available_capacity, highlights, itinerary) VALUES
(
  'Bali Paradise Escape',
  'Bali, Indonesia',
  'Experience the magic of Bali with our all-inclusive paradise escape. From the stunning rice terraces of Tegallalang to the sacred temples of Uluwatu, this tour covers the best of Bali. Enjoy luxurious beachfront accommodations, traditional Balinese spa treatments, and authentic local cuisine. Whether you are seeking adventure or relaxation, this package has something for everyone.',
  89999.00,
  '7 Days / 6 Nights',
  'https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Tegallalang Rice Terraces", "Uluwatu Temple Sunset", "Traditional Balinese Spa", "Snorkeling at Nusa Penida", "Ubud Monkey Forest", "Kuta Beach Surfing"]',
  '[{"day": "Day 1", "title": "Arrival & Welcome", "desc": "Airport pickup, hotel check-in, welcome dinner with traditional Balinese dance performance."}, {"day": "Day 2", "title": "Ubud Exploration", "desc": "Visit Tegallalang Rice Terraces, Ubud Monkey Forest, and local art galleries."}, {"day": "Day 3", "title": "Temple Tour", "desc": "Explore Tirta Empul, Gunung Kawi, and enjoy a sunset at Tanah Lot."}, {"day": "Day 4", "title": "Beach & Water Sports", "desc": "Snorkeling at Nusa Penida, banana boat, and parasailing activities."}, {"day": "Day 5", "title": "Spa & Relaxation", "desc": "Full-day spa treatment, yoga session, and beachside meditation."}, {"day": "Day 6", "title": "Adventure Day", "desc": "Mount Batur sunrise trek, white water rafting, and coffee plantation visit."}, {"day": "Day 7", "title": "Departure", "desc": "Leisure morning, souvenir shopping, and airport transfer."}]'
),
(
  'Swiss Alps Adventure',
  'Switzerland',
  'Discover the breathtaking beauty of the Swiss Alps on this unforgettable adventure tour. Traverse through picturesque villages, ride the famous Glacier Express, and stand atop Europe highest peaks. This tour combines thrilling outdoor activities with the comfort of Swiss hospitality, offering scenic train rides, mountain hikes, and cheese and chocolate tastings.',
  149999.00,
  '10 Days / 9 Nights',
  'https://images.unsplash.com/photo-1531366936337-7c912a4589a7?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Glacier Express Train Ride", "Jungfraujoch — Top of Europe", "Lake Geneva Cruise", "Swiss Chocolate Factory Tour", "Zermatt & Matterhorn Views", "Paragliding in Interlaken"]',
  '[{"day": "Day 1", "title": "Arrive in Zurich", "desc": "Airport pickup, city walking tour, check-in at lakeside hotel."}, {"day": "Day 2", "title": "Lucerne & Mt. Pilatus", "desc": "Visit Chapel Bridge, take a cable car to Mt. Pilatus summit."}, {"day": "Day 3", "title": "Interlaken Adventures", "desc": "Paragliding, lake cruise, and explore the charming town center."}, {"day": "Day 4", "title": "Jungfraujoch", "desc": "Train trip to the Top of Europe observation deck at 3,454m."}, {"day": "Day 5", "title": "Bern & Gruyères", "desc": "Explore the Swiss capital, visit Gruyères cheese factory."}, {"day": "Day 6-7", "title": "Glacier Express", "desc": "Two-day scenic train journey from St. Moritz to Zermatt."}, {"day": "Day 8", "title": "Zermatt & Matterhorn", "desc": "Gornergrat viewpoint, hiking trails, and village exploration."}, {"day": "Day 9", "title": "Geneva", "desc": "Jet d Eau fountain, UN headquarters tour, lakeside dining."}, {"day": "Day 10", "title": "Departure", "desc": "Swiss chocolate shopping, airport transfer from Geneva."}]'
),
(
  'Golden Triangle India',
  'Delhi - Agra - Jaipur, India',
  'Journey through India iconic Golden Triangle connecting Delhi, Agra, and Jaipur. Witness the timeless beauty of the Taj Mahal at sunrise, explore the magnificent forts and palaces of Rajasthan, and immerse yourself in the vibrant culture of Old Delhi. This tour offers a perfect blend of history, architecture, and authentic Indian experiences.',
  45999.00,
  '6 Days / 5 Nights',
  'https://images.unsplash.com/photo-1564507592333-c60657eea523?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Taj Mahal Sunrise Visit", "Amber Fort Elephant Ride", "Old Delhi Street Food Tour", "Hawa Mahal & City Palace", "Qutub Minar Complex", "Traditional Rajasthani Dinner"]',
  '[{"day": "Day 1", "title": "Delhi Arrival", "desc": "Airport pickup, India Gate, Humayun Tomb, welcome dinner."}, {"day": "Day 2", "title": "Old & New Delhi", "desc": "Red Fort, Jama Masjid, Chandni Chowk food walk, Qutub Minar."}, {"day": "Day 3", "title": "Delhi to Agra", "desc": "Drive to Agra, visit Agra Fort, Mehtab Bagh sunset view of Taj."}, {"day": "Day 4", "title": "Taj Mahal & Fatehpur Sikri", "desc": "Sunrise at Taj Mahal, afternoon at Fatehpur Sikri, drive to Jaipur."}, {"day": "Day 5", "title": "Jaipur Exploration", "desc": "Amber Fort, Hawa Mahal, City Palace, Jantar Mantar, evening bazaar."}, {"day": "Day 6", "title": "Departure", "desc": "Morning at leisure, souvenir shopping, airport transfer from Jaipur."}]'
),
(
  'Maldives Luxury Retreat',
  'Maldives',
  'Indulge in the ultimate tropical luxury at a private island resort in the Maldives. Crystal clear turquoise waters, overwater villas, and world-class dining await you. This all-inclusive retreat features private beach dinners, underwater snorkeling safaris, dolphin cruises, and rejuvenating spa treatments surrounded by the beauty of the Indian Ocean.',
  199999.00,
  '5 Days / 4 Nights',
  'https://images.unsplash.com/photo-1514282401047-d79a71a590e8?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Overwater Villa Stay", "Private Beach Dinner", "Snorkeling Safari", "Sunset Dolphin Cruise", "Underwater Restaurant Dining", "Couples Spa Treatment"]',
  '[{"day": "Day 1", "title": "Island Arrival", "desc": "Seaplane transfer to resort, overwater villa check-in, welcome cocktails."}, {"day": "Day 2", "title": "Ocean Adventures", "desc": "Morning snorkeling safari, afternoon kayaking, sunset dolphin cruise."}, {"day": "Day 3", "title": "Relaxation Day", "desc": "Couples spa treatment, private beach picnic, underwater restaurant dinner."}, {"day": "Day 4", "title": "Island Hopping", "desc": "Visit local fishing village, sandbank lunch, night fishing experience."}, {"day": "Day 5", "title": "Departure", "desc": "Sunrise yoga, farewell breakfast, seaplane transfer to airport."}]'
),
(
  'Dubai Extravaganza',
  'Dubai, UAE',
  'Experience the glamour and grandeur of Dubai with this action-packed tour. From the towering Burj Khalifa to the vast Arabian desert, this package covers every facet of this incredible city. Enjoy luxury shopping at Dubai Mall, thrilling desert safaris with dune bashing, and dhow cruise dinners along Dubai Creek. A perfect blend of modern marvels and traditional Arabic culture.',
  74999.00,
  '5 Days / 4 Nights',
  'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Burj Khalifa Observation Deck", "Desert Safari & Dune Bashing", "Dubai Mall & Aquarium", "Dhow Cruise Dinner", "Palm Jumeirah Tour", "Gold Souk Shopping"]',
  '[{"day": "Day 1", "title": "Arrival in Dubai", "desc": "Airport transfer, hotel check-in, evening Dubai Marina walk and dinner."}, {"day": "Day 2", "title": "Modern Dubai", "desc": "Burj Khalifa At the Top, Dubai Mall, Dubai Aquarium, fountain show."}, {"day": "Day 3", "title": "Desert Adventure", "desc": "Morning at leisure, afternoon desert safari with BBQ dinner and belly dance."}, {"day": "Day 4", "title": "Cultural Dubai", "desc": "Old Dubai walking tour, Gold Souk, Spice Souk, dhow cruise dinner."}, {"day": "Day 5", "title": "Departure", "desc": "Palm Jumeirah tour, Atlantis visit, duty-free shopping, airport transfer."}]'
),
(
  'Tokyo & Kyoto Explorer',
  'Japan',
  'Immerse yourself in the fascinating contrast of ancient traditions and futuristic innovation across Japan. From the neon-lit streets of Tokyo to the serene bamboo groves of Kyoto, this cultural journey covers iconic landmarks, hidden gems, and unforgettable culinary experiences. Ride the bullet train, visit ancient shrines, and experience the magic of cherry blossom season.',
  124999.00,
  '8 Days / 7 Nights',
  'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=800&h=600&fit=crop',
  NULL,
  20,
  '["Shibuya Crossing Experience", "Fushimi Inari Shrine", "Bullet Train (Shinkansen)", "Traditional Tea Ceremony", "Arashiyama Bamboo Grove", "Tsukiji Fish Market Tour"]',
  '[{"day": "Day 1", "title": "Tokyo Arrival", "desc": "Airport pickup, Shinjuku hotel check-in, evening Shibuya exploration."}, {"day": "Day 2", "title": "Tokyo Highlights", "desc": "Tsukiji Market, Senso-ji Temple, Akihabara, Tokyo Tower sunset."}, {"day": "Day 3", "title": "Tokyo Culture", "desc": "Meiji Shrine, Harajuku, teamLab digital art museum, Roppongi dinner."}, {"day": "Day 4", "title": "Day Trip — Hakone", "desc": "Mt. Fuji views, Hakone Open-Air Museum, hot spring onsen experience."}, {"day": "Day 5", "title": "Bullet Train to Kyoto", "desc": "Shinkansen ride, Kinkaku-ji Golden Pavilion, Nishiki Market."}, {"day": "Day 6", "title": "Kyoto Temples", "desc": "Fushimi Inari, Arashiyama Bamboo Grove, traditional tea ceremony."}, {"day": "Day 7", "title": "Nara Day Trip", "desc": "Todai-ji Temple, deer park, sake brewery visit, farewell dinner."}, {"day": "Day 8", "title": "Departure", "desc": "Morning at leisure, souvenir shopping, Osaka airport transfer."}]'
);
