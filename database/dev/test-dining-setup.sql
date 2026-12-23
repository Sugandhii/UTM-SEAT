-- =====================================================
-- TEST SETUP FOR DINING SESSIONS (PB-07 / PB-08)
-- For development and the Postman tests TEST-06 / TEST-07 only.
-- Run AFTER schema.sql and seed.sql.
-- =====================================================

USE utm_seat;

-- 1. Peak hour table.
-- Same definition as the Peak-Hour Schedule module (PB-06, Achmad).
-- Skipped automatically if that table already exists.

CREATE TABLE IF NOT EXISTS peak_hour_schedules (
    peak_hour_id INT AUTO_INCREMENT PRIMARY KEY,
    cafeteria_id INT NOT NULL,

    day_of_week TINYINT UNSIGNED NOT NULL,
    period_name VARCHAR(50) NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,

    description VARCHAR(255) DEFAULT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,

    CONSTRAINT fk_peak_hour_cafeteria
        FOREIGN KEY (cafeteria_id)
        REFERENCES cafeterias(cafeteria_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    UNIQUE (cafeteria_id, day_of_week, period_name)
) ENGINE=InnoDB;

-- 2. Arked Meranti (cafeteria 1) is a peak cafeteria all day, every day.
-- Arked Cengal and Arked Lestari stay off-peak (no time limit).
-- day_of_week: 1 = Monday ... 7 = Sunday

INSERT IGNORE INTO peak_hour_schedules (cafeteria_id, day_of_week, period_name, start_time, end_time, description) VALUES
(1, 1, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 2, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 3, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 4, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 5, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 6, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions'),
(1, 7, 'Testing (all day)', '00:00:00', '23:59:59', 'Test data for dining sessions');

-- 3. Short limit so tests do not take long:
-- 1 minute limit, reminder 1 minute before the end.

UPDATE cafeteria_dining_settings
SET dining_time_limit_minutes = 1, reminder_minutes_before = 1
WHERE cafeteria_id = 1;

-- =====================================================
-- TO UNDO (back to normal):
--
-- DELETE FROM utm_seat.peak_hour_schedules WHERE period_name = 'Testing (all day)' AND peak_hour_id > 0;
-- UPDATE utm_seat.cafeteria_dining_settings SET dining_time_limit_minutes = 30, reminder_minutes_before = 5 WHERE cafeteria_id = 1;
-- =====================================================
