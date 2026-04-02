-- Migration 001: Add color picking phase
-- Adds color_options column, makes target fields nullable, adds 'picking' to phase check

-- 1. Add color_options column (JSONB array of {row, col, color} objects)
ALTER TABLE rounds ADD COLUMN IF NOT EXISTS color_options JSONB;

-- 2. Make target fields nullable (they're null during 'picking' phase)
ALTER TABLE rounds ALTER COLUMN target_row DROP NOT NULL;
ALTER TABLE rounds ALTER COLUMN target_col DROP NOT NULL;
ALTER TABLE rounds ALTER COLUMN target_color DROP NOT NULL;

-- 3. Drop and recreate the phase CHECK constraint to include 'picking'
ALTER TABLE rounds DROP CONSTRAINT IF EXISTS rounds_phase_check;
ALTER TABLE rounds ADD CONSTRAINT rounds_phase_check
  CHECK (phase IN ('picking', 'clue1', 'guess1', 'clue2', 'guess2', 'scoring', 'complete'));
