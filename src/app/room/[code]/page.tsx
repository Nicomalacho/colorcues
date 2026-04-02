'use client';

import { use, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGame } from '@/hooks/useGame';
import { startGame } from '@/lib/game-actions';
import GameView from '@/components/GameView';

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const router = useRouter();
  const {
    room,
    players,
    currentRound,
    guesses,
    myPlayer,
    loading,
    error,
    isMyTurn,
    isHost,
    refreshState,
  } = useGame(code);

  const [copied, setCopied] = useState(false);
  const [startingGame, setStartingGame] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code.toUpperCase());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback: do nothing
    }
  }

  async function handleStartGame() {
    if (!room) return;
    setStartError(null);
    setStartingGame(true);
    try {
      await startGame(room.id);
    } catch (e) {
      setStartError(e instanceof Error ? e.message : 'Failed to start game');
      setStartingGame(false);
    }
  }

  // ── Loading state ──────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center">
        <div className="text-center animate-fade-in">
          <div className="text-4xl mb-4 animate-pulse-glow inline-block">🎨</div>
          <p className="text-game-muted">Loading room...</p>
        </div>
      </div>
    );
  }

  // ── Error / Room not found ─────────────────────────────────────
  if (error || !room) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-6">
        <div className="text-center animate-fade-in game-card p-8 max-w-sm w-full">
          <div className="text-4xl mb-4">😕</div>
          <h2 className="text-xl font-bold text-game-text mb-2">Room Not Found</h2>
          <p className="text-game-muted mb-6 text-sm">
            {error || 'This room doesn\'t exist or has been closed.'}
          </p>
          <button
            className="btn-primary w-full"
            onClick={() => router.push('/')}
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── LOBBY ──────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-6 py-12">
        <div className="animate-slide-up w-full max-w-sm">
          {/* Room code */}
          <div className="text-center mb-8">
            <p className="text-game-muted text-sm uppercase tracking-wider mb-2 font-medium">
              Room Code
            </p>
            <button
              onClick={handleCopy}
              className="inline-block bg-game-surface px-6 py-3 rounded-2xl border border-white/10 transition-all hover:border-game-accent active:scale-95"
            >
              <span className="text-4xl font-mono font-extrabold tracking-[0.3em] game-gradient-text">
                {code.toUpperCase()}
              </span>
              <p className="text-xs text-game-muted mt-1">
                {copied ? '✓ Copied!' : 'Tap to copy'}
              </p>
            </button>
          </div>

          {/* Player list */}
          <div className="game-card p-5 mb-6">
            <h3 className="text-sm font-bold text-game-muted uppercase tracking-wider mb-3">
              Players ({players.length})
            </h3>
            <div className="space-y-2">
              {players.map((player) => (
                <div
                  key={player.id}
                  className="flex items-center justify-between py-2 px-3 rounded-xl bg-game-bg/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-game-text font-medium">
                      {player.nickname}
                    </span>
                    {player.id === myPlayer?.id && (
                      <span className="text-xs text-game-accent">(you)</span>
                    )}
                  </div>
                  {player.id === room.host_player_id && (
                    <span className="text-xs bg-game-accent/20 text-game-accent px-2 py-0.5 rounded-full font-medium">
                      Host
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Start / Waiting */}
          {startError && (
            <p className="text-red-400 text-sm text-center mb-3">{startError}</p>
          )}

          {isHost ? (
            <button
              className="btn-primary w-full text-lg py-4"
              disabled={players.length < 2 || startingGame}
              onClick={handleStartGame}
            >
              {startingGame
                ? 'Starting...'
                : players.length < 2
                ? 'Need 2+ players to start'
                : '🚀 Start Game'}
            </button>
          ) : (
            <div className="text-center py-4">
              <p className="text-game-muted animate-pulse">
                Waiting for host to start the game...
              </p>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── PLAYING ────────────────────────────────────────────────────
  if (room.status === 'playing') {
    return (
      <GameView
        room={room}
        players={players}
        currentRound={currentRound}
        guesses={guesses}
        myPlayer={myPlayer}
        isMyTurn={isMyTurn}
        refreshState={refreshState}
      />
    );
  }

  // ── FINISHED ───────────────────────────────────────────────────
  if (room.status === 'finished') {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const medals = ['🥇', '🥈', '🥉'];

    return (
      <div className="min-h-dvh flex flex-col items-center justify-center px-6 py-12">
        <div className="animate-slide-up w-full max-w-sm text-center">
          <h1 className="text-3xl font-extrabold game-gradient-text mb-2">
            Game Over!
          </h1>
          <p className="text-game-muted mb-8">Final Standings</p>

          {/* Podium */}
          <div className="game-card p-5 mb-8">
            <div className="space-y-3">
              {sorted.map((player, index) => (
                <div
                  key={player.id}
                  className={`flex items-center justify-between py-3 px-4 rounded-xl transition-all ${
                    index === 0
                      ? 'bg-yellow-500/10 border border-yellow-500/30'
                      : index === 1
                      ? 'bg-gray-300/10 border border-gray-300/20'
                      : index === 2
                      ? 'bg-orange-700/10 border border-orange-700/20'
                      : 'bg-game-bg/50'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xl w-8">
                      {index < 3 ? medals[index] : `${index + 1}.`}
                    </span>
                    <span className="font-semibold text-game-text">
                      {player.nickname}
                    </span>
                    {player.id === myPlayer?.id && (
                      <span className="text-xs text-game-accent">(you)</span>
                    )}
                  </div>
                  <span className="font-bold text-lg game-gradient-text">
                    {player.score}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <button
            className="btn-primary w-full text-lg py-4"
            onClick={() => router.push('/')}
          >
            🏠 Back to Home
          </button>
        </div>
      </div>
    );
  }

  // Fallback
  return null;
}
