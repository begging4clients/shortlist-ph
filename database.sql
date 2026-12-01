-- Shortlist PH database. Run once in phpMyAdmin (SQL tab).
CREATE DATABASE IF NOT EXISTS shortlist_ph CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE shortlist_ph;

CREATE TABLE IF NOT EXISTS schools (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  -- From the University API (read-only in the app)
  school_key     VARCHAR(255) NOT NULL UNIQUE,   -- domains[0], or lowercase name if no domain
  name           VARCHAR(255) NOT NULL,
  country        VARCHAR(60)  NOT NULL DEFAULT 'Philippines',
  domain         VARCHAR(255) NULL,              -- domains[0]
  display_domain VARCHAR(255) NULL,              -- host of web_pages[0], shown on screen
  website        VARCHAR(500) NULL,              -- web_pages[0]
  region         VARCHAR(120) NULL,              -- "state-province" (null = not listed)
  -- Personal fields (the user edits these)
  status         ENUM('Interested','Applied','Accepted') NOT NULL DEFAULT 'Interested',
  course         VARCHAR(100) NULL,
  deadline       DATE NULL,
  priority       TINYINT UNSIGNED NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  notes          VARCHAR(500) NULL,
  -- Automatic
  last_synced_at DATETIME NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);