-- MySQL 8.0.21+
-- MongoDB remains the primary CRM database.
-- Direct MongoDB synchronization requires a backend connector.
-- This SQL creates the MySQL database and synchronization structure.

CREATE DATABASE IF NOT EXISTS vidyqora_leads
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE vidyqora_leads;

-- Leads table
CREATE TABLE IF NOT EXISTS leads (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    mongo_id CHAR(24) NOT NULL UNIQUE,
    lead_no VARCHAR(50) UNIQUE,
    name VARCHAR(255) DEFAULT 'Applicant',
    email VARCHAR(255),
    phone VARCHAR(30),
    phone_key VARCHAR(20),
    country VARCHAR(100) DEFAULT 'India',
    state VARCHAR(150),
    city VARCHAR(150),
    level VARCHAR(100),
    course VARCHAR(255),
    source VARCHAR(150) DEFAULT 'Website',
    medium VARCHAR(150),
    campaign VARCHAR(255),
    landing_page TEXT,
    form_name VARCHAR(255),
    owner_mongo_id CHAR(24),
    stage VARCHAR(100) DEFAULT 'Untouched',
    sub_stage VARCHAR(100) DEFAULT 'NA',
    remark TEXT,
    enquiries INT UNSIGNED DEFAULT 1,
    repeat_matches JSON,
    application_mongo_id CHAR(24),
    payment ENUM('none','pending','paid') DEFAULT 'none',
    extra JSON,
    next_follow_up DATETIME(3),
    first_contact_at DATETIME(3),
    last_activity_at DATETIME(3),
    last_enquiry_at DATETIME(3),
    escalated_at DATETIME(3),
    created_by CHAR(24),
    deleted_by CHAR(24),
    deleted_at DATETIME(3),
    created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    synced_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),

    INDEX idx_email (email),
    INDEX idx_phone (phone),
    INDEX idx_phone_key (phone_key),
    INDEX idx_source (source),
    INDEX idx_stage (stage),
    INDEX idx_owner (owner_mongo_id),
    INDEX idx_created (created_at),
    INDEX idx_enquiry (last_enquiry_at)
) ENGINE=InnoDB;

-- Lead activity and enquiry history
CREATE TABLE IF NOT EXISTS lead_activities (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    mongo_id CHAR(24) NOT NULL UNIQUE,
    lead_mongo_id CHAR(24) NOT NULL,
    activity_type VARCHAR(100) NOT NULL,
    title TEXT NOT NULL,
    body TEXT,
    meta JSON,
    user_mongo_id CHAR(24),
    due_at DATETIME(3),
    done_at DATETIME(3),
    outcome VARCHAR(255),
    reminded_at DATETIME(3),
    created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),

    INDEX idx_lead_activity (lead_mongo_id, created_at),
    INDEX idx_activity_type (activity_type),

    CONSTRAINT fk_activity_lead
        FOREIGN KEY (lead_mongo_id)
        REFERENCES leads(mongo_id)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
) ENGINE=InnoDB;

-- MongoDB synchronization tracking
CREATE TABLE IF NOT EXISTS mongo_sync_log (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    collection_name VARCHAR(100) NOT NULL,
    mongo_id CHAR(24),
    operation_type ENUM('insert','update','delete','sync') NOT NULL,
    sync_status ENUM('pending','success','failed') DEFAULT 'pending',
    error_message TEXT,
    created_at DATETIME(3) DEFAULT CURRENT_TIMESTAMP(3),

    INDEX idx_sync_status (sync_status),
    INDEX idx_mongo_id (mongo_id)
) ENGINE=InnoDB;

-- Admin panel active leads
CREATE OR REPLACE VIEW admin_leads AS
SELECT *
FROM leads
WHERE deleted_at IS NULL;

-- Duplicate and repeat enquiries
CREATE OR REPLACE VIEW duplicate_leads AS
SELECT
    mongo_id,
    lead_no,
    name,
    email,
    phone,
    course,
    source,
    enquiries,
    repeat_matches,
    last_enquiry_at
FROM leads
WHERE enquiries > 1
AND deleted_at IS NULL;

-- Dashboard statistics
CREATE OR REPLACE VIEW lead_dashboard AS
SELECT
    COUNT(*) AS total_leads,
    COALESCE(SUM(enquiries), 0) AS total_enquiries,
    COUNT(CASE WHEN enquiries > 1 THEN 1 END) AS repeat_leads,
    COUNT(CASE WHEN stage = 'Untouched' THEN 1 END) AS new_leads,
    COUNT(CASE WHEN stage = 'Submitted' THEN 1 END) AS submitted_leads,
    COUNT(CASE WHEN payment = 'paid' THEN 1 END) AS paid_leads
FROM leads
WHERE deleted_at IS NULL;

-- Verify database structure
SHOW TABLES;

SELECT * FROM admin_leads
ORDER BY last_enquiry_at DESC;

SELECT * FROM lead_dashboard;
