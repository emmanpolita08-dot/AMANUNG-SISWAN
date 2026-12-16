CREATE TABLE registration_otps (
  email_hash TEXT PRIMARY KEY NOT NULL,
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  consumed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE otp_email_limits (
  email_hash TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  send_count INTEGER NOT NULL,
  last_sent_at INTEGER NOT NULL
);

CREATE TABLE otp_ip_limits (
  ip_hash TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  send_count INTEGER NOT NULL,
  last_sent_at INTEGER NOT NULL
);
