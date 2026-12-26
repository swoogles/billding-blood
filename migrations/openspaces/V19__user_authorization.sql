-- Add authorization column to users table

ALTER TABLE users ADD COLUMN approved BOOLEAN NOT NULL DEFAULT false;

-- Add index for querying pending users
CREATE INDEX idx_users_approved ON users(approved);
