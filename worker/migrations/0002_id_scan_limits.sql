-- Hourly limit on paid DeepIDV ID scans, per hashed IP address.
CREATE TABLE id_scan_ip_limits (
  ip_hash TEXT PRIMARY KEY NOT NULL,
  window_start INTEGER NOT NULL,
  scan_count INTEGER NOT NULL
);
