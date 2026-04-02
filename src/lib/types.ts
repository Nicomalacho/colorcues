export type RoomStatus = 'lobby' | 'playing' | 'finished';
export type RoundPhase = 'picking' | 'clue1' | 'guess1' | 'clue2' | 'guess2' | 'scoring' | 'complete';
export type GuessPhase = 'guess1' | 'guess2';

export interface Room {
  id: string;
  code: string;
  host_player_id: string;
  status: RoomStatus;
  current_round: number;
  max_rounds: number;
  created_at: string;
  updated_at: string;
}

export interface Player {
  id: string;
  room_id: string;
  nickname: string;
  score: number;
  turn_order: number;
  is_connected: boolean;
  created_at: string;
}

export interface Round {
  id: string;
  room_id: string;
  round_number: number;
  clue_giver_id: string;
  target_row: number | null;
  target_col: number | null;
  target_color: string | null;
  color_options: { row: number; col: number; color: string }[] | null;
  clue_one_word: string | null;
  clue_two_word: string | null;
  phase: RoundPhase;
  created_at: string;
}

export interface Guess {
  id: string;
  round_id: string;
  player_id: string;
  guess_row: number;
  guess_col: number;
  phase: GuessPhase;
  points_earned: number;
  created_at: string;
}

export interface GameState {
  room: Room;
  players: Player[];
  currentRound: Round | null;
  guesses: Guess[];
  myPlayer: Player | null;
}
