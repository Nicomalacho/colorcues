'use client';

import React, { useCallback, useMemo, useRef } from 'react';
import { GRID_ROWS, GRID_COLS } from '@/lib/colors';

// ---------- Types ----------

interface CellCoord {
  row: number;
  col: number;
}

interface GuessMark {
  row: number;
  col: number;
  playerNickname: string;
  color: string;
}

interface ScoringZones {
  inner: CellCoord[];
  outer: CellCoord[];
}

interface ColorGridProps {
  colors: string[][];
  onCellClick?: (row: number, col: number) => void;
  selectedCell?: CellCoord | null;
  targetCell?: CellCoord | null;
  guesses?: GuessMark[];
  disabled?: boolean;
  showTarget?: boolean;
  scoringZones?: ScoringZones | null;
}

// ---------- Helpers: O(1) lookups ----------

function coordKey(row: number, col: number): string {
  return `${row},${col}`;
}

function buildCoordSet(coords: CellCoord[] | undefined): Set<string> {
  const set = new Set<string>();
  if (coords) {
    for (const c of coords) {
      set.add(coordKey(c.row, c.col));
    }
  }
  return set;
}

function buildGuessMap(guesses: GuessMark[] | undefined): Map<string, GuessMark[]> {
  const map = new Map<string, GuessMark[]>();
  if (guesses) {
    for (const g of guesses) {
      const key = coordKey(g.row, g.col);
      const arr = map.get(key);
      if (arr) {
        arr.push(g);
      } else {
        map.set(key, [g]);
      }
    }
  }
  return map;
}

// ---------- Memoised Cell ----------

interface CellProps {
  color: string;
  row: number;
  col: number;
  isSelected: boolean;
  isTarget: boolean;
  isInnerZone: boolean;
  isOuterZone: boolean;
  guessMarks: GuessMark[] | undefined;
  disabled: boolean;
  onClick: (row: number, col: number) => void;
}

const ColorCell = React.memo(function ColorCell({
  color,
  row,
  col,
  isSelected,
  isTarget,
  isInnerZone,
  isOuterZone,
  guessMarks,
  disabled,
  onClick,
}: CellProps) {
  const handleClick = useCallback(() => {
    if (!disabled) {
      onClick(row, col);
    }
  }, [disabled, onClick, row, col]);

  // Build class string
  let className = 'color-cell';
  if (isSelected) className += ' selected';
  if (isTarget) className += ' target';

  return (
    <div
      className={className}
      style={{
        backgroundColor: color,
        // Override the 44px minimum from globals.css so the grid stays compact
        minWidth: 'unset',
        minHeight: 'unset',
        width: 'var(--cell-size)',
        height: 'var(--cell-size)',
        cursor: disabled ? 'default' : 'pointer',
        position: 'relative',
        flexShrink: 0,
      }}
      onClick={handleClick}
      role="button"
      aria-label={`Color cell row ${row + 1}, column ${col + 1}`}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleClick();
        }
      }}
    >
      {/* Inner scoring zone overlay (3 pts) */}
      {isInnerZone && (
        <div
          className="absolute inset-0 pointer-events-none z-[2]"
          style={{
            borderRadius: 'inherit',
            backgroundColor: 'rgba(0, 200, 83, 0.35)',
            border: '1.5px solid rgba(0, 200, 83, 0.7)',
          }}
        >
          <span
            className="absolute inset-0 flex items-center justify-center text-white font-bold drop-shadow-md"
            style={{ fontSize: 'calc(var(--cell-size) * 0.4)' }}
          >
            3
          </span>
        </div>
      )}

      {/* Outer scoring zone overlay (1-2 pts) */}
      {isOuterZone && (
        <div
          className="absolute inset-0 pointer-events-none z-[2]"
          style={{
            borderRadius: 'inherit',
            backgroundColor: 'rgba(255, 214, 0, 0.3)',
            border: '1.5px solid rgba(255, 214, 0, 0.6)',
          }}
        >
          <span
            className="absolute inset-0 flex items-center justify-center text-white font-bold drop-shadow-md"
            style={{ fontSize: 'calc(var(--cell-size) * 0.35)' }}
          >
            1
          </span>
        </div>
      )}

      {/* Player guess markers */}
      {guessMarks && guessMarks.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center z-[3] pointer-events-none">
          {guessMarks.length === 1 ? (
            <GuessBadge guess={guessMarks[0]} />
          ) : (
            <div className="flex items-center justify-center gap-px flex-wrap">
              {guessMarks.slice(0, 4).map((g, i) => (
                <GuessBadge key={i} guess={g} small />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

// ---------- Guess badge ----------

const GuessBadge = React.memo(function GuessBadge({
  guess,
  small,
}: {
  guess: GuessMark;
  small?: boolean;
}) {
  const initial = guess.playerNickname.charAt(0).toUpperCase();
  const size = small ? 'calc(var(--cell-size) * 0.4)' : 'calc(var(--cell-size) * 0.6)';
  const fontSize = small
    ? 'calc(var(--cell-size) * 0.22)'
    : 'calc(var(--cell-size) * 0.32)';

  return (
    <div
      className="rounded-full flex items-center justify-center font-bold shadow-lg"
      style={{
        width: size,
        height: size,
        fontSize,
        backgroundColor: guess.color || 'rgba(255,255,255,0.9)',
        color: '#1a1a2e',
        border: '1.5px solid rgba(255,255,255,0.8)',
        lineHeight: 1,
      }}
      title={guess.playerNickname}
    >
      {initial}
    </div>
  );
});

// ---------- Main Grid ----------

function ColorGridInner({
  colors,
  onCellClick,
  selectedCell,
  targetCell,
  guesses,
  disabled = false,
  showTarget = false,
  scoringZones,
}: ColorGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  // Pre-compute O(1) lookup structures
  const innerSet = useMemo(
    () => buildCoordSet(scoringZones?.inner),
    [scoringZones],
  );
  const outerSet = useMemo(
    () => buildCoordSet(scoringZones?.outer),
    [scoringZones],
  );
  const guessMap = useMemo(() => buildGuessMap(guesses), [guesses]);

  const handleCellClick = useCallback(
    (row: number, col: number) => {
      onCellClick?.(row, col);
    },
    [onCellClick],
  );

  // Build rows of cells
  const rows = useMemo(() => {
    const result: React.ReactNode[] = [];
    const numRows = Math.min(colors.length, GRID_ROWS);

    for (let r = 0; r < numRows; r++) {
      const cells: React.ReactNode[] = [];
      const numCols = Math.min(colors[r].length, GRID_COLS);

      for (let c = 0; c < numCols; c++) {
        const key = coordKey(r, c);
        const isSelected =
          selectedCell != null &&
          selectedCell.row === r &&
          selectedCell.col === c;
        const isTarget =
          showTarget &&
          targetCell != null &&
          targetCell.row === r &&
          targetCell.col === c;
        const isInner = innerSet.has(key);
        const isOuter = outerSet.has(key) && !isInner; // outer only when not inner

        cells.push(
          <ColorCell
            key={key}
            color={colors[r][c]}
            row={r}
            col={c}
            isSelected={isSelected}
            isTarget={isTarget}
            isInnerZone={isInner}
            isOuterZone={isOuter}
            guessMarks={guessMap.get(key)}
            disabled={disabled}
            onClick={handleCellClick}
          />,
        );
      }

      result.push(
        <div key={r} className="flex" style={{ gap: 'var(--cell-gap)' }}>
          {cells}
        </div>,
      );
    }

    return result;
  }, [
    colors,
    selectedCell,
    targetCell,
    showTarget,
    innerSet,
    outerSet,
    guessMap,
    disabled,
    handleCellClick,
  ]);

  return (
    <div ref={containerRef} className="relative w-full select-none">
      {/*
        Responsive cell size via scoped CSS custom properties.
        --cell-size: 28px on mobile, 36px on tablet, 40px on large desktop.
      */}
      <style>{`
        .color-grid-scroll {
          --cell-size: 28px;
          --cell-gap: 1px;
        }
        @media (min-width: 768px) {
          .color-grid-scroll {
            --cell-size: 36px;
          }
        }
        @media (min-width: 1280px) {
          .color-grid-scroll {
            --cell-size: 40px;
          }
        }
      `}</style>

      <div
        className="color-grid-scroll overflow-x-auto overflow-y-hidden pb-2"
        style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}
      >
        <div
          className="inline-flex flex-col"
          style={{ gap: 'var(--cell-gap)', padding: '4px' }}
        >
          {rows}
        </div>
      </div>

      {/* Fade hint on the right edge for mobile horizontal scroll */}
      <div className="absolute right-0 top-0 bottom-2 w-8 pointer-events-none bg-gradient-to-l from-[var(--game-bg)] to-transparent md:hidden z-10" />
    </div>
  );
}

// Wrap the entire grid in React.memo for top-level memoisation
const ColorGrid = React.memo(ColorGridInner);
ColorGrid.displayName = 'ColorGrid';

export default ColorGrid;
export type { ColorGridProps, CellCoord, GuessMark, ScoringZones };
