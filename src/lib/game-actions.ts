import { v4 as uuidv4 } from 'uuid';
import { getSupabase } from './supabase';
import { Room, Player, Guess } from './types';

// Get the Supabase client instance (lazy-initialized)
const supabase = () => getSupabase();
import { getRandomTarget } from './colors';
import {
  calculateDistance,
  calculateGuessPoints,
  calculateClueGiverPoints,
} from './scoring';

const PLAYER_ID_KEY = 'colorcues_player_id';

// ─── localStorage helpers ────────────────────────────────────────────

export function getMyPlayerId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(PLAYER_ID_KEY);
}

export function setMyPlayerId(id: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PLAYER_ID_KEY, id);
}

// ─── Room code generation ────────────────────────────────────────────

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

// ─── Room operations ─────────────────────────────────────────────────

export async function createRoom(
  nickname: string
): Promise<{ room: Room; player: Player }> {
  const roomId = uuidv4();
  const playerId = uuidv4();
  const code = generateRoomCode();
  const now = new Date().toISOString();

  // 1. Create room WITHOUT host_player_id (player doesn't exist yet)
  const { error: roomError } = await supabase().from('rooms').insert({
    id: roomId,
    code,
    host_player_id: null,
    status: 'lobby',
    current_round: 0,
    max_rounds: 0,
    created_at: now,
    updated_at: now,
  });

  if (roomError) {
    throw new Error(`Failed to create room: ${roomError.message}`);
  }

  // 2. Create host player
  const { error: playerError } = await supabase().from('players').insert({
    id: playerId,
    room_id: roomId,
    nickname,
    score: 0,
    turn_order: 0,
    is_connected: true,
    created_at: now,
  });

  if (playerError) {
    throw new Error(`Failed to create host player: ${playerError.message}`);
  }

  // 3. Now set the host_player_id on the room
  const { error: updateError } = await supabase()
    .from('rooms')
    .update({ host_player_id: playerId })
    .eq('id', roomId);

  if (updateError) {
    throw new Error(`Failed to set room host: ${updateError.message}`);
  }

  setMyPlayerId(playerId);

  const room: Room = {
    id: roomId,
    code,
    host_player_id: playerId,
    status: 'lobby',
    current_round: 0,
    max_rounds: 0,
    created_at: now,
    updated_at: now,
  };

  const player: Player = {
    id: playerId,
    room_id: roomId,
    nickname,
    score: 0,
    turn_order: 0,
    is_connected: true,
    created_at: now,
  };

  return { room, player };
}

export async function joinRoom(
  code: string,
  nickname: string
): Promise<{ room: Room; player: Player }> {
  // Look up room by code (case insensitive)
  const { data: room, error: roomError } = await supabase()
    .from('rooms')
    .select('*')
    .ilike('code', code.toUpperCase())
    .single();

  if (roomError || !room) {
    throw new Error('Room not found. Check the code and try again.');
  }

  if (room.status !== 'lobby') {
    throw new Error('This room is no longer accepting players.');
  }

  // Get existing players to check nickname and determine turn order
  const { data: players, error: playersError } = await supabase()
    .from('players')
    .select('*')
    .eq('room_id', room.id)
    .order('turn_order', { ascending: true });

  if (playersError) {
    throw new Error(`Failed to fetch room players: ${playersError.message}`);
  }

  const nicknameTaken = players?.some(
    (p: Player) => p.nickname.toLowerCase() === nickname.toLowerCase()
  );

  if (nicknameTaken) {
    throw new Error('That nickname is already taken in this room.');
  }

  const nextTurnOrder = players ? players.length : 0;
  const playerId = uuidv4();
  const now = new Date().toISOString();

  const { error: insertError } = await supabase().from('players').insert({
    id: playerId,
    room_id: room.id,
    nickname,
    score: 0,
    turn_order: nextTurnOrder,
    is_connected: true,
    created_at: now,
  });

  if (insertError) {
    throw new Error(`Failed to join room: ${insertError.message}`);
  }

  setMyPlayerId(playerId);

  const player: Player = {
    id: playerId,
    room_id: room.id,
    nickname,
    score: 0,
    turn_order: nextTurnOrder,
    is_connected: true,
    created_at: now,
  };

  return { room: room as Room, player };
}

export async function getRoom(roomCode: string): Promise<Room | null> {
  const { data, error } = await supabase()
    .from('rooms')
    .select('*')
    .ilike('code', roomCode.toUpperCase())
    .single();

  if (error || !data) return null;
  return data as Room;
}

export async function getRoomPlayers(roomId: string): Promise<Player[]> {
  const { data, error } = await supabase()
    .from('players')
    .select('*')
    .eq('room_id', roomId)
    .order('turn_order', { ascending: true });

  if (error) {
    throw new Error(`Failed to fetch players: ${error.message}`);
  }

  return (data ?? []) as Player[];
}

// ─── Helpers ──────────────────────────────────────────────────────────

/** Generate 3 unique random color options from the grid. */
function generateColorOptions(): { row: number; col: number; color: string }[] {
  const options: { row: number; col: number; color: string }[] = [];
  while (options.length < 3) {
    const candidate = getRandomTarget();
    const isDuplicate = options.some(
      (o) => o.row === candidate.row && o.col === candidate.col
    );
    if (!isDuplicate) {
      options.push(candidate);
    }
  }
  return options;
}

// ─── Game flow ───────────────────────────────────────────────────────

export async function startGame(roomId: string): Promise<void> {
  // Get all players ordered by turn_order
  const players = await getRoomPlayers(roomId);

  if (players.length < 2) {
    throw new Error('Need at least 2 players to start the game.');
  }

  // max_rounds = number of players (each player gets to be clue giver once)
  const maxRounds = players.length;

  // Update room to playing
  const { error: roomError } = await supabase()
    .from('rooms')
    .update({
      status: 'playing',
      current_round: 1,
      max_rounds: maxRounds,
      updated_at: new Date().toISOString(),
    })
    .eq('id', roomId);

  if (roomError) {
    throw new Error(`Failed to start game: ${roomError.message}`);
  }

  // Create first round - first player in turn order is clue giver
  // Generate 3 color options for the clue giver to pick from
  const options = generateColorOptions();
  const roundId = uuidv4();

  const { error: roundError } = await supabase().from('rounds').insert({
    id: roundId,
    room_id: roomId,
    round_number: 1,
    clue_giver_id: players[0].id,
    target_row: null,
    target_col: null,
    target_color: null,
    color_options: JSON.stringify(options),
    clue_one_word: null,
    clue_two_word: null,
    phase: 'picking',
    created_at: new Date().toISOString(),
  });

  if (roundError) {
    throw new Error(`Failed to create first round: ${roundError.message}`);
  }
}

// ─── Target color picking ─────────────────────────────────────────────

export async function pickTargetColor(
  roundId: string,
  row: number,
  col: number,
  color: string
): Promise<void> {
  const { error } = await supabase()
    .from('rounds')
    .update({
      target_row: row,
      target_col: col,
      target_color: color,
      phase: 'clue1',
    })
    .eq('id', roundId)
    .eq('phase', 'picking');

  if (error) {
    throw new Error(`Failed to pick target color: ${error.message}`);
  }
}

// ─── Clue submission ─────────────────────────────────────────────────

export async function submitClue(
  roundId: string,
  clue: string,
  phase: 'clue1' | 'clue2'
): Promise<void> {
  const updateField =
    phase === 'clue1' ? 'clue_one_word' : 'clue_two_word';
  const nextPhase = phase === 'clue1' ? 'guess1' : 'guess2';

  const { error } = await supabase()
    .from('rounds')
    .update({
      [updateField]: clue,
      phase: nextPhase,
    })
    .eq('id', roundId);

  if (error) {
    throw new Error(`Failed to submit clue: ${error.message}`);
  }
}

// ─── Guess submission ────────────────────────────────────────────────

export async function submitGuess(
  roundId: string,
  playerId: string,
  row: number,
  col: number,
  phase: 'guess1' | 'guess2'
): Promise<Guess> {
  // Check if a guess already exists for this player/round/phase
  const { data: existing } = await supabase()
    .from('guesses')
    .select('*')
    .eq('round_id', roundId)
    .eq('player_id', playerId)
    .eq('phase', phase)
    .single();

  if (existing) {
    // Update existing guess
    const { data: updated, error } = await supabase()
      .from('guesses')
      .update({
        guess_row: row,
        guess_col: col,
      })
      .eq('id', existing.id)
      .select()
      .single();

    if (error) {
      throw new Error(`Failed to update guess: ${error.message}`);
    }

    return updated as Guess;
  }

  // Insert new guess
  const guessId = uuidv4();
  const now = new Date().toISOString();

  const { data: inserted, error } = await supabase()
    .from('guesses')
    .insert({
      id: guessId,
      round_id: roundId,
      player_id: playerId,
      guess_row: row,
      guess_col: col,
      phase,
      points_earned: 0,
      created_at: now,
    })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to submit guess: ${error.message}`);
  }

  return inserted as Guess;
}

// ─── Scoring ─────────────────────────────────────────────────────────

export async function calculateAndSaveScores(
  roundId: string
): Promise<void> {
  // Fetch the round
  const { data: round, error: roundError } = await supabase()
    .from('rounds')
    .select('*')
    .eq('id', roundId)
    .single();

  if (roundError || !round) {
    throw new Error('Failed to fetch round for scoring.');
  }

  // Fetch all guesses for this round
  const { data: guesses, error: guessesError } = await supabase()
    .from('guesses')
    .select('*')
    .eq('round_id', roundId);

  if (guessesError) {
    throw new Error(`Failed to fetch guesses: ${guessesError.message}`);
  }

  const allGuesses = (guesses ?? []) as Guess[];

  // Calculate and update points for each guess
  for (const guess of allGuesses) {
    const distance = calculateDistance(
      round.target_row,
      round.target_col,
      guess.guess_row,
      guess.guess_col
    );
    const points = calculateGuessPoints(distance);

    const { error: updateError } = await supabase()
      .from('guesses')
      .update({ points_earned: points })
      .eq('id', guess.id);

    if (updateError) {
      throw new Error(
        `Failed to update guess points: ${updateError.message}`
      );
    }

    // Add points to the player's score
    if (points > 0) {
      const { data: player } = await supabase()
        .from('players')
        .select('score')
        .eq('id', guess.player_id)
        .single();

      if (player) {
        await supabase()
          .from('players')
          .update({ score: player.score + points })
          .eq('id', guess.player_id);
      }
    }
  }

  // Calculate clue giver points
  const clueGiverPoints = calculateClueGiverPoints(
    allGuesses,
    round.target_row,
    round.target_col
  );

  if (clueGiverPoints > 0) {
    const { data: clueGiver } = await supabase()
      .from('players')
      .select('score')
      .eq('id', round.clue_giver_id)
      .single();

    if (clueGiver) {
      await supabase()
        .from('players')
        .update({ score: clueGiver.score + clueGiverPoints })
        .eq('id', round.clue_giver_id);
    }
  }

  // Advance round phase to 'scoring'
  const { error: phaseError } = await supabase()
    .from('rounds')
    .update({ phase: 'scoring' })
    .eq('id', roundId);

  if (phaseError) {
    throw new Error(`Failed to advance to scoring phase: ${phaseError.message}`);
  }
}

// ─── Skip second clue (go directly to scoring) ─────────────────────

export async function skipToScoring(roundId: string): Promise<void> {
  await calculateAndSaveScores(roundId);
}

// ─── Phase advancement ──────────────────────────────────────────────

export async function advanceToNextPhase(
  roundId: string,
  currentPhase: string
): Promise<void> {
  // Fetch the round to get room info
  const { data: round, error: roundError } = await supabase()
    .from('rounds')
    .select('*')
    .eq('id', roundId)
    .single();

  if (roundError || !round) {
    throw new Error('Failed to fetch round for phase advancement.');
  }

  if (currentPhase === 'scoring') {
    // Move from scoring to complete
    const { error } = await supabase()
      .from('rounds')
      .update({ phase: 'complete' })
      .eq('id', roundId);

    if (error) {
      throw new Error(`Failed to complete round: ${error.message}`);
    }

    // Check if this was the last round
    const { data: room } = await supabase()
      .from('rooms')
      .select('*')
      .eq('id', round.room_id)
      .single();

    if (!room) {
      throw new Error('Failed to fetch room.');
    }

    if (round.round_number >= room.max_rounds) {
      // Game is finished
      const { error: finishError } = await supabase()
        .from('rooms')
        .update({
          status: 'finished',
          updated_at: new Date().toISOString(),
        })
        .eq('id', room.id);

      if (finishError) {
        throw new Error(`Failed to finish game: ${finishError.message}`);
      }
    } else {
      // Create next round
      const nextRoundNumber = round.round_number + 1;
      const players = await getRoomPlayers(room.id);

      // Next clue giver is the player whose turn_order matches (round_number - 1)
      // Since round_number is 1-indexed and turn_order is 0-indexed
      const nextClueGiverIndex =
        (nextRoundNumber - 1) % players.length;
      const nextClueGiver = players[nextClueGiverIndex];

      const options = generateColorOptions();
      const newRoundId = uuidv4();

      const { error: createError } = await supabase()
        .from('rounds')
        .insert({
          id: newRoundId,
          room_id: room.id,
          round_number: nextRoundNumber,
          clue_giver_id: nextClueGiver.id,
          target_row: null,
          target_col: null,
          target_color: null,
          color_options: JSON.stringify(options),
          clue_one_word: null,
          clue_two_word: null,
          phase: 'picking',
          created_at: new Date().toISOString(),
        });

      if (createError) {
        throw new Error(
          `Failed to create next round: ${createError.message}`
        );
      }

      // Update room's current_round
      const { error: updateError } = await supabase()
        .from('rooms')
        .update({
          current_round: nextRoundNumber,
          updated_at: new Date().toISOString(),
        })
        .eq('id', room.id);

      if (updateError) {
        throw new Error(
          `Failed to update room round: ${updateError.message}`
        );
      }
    }
  }
}
