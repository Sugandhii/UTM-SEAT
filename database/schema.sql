CREATE DATABASE IF NOT EXISTS utm_seat;

USE utm_seat;

-- TABLE 1: USERS

CREATE TABLE IF NOT EXISTS users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    student_id VARCHAR(30) UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('student', 'admin') DEFAULT 'student',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- TABLE 2: CAFETERIAS

CREATE TABLE IF NOT EXISTS cafeterias (
    cafeteria_id INT AUTO_INCREMENT PRIMARY KEY,
    cafeteria_name VARCHAR(100) NOT NULL,
    description TEXT,
    latitude DECIMAL(10, 7) DEFAULT NULL,
    longitude DECIMAL(10, 7) DEFAULT NULL,
    geofence_radius INT DEFAULT 100,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- TABLE 3: SEATS

CREATE TABLE IF NOT EXISTS seats (
    seat_id INT AUTO_INCREMENT PRIMARY KEY,
    cafeteria_id INT NOT NULL,
    seat_number VARCHAR(20) NOT NULL,
    seat_status ENUM(
        'available',
        'occupied',
        'unavailable'
    ) DEFAULT 'available',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_seat_cafeteria
        FOREIGN KEY (cafeteria_id)
        REFERENCES cafeterias(cafeteria_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    UNIQUE (cafeteria_id, seat_number)
) ENGINE=InnoDB;


-- TABLE 4: BOOKINGS


CREATE TABLE IF NOT EXISTS bookings (
    booking_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    seat_id INT NOT NULL,

    booking_status ENUM(
        'held',
        'confirmed',
        'cancelled',
        'completed',
        'released'
    ) DEFAULT 'held',

    gps_latitude DECIMAL(10, 7) DEFAULT NULL,
    gps_longitude DECIMAL(10, 7) DEFAULT NULL,
    location_verified BOOLEAN DEFAULT FALSE,
    verified_at TIMESTAMP NULL DEFAULT NULL,

    hold_expires_at DATETIME DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_booking_user
        FOREIGN KEY (user_id)
        REFERENCES users(user_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_booking_seat
        FOREIGN KEY (seat_id)
        REFERENCES seats(seat_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    INDEX idx_booking_user (user_id),
    INDEX idx_booking_seat (seat_id),
    INDEX idx_booking_status (booking_status)
) ENGINE=InnoDB;

-- =====================================================
-- SPRINT 2
-- =====================================================

-- TABLE 5: WAITING LIST ENTRIES (PB-09 Digital Waiting List)
-- One row each time a student joins a cafeteria's waiting list.
-- Queue order is first in, first out: lower entry_id = earlier.

CREATE TABLE IF NOT EXISTS waiting_list_entries (
    entry_id INT AUTO_INCREMENT PRIMARY KEY,
    user_id INT NOT NULL,
    cafeteria_id INT NOT NULL,

    entry_status ENUM(
        'waiting',
        'offered',
        'claimed',
        'expired',
        'cancelled'
    ) NOT NULL DEFAULT 'waiting',

    offered_seat_id INT DEFAULT NULL,
    offer_expires_at DATETIME DEFAULT NULL,
    booking_id INT DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_waitlist_user
        FOREIGN KEY (user_id)
        REFERENCES users(user_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_waitlist_cafeteria
        FOREIGN KEY (cafeteria_id)
        REFERENCES cafeterias(cafeteria_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_waitlist_seat
        FOREIGN KEY (offered_seat_id)
        REFERENCES seats(seat_id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    CONSTRAINT fk_waitlist_booking
        FOREIGN KEY (booking_id)
        REFERENCES bookings(booking_id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    INDEX idx_waitlist_queue (cafeteria_id, entry_status, entry_id),
    INDEX idx_waitlist_user (user_id, entry_status)
) ENGINE=InnoDB;

-- TABLE 6: CAFETERIA DINING SETTINGS (FR-15, used by PB-07)
-- Dining time limit and reminder time for peak hours, per cafeteria.

CREATE TABLE IF NOT EXISTS cafeteria_dining_settings (
    cafeteria_id INT PRIMARY KEY,
    dining_time_limit_minutes INT NOT NULL DEFAULT 30,
    reminder_minutes_before INT NOT NULL DEFAULT 5,

    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_dining_settings_cafeteria
        FOREIGN KEY (cafeteria_id)
        REFERENCES cafeterias(cafeteria_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE
) ENGINE=InnoDB;

-- TABLE 7: DINING SESSIONS (PB-07 Dining Session, PB-08 Reminder & Overdue)
-- One row for each confirmed booking.

CREATE TABLE IF NOT EXISTS dining_sessions (
    session_id INT AUTO_INCREMENT PRIMARY KEY,
    booking_id INT NOT NULL UNIQUE,
    user_id INT NOT NULL,
    seat_id INT NOT NULL,
    cafeteria_id INT NOT NULL,

    is_peak_hour BOOLEAN NOT NULL DEFAULT FALSE,
    peak_period_name VARCHAR(50) DEFAULT NULL,
    time_limit_minutes INT DEFAULT NULL,

    started_at DATETIME NOT NULL,
    ends_at DATETIME DEFAULT NULL,
    reminder_sent_at DATETIME DEFAULT NULL,

    session_status ENUM(
        'active',
        'overdue',
        'completed',
        'released'
    ) NOT NULL DEFAULT 'active',

    overdue_at DATETIME DEFAULT NULL,
    ended_at DATETIME DEFAULT NULL,
    released_by INT DEFAULT NULL,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_session_booking
        FOREIGN KEY (booking_id)
        REFERENCES bookings(booking_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_session_user
        FOREIGN KEY (user_id)
        REFERENCES users(user_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_session_seat
        FOREIGN KEY (seat_id)
        REFERENCES seats(seat_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_session_cafeteria
        FOREIGN KEY (cafeteria_id)
        REFERENCES cafeterias(cafeteria_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,

    CONSTRAINT fk_session_released_by
        FOREIGN KEY (released_by)
        REFERENCES users(user_id)
        ON DELETE SET NULL
        ON UPDATE CASCADE,

    INDEX idx_session_status_end (session_status, ends_at),
    INDEX idx_session_user (user_id, session_status)
) ENGINE=InnoDB;
