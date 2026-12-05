-- TeleRelay MySQL Schema Migration (001_init.sql)
-- Compatible with MySQL 8.0+ / MariaDB 10.6+ (AlwaysData hosting)

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  google_sub VARCHAR(128) NULL UNIQUE,
  email VARCHAR(255) NOT NULL UNIQUE,
  name VARCHAR(255) NULL,
  avatar_url VARCHAR(512) NULL,
  password_hash VARCHAR(255) NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  is_disabled TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  last_login_at TIMESTAMP NULL,
  INDEX idx_users_role (role),
  INDEX idx_users_disabled (is_disabled)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_magic_tokens (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL,
  created_ip VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_admin_tokens_email (email),
  INDEX idx_admin_tokens_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS user_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  session_hash CHAR(64) NOT NULL UNIQUE,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  ip_address VARCHAR(64) NULL,
  user_agent VARCHAR(512) NULL,
  expires_at TIMESTAMP NOT NULL,
  revoked_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_sessions_user (user_id),
  INDEX idx_sessions_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_accounts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  telegram_user_id BIGINT NULL,
  masked_phone VARCHAR(32) NOT NULL,
  display_name VARCHAR(255) NULL,
  username VARCHAR(128) NULL,
  connection_status ENUM('connected', 'disconnected', 'reauth_required', 'error') NOT NULL DEFAULT 'connected',
  auth_status ENUM('authorized', 'pending_code', 'pending_2fa', 'revoked') NOT NULL DEFAULT 'authorized',
  is_active_for_ops TINYINT(1) NOT NULL DEFAULT 0,
  last_connected_at TIMESTAMP NULL,
  deleted_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tg_accounts_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_tg_accounts_user (user_id, deleted_at),
  INDEX idx_tg_accounts_active (user_id, is_active_for_ops, deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_encrypted_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  telegram_account_id BIGINT UNSIGNED NOT NULL UNIQUE,
  encrypted_session MEDIUMTEXT NOT NULL,
  key_version VARCHAR(32) NOT NULL DEFAULT 'v1',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tg_sessions_account FOREIGN KEY (telegram_account_id) REFERENCES telegram_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_auth_flows (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  flow_token_hash CHAR(64) NOT NULL UNIQUE,
  encrypted_phone TEXT NOT NULL,
  masked_phone VARCHAR(32) NOT NULL,
  encrypted_phone_code_hash TEXT NOT NULL,
  encrypted_temp_session MEDIUMTEXT NOT NULL,
  status ENUM('code_sent', 'password_required', 'completed', 'expired', 'cancelled') NOT NULL DEFAULT 'code_sent',
  attempts INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tg_flows_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_tg_flows_user (user_id, status),
  INDEX idx_tg_flows_expires (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS telegram_entities (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  telegram_account_id BIGINT UNSIGNED NOT NULL,
  peer_id BIGINT NOT NULL,
  peer_type ENUM('user', 'channel', 'chat') NOT NULL DEFAULT 'user',
  encrypted_access_hash TEXT NULL,
  username VARCHAR(128) NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_tg_entities_account FOREIGN KEY (telegram_account_id) REFERENCES telegram_accounts(id) ON DELETE CASCADE,
  UNIQUE KEY uq_tg_entities_acc_peer (telegram_account_id, peer_id),
  INDEX idx_tg_entities_peer (peer_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS extraction_jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  telegram_account_id BIGINT UNSIGNED NOT NULL,
  target_input VARCHAR(255) NOT NULL,
  target_title VARCHAR(255) NULL,
  target_username VARCHAR(128) NULL,
  target_peer_id BIGINT NULL,
  member_count INT NULL,
  access_status VARCHAR(64) NULL,
  status ENUM('pending', 'running', 'completed', 'stopped', 'failed', 'paused_floodwait') NOT NULL DEFAULT 'pending',
  extracted_count INT UNSIGNED NOT NULL DEFAULT 0,
  error_message VARCHAR(512) NULL,
  lock_owner VARCHAR(128) NULL,
  locked_at TIMESTAMP NULL,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_extract_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_extract_account FOREIGN KEY (telegram_account_id) REFERENCES telegram_accounts(id),
  INDEX idx_extract_user_created (user_id, created_at),
  INDEX idx_extract_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS extraction_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  job_id BIGINT UNSIGNED NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_extract_res_job FOREIGN KEY (job_id) REFERENCES extraction_jobs(id) ON DELETE CASCADE,
  UNIQUE KEY uq_extract_job_user (job_id, telegram_user_id),
  INDEX idx_extract_res_job (job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS csv_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  filename VARCHAR(255) NOT NULL,
  sha256_hash CHAR(64) NOT NULL,
  row_count INT UNSIGNED NOT NULL,
  encrypted_ids_json MEDIUMTEXT NOT NULL,
  source_type ENUM('extraction', 'upload') NOT NULL DEFAULT 'upload',
  extraction_job_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_csv_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_csv_extract_job FOREIGN KEY (extraction_job_id) REFERENCES extraction_jobs(id) ON DELETE SET NULL,
  INDEX idx_csv_user (user_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invitation_jobs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  telegram_account_id BIGINT UNSIGNED NOT NULL,
  csv_file_id BIGINT UNSIGNED NOT NULL,
  target_input VARCHAR(255) NOT NULL,
  target_title VARCHAR(255) NULL,
  target_username VARCHAR(128) NULL,
  target_peer_id BIGINT NULL,
  target_invite_link VARCHAR(255) NULL,
  interval_seconds INT UNSIGNED NOT NULL DEFAULT 5,
  total_count INT UNSIGNED NOT NULL DEFAULT 0,
  processed_count INT UNSIGNED NOT NULL DEFAULT 0,
  invited_count INT UNSIGNED NOT NULL DEFAULT 0,
  already_member_count INT UNSIGNED NOT NULL DEFAULT 0,
  privacy_restricted_count INT UNSIGNED NOT NULL DEFAULT 0,
  invalid_count INT UNSIGNED NOT NULL DEFAULT 0,
  unavailable_count INT UNSIGNED NOT NULL DEFAULT 0,
  failed_count INT UNSIGNED NOT NULL DEFAULT 0,
  status ENUM('pending', 'running', 'completed', 'stopped', 'paused_floodwait', 'failed') NOT NULL DEFAULT 'pending',
  pause_reason VARCHAR(512) NULL,
  flood_wait_until TIMESTAMP NULL,
  lock_owner VARCHAR(128) NULL,
  locked_at TIMESTAMP NULL,
  started_at TIMESTAMP NULL,
  finished_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_invite_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_invite_account FOREIGN KEY (telegram_account_id) REFERENCES telegram_accounts(id),
  CONSTRAINT fk_invite_csv FOREIGN KEY (csv_file_id) REFERENCES csv_files(id),
  INDEX idx_invite_user_created (user_id, created_at),
  INDEX idx_invite_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invitation_results (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  job_id BIGINT UNSIGNED NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  outcome ENUM('invited', 'already_member', 'privacy_restricted', 'invalid_user', 'entity_unavailable', 'flood_wait', 'temp_error') NOT NULL,
  detail_message VARCHAR(512) NULL,
  invite_link VARCHAR(255) NULL,
  processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_invite_res_job FOREIGN KEY (job_id) REFERENCES invitation_jobs(id) ON DELETE CASCADE,
  UNIQUE KEY uq_invite_job_user (job_id, telegram_user_id),
  INDEX idx_invite_res_job (job_id, outcome)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NULL,
  level ENUM('info', 'warn', 'error', 'security') NOT NULL DEFAULT 'info',
  category VARCHAR(64) NOT NULL,
  message VARCHAR(512) NOT NULL,
  meta_json TEXT NULL,
  ip_address VARCHAR(64) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_audit_level_created (level, created_at),
  INDEX idx_audit_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
