'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Room, Player, Round, Guess, RoundPhase } from '@/lib/types';
import { containsBannedWord, COLORS, isWithinZone, GRID_ROWS, GRID_COLS } from '@/lib/colors';
import {
  submitClue,
  submitGuess,
  calculateAndSaveScores,
  advanceToNextPhase,
  pickTargetColor,
  skipToScoring,
} from '@/lib/game-actions';
import { calculateClueGiverPoints } from '@/lib/scoring';
import ColorGrid from '@/components/ColorGrid';
import type { GuessMark, CellCoord, ScoringZones } from '@/components/ColorGrid';

// ─── Props ────────────────────────────────────────────────────────────

interface GameViewProps {
  room: Room;
  players: Player[];
  currentRound: Round | null;
  guesses: Guess[];
  myPlayer: Player | null;
  isMyTurn: boolean;
  refreshState: () => void;
}

// ─── Phase labels ─────────────────────────────────────────────────────

const PHASE_LABELS: Record<RoundPhase, string> = {
  picking: 'Pick a Color',
  clue1: 'First Clue',
  guess1: 'First Guess',
  clue2: 'Second Clue',
  guess2: 'Second Guess',
  scoring: 'Scoring',
  complete: 'Round Complete',
};

// ─── Player color palette for guess markers ───────────────────────────

const PLAYER_COLORS = [
  '#60a5fa', // blue
  '#f472b6', // pink
  '#34d399', // emerald
  '#fbbf24', // amber
  '#a78bfa', // violet
  '#fb923c', // orange
  '#22d3ee', // cyan
  '#f87171', // red
];

function getPlayerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}

// ─── Build scoring zones ──────────────────────────────────────────────

function buildScoringZones(targetRow: number, targetCol: number): ScoringZones {
  const inner: CellCoord[] = [];
  const outer: CellCoord[] = [];

  for (let r = 0; r < GRID_ROWS; r++) {
    for (let c = 0; c < GRID_COLS; c++) {
      if (r === targetRow && c === targetCol) continue;
      if (isWithinZone(targetRow, targetCol, r, c, 2)) {
        inner.push({ row: r, col: c });
      } else if (isWithinZone(targetRow, targetCol, r, c, 3)) {
        outer.push({ row: r, col: c });
      }
    }
  }

  return { inner, outer };
}

// ─── Component ────────────────────────────────────────────────────────

export default function GameView({
  room,
  players,
  currentRound,
  guesses,
  myPlayer,
  isMyTurn,
  refreshState,
}: GameViewProps) {
  // ── Local state ──────────────────────────────────────────────

  const [clueInput, setClueInput] = useState('');
  const [clueError, setClueError] = useState('');
  const [submittingClue, setSubmittingClue] = useState(false);

  const [selectedCell, setSelectedCell] = useState<CellCoord | null>(null);
  const [submittingGuess, setSubmittingGuess] = useState(false);
  const [hasGuessedThisPhase, setHasGuessedThisPhase] = useState(false);

  const [advancingPhase, setAdvancingPhase] = useState(false);
  const [pickingColor, setPickingColor] = useState(false);

  // ── Derived state ────────────────────────────────────────────

  const phase = currentRound?.phase ?? null;
  const isClueGiver = isMyTurn;
  const isGuesser = !isMyTurn && myPlayer !== null;

  // Parse color_options safely (JSONB should be auto-parsed, but handle string fallback)
  const colorOptions = useMemo(() => {
    if (!currentRound?.color_options) return null;
    if (typeof currentRound.color_options === 'string') {
      try {
        return JSON.parse(currentRound.color_options) as { row: number; col: number; color: string }[];
      } catch {
        return null;
      }
    }
    return currentRound.color_options;
  }, [currentRound?.color_options]);

  const clueGiver = useMemo(
    () => players.find((p) => p.id === currentRound?.clue_giver_id) ?? null,
    [players, currentRound]
  );

  const isHost = myPlayer !== null && room.host_player_id === myPlayer.id;

  // Player index map for colors
  const playerIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    players.forEach((p, i) => map.set(p.id, i));
    return map;
  }, [players]);

  const playerMap = useMemo(() => {
    const map = new Map<string, Player>();
    for (const p of players) map.set(p.id, p);
    return map;
  }, [players]);

  // Convert Guess[] to GuessMark[]
  const toGuessMarks = useCallback(
    (gs: Guess[]): GuessMark[] =>
      gs.map((g) => ({
        row: g.guess_row,
        col: g.guess_col,
        playerNickname: playerMap.get(g.player_id)?.nickname ?? '?',
        color: getPlayerColor(playerIndexMap.get(g.player_id) ?? 0),
      })),
    [playerMap, playerIndexMap]
  );

  // Guesses filtered by phase
  const guess1Guesses = useMemo(
    () => guesses.filter((g) => g.phase === 'guess1'),
    [guesses]
  );

  const guess2Guesses = useMemo(
    () => guesses.filter((g) => g.phase === 'guess2'),
    [guesses]
  );

  const currentPhaseGuessMarks = useMemo(() => {
    if (phase === 'guess1' || phase === 'clue2') return toGuessMarks(guess1Guesses);
    if (phase === 'guess2' || phase === 'scoring' || phase === 'complete')
      return toGuessMarks([...guess1Guesses, ...guess2Guesses]);
    return [];
  }, [phase, guess1Guesses, guess2Guesses, toGuessMarks]);

  // Number of guessers (players who are not the clue giver)
  const guesserCount = useMemo(
    () => players.filter((p) => p.id !== currentRound?.clue_giver_id).length,
    [players, currentRound]
  );

  // Whether all guessers have guessed in current guess phase
  const allGuessedInPhase = useMemo(() => {
    if (phase !== 'guess1' && phase !== 'guess2') return false;
    const phaseGuesses = phase === 'guess1' ? guess1Guesses : guess2Guesses;
    const uniqueGuessers = new Set(phaseGuesses.map((g) => g.player_id));
    return uniqueGuessers.size >= guesserCount;
  }, [phase, guess1Guesses, guess2Guesses, guesserCount]);

  // Whether I've already guessed this phase
  const myGuessThisPhase = useMemo(() => {
    if (!myPlayer || (phase !== 'guess1' && phase !== 'guess2')) return null;
    const phaseGuesses = phase === 'guess1' ? guess1Guesses : guess2Guesses;
    return phaseGuesses.find((g) => g.player_id === myPlayer.id) ?? null;
  }, [myPlayer, phase, guess1Guesses, guess2Guesses]);

  // Target cell for ColorGrid (only show when target has been picked)
  const targetCell = useMemo<CellCoord | null>(() => {
    if (!currentRound || currentRound.target_row === null || currentRound.target_col === null) return null;
    return { row: currentRound.target_row, col: currentRound.target_col };
  }, [currentRound]);

  // Scoring zones
  const scoringZones = useMemo<ScoringZones | null>(() => {
    if (!currentRound || currentRound.target_row === null || currentRound.target_col === null) return null;
    return buildScoringZones(currentRound.target_row, currentRound.target_col);
  }, [currentRound]);

  // Cells already taken by other guessers in the current guess phase
  const takenCells = useMemo(() => {
    if (phase !== 'guess1' && phase !== 'guess2') return new Set<string>();
    const phaseGuesses = phase === 'guess1' ? guess1Guesses : guess2Guesses;
    const set = new Set<string>();
    for (const g of phaseGuesses) {
      // Don't block your own previously guessed cell
      if (myPlayer && g.player_id === myPlayer.id) continue;
      set.add(`${g.guess_row},${g.guess_col}`);
    }
    return set;
  }, [phase, guess1Guesses, guess2Guesses, myPlayer]);

  // ── Reset local state on phase change ────────────────────────

  useEffect(() => {
    setClueInput('');
    setClueError('');
    setSubmittingClue(false);
    setSelectedCell(null);
    setSubmittingGuess(false);
    setHasGuessedThisPhase(false);
    setAdvancingPhase(false);
    setPickingColor(false);
  }, [phase, currentRound?.id]);

  // Track if already guessed when phase data loads
  useEffect(() => {
    if (myGuessThisPhase) {
      setHasGuessedThisPhase(true);
      setSelectedCell({
        row: myGuessThisPhase.guess_row,
        col: myGuessThisPhase.guess_col,
      });
    }
  }, [myGuessThisPhase]);

  // ── Auto-advance scoring phase after 8 seconds ──────────────

  useEffect(() => {
    if (phase !== 'scoring' || !isHost || !currentRound) return;
    const timer = setTimeout(() => {
      handleNextRound();
    }, 8000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isHost, currentRound?.id]);

  // ── Auto transition from complete ───────────────────────────

  useEffect(() => {
    if (phase !== 'complete') return;
    const timer = setTimeout(() => {
      refreshState();
    }, 1500);
    return () => clearTimeout(timer);
  }, [phase, refreshState]);

  // ── Handlers ─────────────────────────────────────────────────

  const handlePickColor = useCallback(
    async (row: number, col: number, color: string) => {
      if (!currentRound || pickingColor) return;
      setPickingColor(true);
      try {
        await pickTargetColor(currentRound.id, row, col, color);
      } catch (err) {
        console.error('Failed to pick target color:', err);
      } finally {
        setPickingColor(false);
      }
    },
    [currentRound, pickingColor]
  );

  const handleSubmitClue = useCallback(async () => {
    if (!currentRound) return;
    const trimmed = clueInput.trim();

    if (phase === 'clue1') {
      const words = trimmed.split(/\s+/);
      if (words.length !== 1 || trimmed.length === 0) {
        setClueError('Clue must be exactly one word.');
        return;
      }
      if (containsBannedWord(trimmed)) {
        setClueError('That word is a color name and cannot be used!');
        return;
      }
    } else if (phase === 'clue2') {
      const words = trimmed.split(/\s+/);
      if (words.length !== 2) {
        setClueError('Second clue must be exactly two words.');
        return;
      }
      if (containsBannedWord(trimmed)) {
        setClueError('Your clue contains a banned color name!');
        return;
      }
    }

    setClueError('');
    setSubmittingClue(true);

    try {
      await submitClue(
        currentRound.id,
        trimmed,
        phase as 'clue1' | 'clue2'
      );
    } catch (err) {
      setClueError(err instanceof Error ? err.message : 'Failed to submit clue.');
    } finally {
      setSubmittingClue(false);
    }
  }, [clueInput, currentRound, phase]);

  const handleCellSelect = useCallback(
    (row: number, col: number) => {
      if (hasGuessedThisPhase) return;
      // Prevent selecting a cell already taken by another guesser
      if (takenCells.has(`${row},${col}`)) return;
      setSelectedCell({ row, col });
    },
    [hasGuessedThisPhase, takenCells]
  );

  const handleSubmitGuess = useCallback(async () => {
    if (!currentRound || !myPlayer || !selectedCell) return;

    setSubmittingGuess(true);
    try {
      await submitGuess(
        currentRound.id,
        myPlayer.id,
        selectedCell.row,
        selectedCell.col,
        phase as 'guess1' | 'guess2'
      );
      setHasGuessedThisPhase(true);
    } catch (err) {
      console.error('Failed to submit guess:', err);
    } finally {
      setSubmittingGuess(false);
    }
  }, [currentRound, myPlayer, selectedCell, phase]);

  const handleAdvanceToClue2 = useCallback(async () => {
    if (!currentRound) return;
    setAdvancingPhase(true);
    try {
      const { getSupabase } = await import('@/lib/supabase');
      await getSupabase()
        .from('rounds')
        .update({ phase: 'clue2' })
        .eq('id', currentRound.id);
    } catch (err) {
      console.error('Failed to advance phase:', err);
    } finally {
      setAdvancingPhase(false);
    }
  }, [currentRound]);

  const handleSkipToScoring = useCallback(async () => {
    if (!currentRound) return;
    setAdvancingPhase(true);
    try {
      await skipToScoring(currentRound.id);
    } catch (err) {
      console.error('Failed to skip to scoring:', err);
    } finally {
      setAdvancingPhase(false);
    }
  }, [currentRound]);

  const handleCalculateScores = useCallback(async () => {
    if (!currentRound) return;
    setAdvancingPhase(true);
    try {
      await calculateAndSaveScores(currentRound.id);
    } catch (err) {
      console.error('Failed to calculate scores:', err);
    } finally {
      setAdvancingPhase(false);
    }
  }, [currentRound]);

  const handleNextRound = useCallback(async () => {
    if (!currentRound) return;
    setAdvancingPhase(true);
    try {
      await advanceToNextPhase(currentRound.id, 'scoring');
    } catch (err) {
      console.error('Failed to advance to next round:', err);
    } finally {
      setAdvancingPhase(false);
    }
  }, [currentRound]);

  // Build guess marks that also show taken cells for guessers (must be before early return)
  const takenCellMarks: GuessMark[] = useMemo(() => {
    if (phase !== 'guess1' && phase !== 'guess2') return [];
    const phaseGuesses = phase === 'guess1' ? guess1Guesses : guess2Guesses;
    return phaseGuesses.map((g) => ({
      row: g.guess_row,
      col: g.guess_col,
      playerNickname: playerMap.get(g.player_id)?.nickname ?? '?',
      color: getPlayerColor(playerIndexMap.get(g.player_id) ?? 0),
    }));
  }, [phase, guess1Guesses, guess2Guesses, playerMap, playerIndexMap]);

  // ── Guard: no round yet ──────────────────────────────────────

  if (!currentRound) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-zinc-400">
        <p className="text-lg">Waiting for the round to start...</p>
      </div>
    );
  }

  // ── Scoring data ─────────────────────────────────────────────

  const roundPoints: { playerId: string; points: number }[] = [];
  if (phase === 'scoring' || phase === 'complete') {
    for (const g of guesses) {
      const existing = roundPoints.find((r) => r.playerId === g.player_id);
      if (existing) {
        existing.points += g.points_earned;
      } else {
        roundPoints.push({ playerId: g.player_id, points: g.points_earned });
      }
    }
    if (currentRound.target_row !== null && currentRound.target_col !== null) {
      const cgPoints = calculateClueGiverPoints(
        guesses,
        currentRound.target_row,
        currentRound.target_col
      );
      const existingCg = roundPoints.find(
        (r) => r.playerId === currentRound.clue_giver_id
      );
      if (existingCg) {
        existingCg.points += cgPoints;
      } else {
        roundPoints.push({
          playerId: currentRound.clue_giver_id,
          points: cgPoints,
        });
      }
    }
  }

  // ──────────────────────────────────────────────────────────────
  // RENDER
  // ──────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full min-h-0 bg-zinc-950 text-white">
      {/* ── Header ──────────────────────────────────────────────── */}
      <header className="flex-shrink-0 px-3 pt-3 pb-2 space-y-2">
        {/* Round & phase */}
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-zinc-300">
            Round {currentRound.round_number} of {room.max_rounds}
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-600 text-white font-medium">
            {PHASE_LABELS[currentRound.phase]}
          </span>
        </div>

        {/* Player scores bar */}
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1 scrollbar-none">
          {players.map((p) => {
            const isCg = p.id === currentRound.clue_giver_id;
            const isMe = p.id === myPlayer?.id;
            return (
              <div
                key={p.id}
                className={`
                  flex-shrink-0 flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium
                  ${isCg ? 'bg-amber-600/80 text-white' : 'bg-zinc-800 text-zinc-300'}
                  ${isMe ? 'ring-1 ring-cyan-400' : ''}
                `}
              >
                <span className="truncate max-w-[72px]">{p.nickname}</span>
                <span className="font-bold">{p.score}</span>
                {isCg && <span className="text-[10px]">🎨</span>}
              </div>
            );
          })}
        </div>
      </header>

      {/* ── Main content area ───────────────────────────────────── */}
      <main className="flex-1 min-h-0 overflow-y-auto px-3 pb-2">

        {/* ── PICKING PHASE ──────────────────────────────────────── */}
        {phase === 'picking' && (
          <>
            {isClueGiver ? (
              <div className="flex flex-col items-center gap-5 py-6">
                <div className="text-center space-y-1">
                  <div className="text-lg font-semibold text-white">
                    Pick your target color
                  </div>
                  <div className="text-sm text-zinc-400">
                    Choose one of these colors to describe
                  </div>
                </div>

                <div className="flex items-center justify-center gap-4">
                  {colorOptions?.map((opt, idx) => (
                    <button
                      key={idx}
                      onClick={() => handlePickColor(opt.row, opt.col, opt.color)}
                      disabled={pickingColor}
                      className="group relative rounded-2xl transition-all duration-200
                        active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed
                        hover:scale-105 focus:outline-none focus:ring-2 focus:ring-white/50"
                      style={{ width: 80, height: 80 }}
                    >
                      <div
                        className="w-full h-full rounded-2xl shadow-lg ring-1 ring-white/20
                          group-hover:ring-2 group-hover:ring-white/60 transition-all"
                        style={{ backgroundColor: opt.color }}
                      />
                      <div className="absolute inset-0 rounded-2xl bg-white/0 group-hover:bg-white/10 transition-colors" />
                    </button>
                  ))}
                </div>

                {pickingColor && (
                  <div className="text-sm text-zinc-500 animate-pulse">
                    Selecting...
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-4 py-16">
                <div className="w-16 h-16 rounded-full animate-pulse bg-zinc-800" />
                <p className="text-zinc-400 text-center text-lg">
                  Waiting for{' '}
                  <strong className="text-white">
                    {clueGiver?.nickname ?? 'clue giver'}
                  </strong>{' '}
                  to pick a color...
                </p>
              </div>
            )}
          </>
        )}

        {/* ── CLUE 1 PHASE ─────────────────────────────────────── */}
        {phase === 'clue1' && (
          <>
            {isClueGiver ? (
              <div className="flex flex-col gap-3">
                <div className="text-center text-sm text-zinc-400">
                  You are the clue giver! Describe the ★ color with{' '}
                  <strong className="text-white">one word</strong>.
                </div>
                <ColorGrid
                  colors={COLORS}
                  targetCell={targetCell}
                  showTarget
                  disabled
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-4 py-12">
                <div className="w-16 h-16 rounded-full animate-pulse bg-zinc-800" />
                <p className="text-zinc-400 text-center text-lg">
                  Waiting for{' '}
                  <strong className="text-white">
                    {clueGiver?.nickname ?? 'clue giver'}
                  </strong>{' '}
                  to give their first clue...
                </p>
              </div>
            )}
          </>
        )}

        {/* ── GUESS 1 PHASE ────────────────────────────────────── */}
        {phase === 'guess1' && (
          <>
            {/* Show clue prominently */}
            <div className="text-center py-3">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">
                Clue
              </span>
              <div className="text-3xl font-bold text-amber-400 mt-1">
                &ldquo;{currentRound.clue_one_word}&rdquo;
              </div>
            </div>

            {isClueGiver ? (
              <div className="flex flex-col gap-3">
                <div className="text-center text-sm text-zinc-400">
                  Waiting for guesses... ({guess1Guesses.length}/{guesserCount})
                </div>
                <ColorGrid
                  colors={COLORS}
                  targetCell={targetCell}
                  showTarget
                  guesses={toGuessMarks(guess1Guesses)}
                  disabled
                />
                <div className="flex gap-2 mt-2">
                  <button
                    onClick={handleAdvanceToClue2}
                    disabled={advancingPhase}
                    className="flex-1 py-3 rounded-xl bg-indigo-600 text-white font-semibold text-base
                      active:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {advancingPhase ? 'Advancing...' : 'Give 2nd Clue'}
                  </button>
                  <button
                    onClick={handleSkipToScoring}
                    disabled={advancingPhase}
                    className="flex-1 py-3 rounded-xl bg-zinc-700 text-white font-semibold text-base
                      active:bg-zinc-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {advancingPhase ? '...' : 'Skip to Scoring'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {hasGuessedThisPhase ? (
                  <div className="text-center text-sm text-emerald-400 font-medium py-2">
                    ✓ You guessed! Waiting for others...
                  </div>
                ) : (
                  <div className="text-center text-sm text-zinc-400">
                    Tap a color to make your guess
                  </div>
                )}
                <ColorGrid
                  colors={COLORS}
                  onCellClick={hasGuessedThisPhase ? undefined : handleCellSelect}
                  selectedCell={selectedCell}
                  guesses={hasGuessedThisPhase ? takenCellMarks : takenCellMarks}
                  disabled={hasGuessedThisPhase}
                />
              </div>
            )}
          </>
        )}

        {/* ── CLUE 2 PHASE ─────────────────────────────────────── */}
        {phase === 'clue2' && (
          <>
            {/* Show first clue */}
            <div className="text-center py-2">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">
                First Clue
              </span>
              <div className="text-xl font-bold text-amber-400 mt-0.5">
                &ldquo;{currentRound.clue_one_word}&rdquo;
              </div>
            </div>

            {isClueGiver ? (
              <div className="flex flex-col gap-3">
                <div className="text-center text-sm text-zinc-400">
                  Now give a{' '}
                  <strong className="text-white">two-word</strong> clue to help
                  them get closer!
                </div>
                <ColorGrid
                  colors={COLORS}
                  targetCell={targetCell}
                  showTarget
                  guesses={toGuessMarks(guess1Guesses)}
                  disabled
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-4 py-12">
                <div className="w-16 h-16 rounded-full animate-pulse bg-zinc-800" />
                <p className="text-zinc-400 text-center text-lg">
                  Waiting for{' '}
                  <strong className="text-white">
                    {clueGiver?.nickname ?? 'clue giver'}
                  </strong>{' '}
                  to give their second clue...
                </p>
              </div>
            )}
          </>
        )}

        {/* ── GUESS 2 PHASE ────────────────────────────────────── */}
        {phase === 'guess2' && (
          <>
            {/* Show both clues */}
            <div className="flex items-center justify-center gap-4 py-3">
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider">
                  Clue 1
                </span>
                <div className="text-lg font-bold text-amber-400">
                  &ldquo;{currentRound.clue_one_word}&rdquo;
                </div>
              </div>
              <div className="text-zinc-600">+</div>
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 uppercase tracking-wider">
                  Clue 2
                </span>
                <div className="text-lg font-bold text-emerald-400">
                  &ldquo;{currentRound.clue_two_word}&rdquo;
                </div>
              </div>
            </div>

            {isClueGiver ? (
              <div className="flex flex-col gap-3">
                <div className="text-center text-sm text-zinc-400">
                  Waiting for final guesses... ({guess2Guesses.length}/
                  {guesserCount})
                </div>
                <ColorGrid
                  colors={COLORS}
                  targetCell={targetCell}
                  showTarget
                  guesses={currentPhaseGuessMarks}
                  disabled
                />
                <button
                  onClick={handleCalculateScores}
                  disabled={advancingPhase}
                  className="mt-2 w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold text-base
                    active:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {advancingPhase
                    ? 'Calculating...'
                    : allGuessedInPhase
                    ? 'All guessed — Show Scores'
                    : 'End guessing & Score'}
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {hasGuessedThisPhase ? (
                  <div className="text-center text-sm text-emerald-400 font-medium py-2">
                    ✓ You guessed! Waiting for others...
                  </div>
                ) : (
                  <div className="text-center text-sm text-zinc-400">
                    Adjust your guess with the second clue!
                  </div>
                )}
                <ColorGrid
                  colors={COLORS}
                  onCellClick={hasGuessedThisPhase ? undefined : handleCellSelect}
                  selectedCell={selectedCell}
                  guesses={
                    hasGuessedThisPhase
                      ? currentPhaseGuessMarks
                      : [...toGuessMarks(guess1Guesses), ...takenCellMarks]
                  }
                  disabled={hasGuessedThisPhase}
                />
              </div>
            )}
          </>
        )}

        {/* ── SCORING PHASE ────────────────────────────────────── */}
        {phase === 'scoring' && (
          <div className="flex flex-col gap-4">
            {/* Reveal target */}
            <div className="text-center py-2">
              <span className="text-xs text-zinc-500 uppercase tracking-wider">
                The target color was
              </span>
              <div className="flex items-center justify-center gap-3 mt-2">
                <div
                  className="w-12 h-12 rounded-lg ring-2 ring-white"
                  style={{ backgroundColor: currentRound.target_color ?? '#000' }}
                />
                <span className="text-sm text-zinc-400 font-mono">
                  {currentRound.target_color}
                </span>
              </div>
            </div>

            {/* Show both clues */}
            <div className="flex items-center justify-center gap-4">
              <div className="text-center">
                <span className="text-[10px] text-zinc-500 uppercase">
                  Clue 1
                </span>
                <div className="text-sm font-bold text-amber-400">
                  &ldquo;{currentRound.clue_one_word}&rdquo;
                </div>
              </div>
              {currentRound.clue_two_word && (
                <>
                  <div className="text-zinc-600">+</div>
                  <div className="text-center">
                    <span className="text-[10px] text-zinc-500 uppercase">
                      Clue 2
                    </span>
                    <div className="text-sm font-bold text-emerald-400">
                      &ldquo;{currentRound.clue_two_word}&rdquo;
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Grid with scoring zones - target revealed to everyone */}
            <ColorGrid
              colors={COLORS}
              targetCell={targetCell}
              showTarget
              scoringZones={scoringZones}
              guesses={currentPhaseGuessMarks}
              disabled
            />

            {/* Points earned this round */}
            <div className="space-y-1.5">
              <h3 className="text-xs text-zinc-500 uppercase tracking-wider text-center">
                Points this round
              </h3>
              <div className="flex flex-wrap justify-center gap-2">
                {players.map((p) => {
                  const earned =
                    roundPoints.find((r) => r.playerId === p.id)?.points ?? 0;
                  const isCg = p.id === currentRound.clue_giver_id;
                  return (
                    <div
                      key={p.id}
                      className={`
                        flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm
                        ${
                          earned > 0
                            ? 'bg-emerald-900/50 text-emerald-300'
                            : 'bg-zinc-800 text-zinc-500'
                        }
                      `}
                    >
                      <span className="font-medium">{p.nickname}</span>
                      {isCg && <span className="text-[10px]">🎨</span>}
                      <span className="font-bold">
                        {earned > 0 ? `+${earned}` : '+0'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Next round button (host only) */}
            {isHost && (
              <button
                onClick={handleNextRound}
                disabled={advancingPhase}
                className="w-full py-3 rounded-xl bg-indigo-600 text-white font-semibold text-base
                  active:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {advancingPhase
                  ? 'Loading...'
                  : currentRound.round_number >= room.max_rounds
                  ? 'Finish Game'
                  : 'Next Round'}
              </button>
            )}
            {!isHost && (
              <p className="text-xs text-zinc-600 text-center">
                Next round starts automatically...
              </p>
            )}
          </div>
        )}

        {/* ── COMPLETE PHASE ───────────────────────────────────── */}
        {phase === 'complete' && (
          <div className="flex flex-col items-center justify-center gap-4 py-16">
            <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin" />
            <p className="text-zinc-400 text-sm">
              {currentRound.round_number >= room.max_rounds
                ? 'Game finished! Loading results...'
                : 'Starting next round...'}
            </p>
          </div>
        )}
      </main>

      {/* ── Bottom bar: Clue input ──────────────────────────────── */}
      {((phase === 'clue1' && isClueGiver) ||
        (phase === 'clue2' && isClueGiver)) && (
        <div className="flex-shrink-0 border-t border-zinc-800 bg-zinc-900 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {clueError && (
            <p className="text-xs text-red-400 mb-2 text-center">{clueError}</p>
          )}
          <div className="flex gap-2">
            <input
              type="text"
              value={clueInput}
              onChange={(e) => {
                setClueInput(e.target.value);
                setClueError('');
              }}
              placeholder={
                phase === 'clue1'
                  ? 'Enter one-word clue...'
                  : 'Enter two-word clue...'
              }
              autoFocus
              className="flex-1 px-4 py-3 rounded-xl bg-zinc-800 text-white text-base
                placeholder-zinc-500 border border-zinc-700 focus:border-indigo-500
                focus:outline-none transition-colors"
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSubmitClue();
              }}
            />
            <button
              onClick={handleSubmitClue}
              disabled={submittingClue || clueInput.trim().length === 0}
              className="px-5 py-3 rounded-xl bg-amber-600 text-white font-semibold text-base
                active:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              {submittingClue ? '...' : 'Send'}
            </button>
          </div>
        </div>
      )}

      {/* ── Bottom bar: Guess submit ────────────────────────────── */}
      {((phase === 'guess1' && isGuesser && !hasGuessedThisPhase) ||
        (phase === 'guess2' && isGuesser && !hasGuessedThisPhase)) && (
        <div className="flex-shrink-0 border-t border-zinc-800 bg-zinc-900 px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-3">
            {selectedCell ? (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg ring-1 ring-white/30 flex-shrink-0"
                  style={{
                    backgroundColor:
                      COLORS[selectedCell.row]?.[selectedCell.col] ?? '#000',
                  }}
                />
                <span className="text-sm text-zinc-400 truncate">
                  Selected ({selectedCell.row}, {selectedCell.col})
                </span>
              </div>
            ) : (
              <span className="flex-1 text-sm text-zinc-500">
                Tap a color above to select
              </span>
            )}
            <button
              onClick={handleSubmitGuess}
              disabled={submittingGuess || !selectedCell}
              className="px-5 py-3 rounded-xl bg-emerald-600 text-white font-semibold text-base
                active:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex-shrink-0"
            >
              {submittingGuess ? '...' : 'Lock In'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
