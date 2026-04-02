-- =============================================================================
-- ColorCues Database Schema
-- A Hues & Cues inspired multiplayer color-guessing game
-- =============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- =============================================================================
-- TABLES
-- =============================================================================

-- -----------------------------------------------------------------------------
-- rooms: Game rooms that players join
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rooms (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code        TEXT UNIQUE NOT NULL,
  host_player_id UUID,  -- nullable, set after first player joins
  status      TEXT NOT NULL DEFAULT 'lobby'
              CHECK (status IN ('lobby', 'playing', 'finished')),
  current_round INT NOT NULL DEFAULT 0,
  max_rounds  INT NOT NULL DEFAULT 10,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Auto-update updated_at on row changes
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER rooms_updated_at
  BEFORE UPDATE ON rooms
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- -----------------------------------------------------------------------------
-- players: Players within a room
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS players (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id      UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  nickname     TEXT NOT NULL,
  score        INT NOT NULL DEFAULT 0,
  turn_order   INT,
  is_connected BOOLEAN NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (room_id, nickname)
);

-- Now add the FK from rooms.host_player_id -> players.id
ALTER TABLE rooms
  ADD CONSTRAINT fk_rooms_host_player
  FOREIGN KEY (host_player_id) REFERENCES players(id)
  ON DELETE SET NULL;

-- -----------------------------------------------------------------------------
-- rounds: Each round of gameplay within a room
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rounds (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id        UUID NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  round_number   INT NOT NULL,
  clue_giver_id  UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  target_row     INT NOT NULL,
  target_col     INT NOT NULL,
  target_color   TEXT NOT NULL,
  clue_one_word  TEXT,
  clue_two_word  TEXT,
  phase          TEXT NOT NULL DEFAULT 'clue1'
                 CHECK (phase IN ('clue1', 'guess1', 'clue2', 'guess2', 'scoring', 'complete')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (room_id, round_number)
);

-- -----------------------------------------------------------------------------
-- guesses: Player guesses within a round
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS guesses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id      UUID NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  player_id     UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  guess_row     INT NOT NULL,
  guess_col     INT NOT NULL,
  phase         TEXT NOT NULL
                CHECK (phase IN ('guess1', 'guess2')),
  points_earned INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

  UNIQUE (round_id, player_id, phase)
);


-- =============================================================================
-- INDEXES
-- =============================================================================

-- rooms
CREATE INDEX idx_rooms_code ON rooms(code);
CREATE INDEX idx_rooms_status ON rooms(status);

-- players
CREATE INDEX idx_players_room_id ON players(room_id);
CREATE INDEX idx_players_room_connected ON players(room_id, is_connected);

-- rounds
CREATE INDEX idx_rounds_room_id ON rounds(room_id);
CREATE INDEX idx_rounds_room_number ON rounds(room_id, round_number);
CREATE INDEX idx_rounds_clue_giver ON rounds(clue_giver_id);

-- guesses
CREATE INDEX idx_guesses_round_id ON guesses(round_id);
CREATE INDEX idx_guesses_player_id ON guesses(player_id);
CREATE INDEX idx_guesses_round_phase ON guesses(round_id, phase);


-- =============================================================================
-- ROW LEVEL SECURITY
-- =============================================================================

ALTER TABLE rooms   ENABLE ROW LEVEL SECURITY;
ALTER TABLE players ENABLE ROW LEVEL SECURITY;
ALTER TABLE rounds  ENABLE ROW LEVEL SECURITY;
ALTER TABLE guesses ENABLE ROW LEVEL SECURITY;

-- Open policies for now (allow all operations for anon and authenticated)
-- These will be tightened later with proper auth rules

-- rooms policies
CREATE POLICY "rooms_select_all" ON rooms
  FOR SELECT USING (true);
CREATE POLICY "rooms_insert_all" ON rooms
  FOR INSERT WITH CHECK (true);
CREATE POLICY "rooms_update_all" ON rooms
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "rooms_delete_all" ON rooms
  FOR DELETE USING (true);

-- players policies
CREATE POLICY "players_select_all" ON players
  FOR SELECT USING (true);
CREATE POLICY "players_insert_all" ON players
  FOR INSERT WITH CHECK (true);
CREATE POLICY "players_update_all" ON players
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "players_delete_all" ON players
  FOR DELETE USING (true);

-- rounds policies
CREATE POLICY "rounds_select_all" ON rounds
  FOR SELECT USING (true);
CREATE POLICY "rounds_insert_all" ON rounds
  FOR INSERT WITH CHECK (true);
CREATE POLICY "rounds_update_all" ON rounds
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "rounds_delete_all" ON rounds
  FOR DELETE USING (true);

-- guesses policies
CREATE POLICY "guesses_select_all" ON guesses
  FOR SELECT USING (true);
CREATE POLICY "guesses_insert_all" ON guesses
  FOR INSERT WITH CHECK (true);
CREATE POLICY "guesses_update_all" ON guesses
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "guesses_delete_all" ON guesses
  FOR DELETE USING (true);


-- =============================================================================
-- REALTIME
-- =============================================================================
-- Add all game tables to the supabase_realtime publication so clients
-- can subscribe to INSERT / UPDATE / DELETE events via Supabase Realtime.

ALTER PUBLICATION supabase_realtime ADD TABLE rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE players;
ALTER PUBLICATION supabase_realtime ADD TABLE rounds;
ALTER PUBLICATION supabase_realtime ADD TABLE guesses;
