-- =====================================================================
-- RantaiSegar AI - MySQL 8.0+ Reference Schema
-- Komoditas Awal: Nanas & Produk Hortikultura Segar
--Catatan: Gunakan PDO prepared statements di backend PHP/XAMPP lokal.
-- =====================================================================

CREATE DATABASE IF NOT EXISTS `rantai_segar_ai`
  DEFAULT CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `rantai_segar_ai`;

-- 1. Subscription Plans
CREATE TABLE IF NOT EXISTS `subscription_plans` (
  `id` INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `slug` VARCHAR(50) NOT NULL UNIQUE,
  `name` VARCHAR(100) NOT NULL,
  `description` TEXT NULL,
  `price_monthly` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `monthly_shipment_quota` INT NULL COMMENT 'NULL = unlimited',
  `history_retention_days` INT NOT NULL DEFAULT 7,
  `allows_multi_stop` TINYINT(1) NOT NULL DEFAULT 0,
  `allows_advanced_ai` TINYINT(1) NOT NULL DEFAULT 0,
  `allows_export` TINYINT(1) NOT NULL DEFAULT 0,
  `allows_multi_user` TINYINT(1) NOT NULL DEFAULT 0,
  `allows_api_access` TINYINT(1) NOT NULL DEFAULT 0,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Users
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `full_name` VARCHAR(120) NOT NULL,
  `email` VARCHAR(190) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('admin','customer') NOT NULL DEFAULT 'customer',
  `company_name` VARCHAR(150) NULL,
  `phone` VARCHAR(30) NULL,
  `address` TEXT NULL,
  `status` ENUM('active','suspended') NOT NULL DEFAULT 'active',
  `reset_token_hash` VARCHAR(255) NULL,
  `reset_token_expires_at` DATETIME NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB;

-- 3. Subscriptions
CREATE TABLE IF NOT EXISTS `subscriptions` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `plan_id` INT UNSIGNED NOT NULL,
  `status` ENUM('active','pending','expired','cancelled') NOT NULL DEFAULT 'active',
  `starts_at` DATETIME NOT NULL,
  `ends_at` DATETIME NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_sub_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sub_plan` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans` (`id`),
  INDEX `idx_sub_user_status` (`user_id`, `status`)
) ENGINE=InnoDB;

-- 4. Payments (Manual verification ready for payment gateway)
CREATE TABLE IF NOT EXISTS `payments` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `subscription_id` BIGINT UNSIGNED NULL,
  `plan_id` INT UNSIGNED NOT NULL,
  `invoice_code` VARCHAR(60) NOT NULL UNIQUE,
  `amount` DECIMAL(12,2) NOT NULL,
  `payment_method` VARCHAR(60) NOT NULL DEFAULT 'Transfer Bank Manual',
  `reference_note` VARCHAR(255) NULL,
  `status` ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  `verified_by` BIGINT UNSIGNED NULL,
  `verified_at` DATETIME NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_pay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pay_plan` FOREIGN KEY (`plan_id`) REFERENCES `subscription_plans` (`id`),
  CONSTRAINT `fk_pay_sub` FOREIGN KEY (`subscription_id`) REFERENCES `subscriptions` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pay_admin` FOREIGN KEY (`verified_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  INDEX `idx_pay_status` (`status`, `created_at`)
) ENGINE=InnoDB;

-- 5. Usage Quotas
CREATE TABLE IF NOT EXISTS `usage_quotas` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `period_ym` CHAR(7) NOT NULL COMMENT 'YYYY-MM',
  `shipments_used` INT UNSIGNED NOT NULL DEFAULT 0,
  `ai_requests_used` INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_quota_user_period` (`user_id`, `period_ym`),
  CONSTRAINT `fk_quota_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Products
CREATE TABLE IF NOT EXISTS `products` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `name` VARCHAR(150) NOT NULL,
  `commodity_type` VARCHAR(80) NOT NULL DEFAULT 'Nanas',
  `variety` VARCHAR(80) NULL,
  `quantity` DECIMAL(12,2) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `harvested_at` DATETIME NOT NULL,
  `ripeness_level` ENUM('Mentah','Setengah Matang','Matang Optimal','Terlalu Matang') NOT NULL,
  `physical_condition` ENUM('Prima','Baik','Sedikit Memar','Rentan Rusak') NOT NULL,
  `storage_temp_c` DECIMAL(5,2) NULL,
  `estimated_shelf_life_hours` INT UNSIGNED NOT NULL,
  `notes` TEXT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_prod_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  INDEX `idx_prod_user_commodity` (`user_id`, `commodity_type`)
) ENGINE=InnoDB;

-- 7. Product Conditions History
CREATE TABLE IF NOT EXISTS `product_conditions` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `product_id` BIGINT UNSIGNED NOT NULL,
  `recorded_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `ripeness_level` ENUM('Mentah','Setengah Matang','Matang Optimal','Terlalu Matang') NOT NULL,
  `physical_condition` ENUM('Prima','Baik','Sedikit Memar','Rentan Rusak') NOT NULL,
  `storage_temp_c` DECIMAL(5,2) NULL,
  `remaining_shelf_life_hours` INT UNSIGNED NOT NULL,
  `remarks` TEXT NULL,
  CONSTRAINT `fk_pc_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE,
  INDEX `idx_pc_product_time` (`product_id`, `recorded_at`)
) ENGINE=InnoDB;

-- 8. Distributions
CREATE TABLE IF NOT EXISTS `distributions` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `shipment_code` VARCHAR(40) NOT NULL UNIQUE,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `product_id` BIGINT UNSIGNED NULL,
  `product_name` VARCHAR(150) NOT NULL,
  `commodity_type` VARCHAR(80) NOT NULL,
  `quantity` DECIMAL(12,2) NOT NULL,
  `unit` VARCHAR(30) NOT NULL DEFAULT 'kg',
  `origin_address` VARCHAR(255) NOT NULL,
  `origin_lat` DECIMAL(10,7) NOT NULL,
  `origin_lng` DECIMAL(10,7) NOT NULL,
  `destination_address` VARCHAR(255) NOT NULL,
  `destination_lat` DECIMAL(10,7) NOT NULL,
  `destination_lng` DECIMAL(10,7) NOT NULL,
  `departure_at` DATETIME NOT NULL,
  `deadline_at` DATETIME NULL,
  `status` ENUM('Direncanakan','Dalam Perjalanan','Terkirim','Berisiko','Dibatalkan') NOT NULL DEFAULT 'Direncanakan',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT `fk_dist_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_dist_prod` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE SET NULL,
  INDEX `idx_dist_user_status` (`user_id`, `status`),
  INDEX `idx_dist_departure` (`departure_at`)
) ENGINE=InnoDB;

-- 9. Distribution Intermediate Destinations
CREATE TABLE IF NOT EXISTS `distribution_destinations` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `distribution_id` BIGINT UNSIGNED NOT NULL,
  `stop_order` INT UNSIGNED NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `lat` DECIMAL(10,7) NOT NULL,
  `lng` DECIMAL(10,7) NOT NULL,
  CONSTRAINT `fk_dd_dist` FOREIGN KEY (`distribution_id`) REFERENCES `distributions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 10. Route Recommendations & AI Analysis
CREATE TABLE IF NOT EXISTS `route_recommendations` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `distribution_id` BIGINT UNSIGNED NOT NULL,
  `recommended_route_label` VARCHAR(180) NOT NULL,
  `distance_km` DECIMAL(10,2) NOT NULL,
  `estimated_duration_minutes` INT UNSIGNED NOT NULL,
  `remaining_freshness_hours` DECIMAL(8,2) NOT NULL,
  `delivery_priority` ENUM('Rendah','Sedang','Tinggi','Kritis') NOT NULL,
  `quality_risk_level` ENUM('Rendah','Sedang','Tinggi') NOT NULL,
  `ai_reasoning` TEXT NOT NULL,
  `encoded_polyline` MEDIUMTEXT NULL,
  `analysis_source` VARCHAR(80) NOT NULL DEFAULT 'AI-Gemini',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_rr_dist` FOREIGN KEY (`distribution_id`) REFERENCES `distributions` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 11. Activity Logs
CREATE TABLE IF NOT EXISTS `activity_logs` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `user_id` BIGINT UNSIGNED NULL,
  `action` VARCHAR(120) NOT NULL,
  `details` TEXT NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT `fk_log_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  INDEX `idx_log_created` (`created_at`)
) ENGINE=InnoDB;

-- 12. Settings (API keys MUST remain in server environment variables, never DB UI)
CREATE TABLE IF NOT EXISTS `settings` (
  `setting_key` VARCHAR(100) PRIMARY KEY,
  `setting_value` TEXT NOT NULL,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- Seed Subscription Plans
INSERT INTO `subscription_plans`
  (`slug`, `name`, `description`, `price_monthly`, `monthly_shipment_quota`, `history_retention_days`, `allows_multi_stop`, `allows_advanced_ai`, `allows_export`, `allows_multi_user`, `allows_api_access`)
VALUES
  ('free', 'Free', 'Untuk petani & pemasok pemula yang memulai optimasi distribusi.', 0.00, 5, 7, 0, 0, 0, 0, 0),
  ('business', 'Business Premium', 'Untuk distributor aktif yang membutuhkan multi-tujuan & analitik kesegaran AI.', 199000.00, 50, 90, 1, 1, 1, 0, 0),
  ('enterprise', 'Enterprise', 'Untuk jaringan agroindustri multi-gudang dengan integrasi sistem & dukungan prioritas.', 499000.00, NULL, 365, 1, 1, 1, 1, 1)
ON DUPLICATE KEY UPDATE `updated_at` = CURRENT_TIMESTAMP;

-- Seed Non-Secret Operational Settings
INSERT INTO `settings` (`setting_key`, `setting_value`) VALUES
  ('site_name', 'RantaiSegar AI'),
  ('tagline', 'Smart Route, Fresh Produce'),
  ('freshness_buffer_hours', '6'),
  ('high_risk_threshold_hours', '12'),
  ('default_ai_model', 'gemini-helium'),
  ('contact_email', 'halo@rantaisegar.id')
ON DUPLICATE KEY UPDATE `setting_value` = VALUES(`setting_value`);
