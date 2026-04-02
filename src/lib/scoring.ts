import { Guess } from './types';

/**
 * Calculate Manhattan distance between target and guess coordinates.
 */
export function calculateDistance(
  targetRow: number,
  targetCol: number,
  guessRow: number,
  guessCol: number
): number {
  return Math.abs(targetRow - guessRow) + Math.abs(targetCol - guessCol);
}

/**
 * Calculate points earned by a guesser based on Manhattan distance.
 * - 3 points if exact match (distance = 0)
 * - 2 points if distance <= 2
 * - 1 point if distance <= 3
 * - 0 points otherwise
 */
export function calculateGuessPoints(distance: number): number {
  if (distance === 0) return 3;
  if (distance <= 2) return 2;
  if (distance <= 3) return 1;
  return 0;
}

/**
 * Calculate points earned by the clue giver based on all guesses.
 * - 2 points for each guesser within distance 2
 * - 1 point for each guesser within distance 3
 * - 0 points for guessers further away
 */
export function calculateClueGiverPoints(
  guesses: Guess[],
  targetRow: number,
  targetCol: number
): number {
  let total = 0;

  for (const guess of guesses) {
    const distance = calculateDistance(targetRow, targetCol, guess.guess_row, guess.guess_col);
    if (distance <= 2) {
      total += 2;
    } else if (distance <= 3) {
      total += 1;
    }
  }

  return total;
}
