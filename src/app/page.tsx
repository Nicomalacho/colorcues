'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createRoom, joinRoom } from '@/lib/game-actions';

type Mode = null | 'create' | 'join';

export default function Home() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>(null);
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    if (!nickname.trim()) {
      setError('Please enter a nickname');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { room } = await createRoom(nickname.trim());
      router.push(`/room/${room.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create room');
      setLoading(false);
    }
  }

  async function handleJoin() {
    if (!nickname.trim()) {
      setError('Please enter a nickname');
      return;
    }
    if (!roomCode.trim()) {
      setError('Please enter a room code');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const { room } = await joinRoom(roomCode.trim(), nickname.trim());
      router.push(`/room/${room.code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to join room');
      setLoading(false);
    }
  }

  function handleBack() {
    setMode(null);
    setError(null);
    setNickname('');
    setRoomCode('');
  }

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-6 py-12">
      {/* Hero */}
      <div className="animate-slide-up text-center mb-10">
        <h1 className="text-5xl sm:text-6xl font-extrabold game-gradient-text mb-3 tracking-tight">
          ColorCues
        </h1>
        <p className="text-game-muted text-lg">A multiplayer color guessing game</p>
      </div>

      {/* Action area */}
      <div
        className="animate-slide-up w-full max-w-sm"
        style={{ animationDelay: '0.1s', opacity: 0 }}
      >
        {mode === null && (
          <div className="flex flex-col gap-4">
            <button
              className="btn-primary w-full text-lg py-4"
              onClick={() => setMode('create')}
            >
              🎨 Create Room
            </button>
            <button
              className="btn-secondary w-full text-lg py-4"
              onClick={() => setMode('join')}
            >
              🚪 Join Room
            </button>
          </div>
        )}

        {mode === 'create' && (
          <div className="game-card p-6 animate-fade-in">
            <h2 className="text-xl font-bold text-game-text mb-4">Create a Room</h2>
            <input
              type="text"
              placeholder="Your nickname"
              maxLength={16}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreate()}
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-game-bg border border-white/10 text-game-text placeholder:text-game-muted focus:outline-none focus:border-game-accent transition-colors mb-4"
            />
            {error && (
              <p className="text-red-400 text-sm mb-3">{error}</p>
            )}
            <div className="flex gap-3">
              <button
                className="btn-secondary flex-1"
                onClick={handleBack}
                disabled={loading}
              >
                Back
              </button>
              <button
                className="btn-primary flex-1"
                onClick={handleCreate}
                disabled={loading}
              >
                {loading ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        )}

        {mode === 'join' && (
          <div className="game-card p-6 animate-fade-in">
            <h2 className="text-xl font-bold text-game-text mb-4">Join a Room</h2>
            <input
              type="text"
              placeholder="Room code (e.g. ABCD)"
              maxLength={4}
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-game-bg border border-white/10 text-game-text placeholder:text-game-muted focus:outline-none focus:border-game-accent transition-colors mb-3 uppercase tracking-widest text-center font-mono text-xl"
            />
            <input
              type="text"
              placeholder="Your nickname"
              maxLength={16}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
              className="w-full px-4 py-3 rounded-xl bg-game-bg border border-white/10 text-game-text placeholder:text-game-muted focus:outline-none focus:border-game-accent transition-colors mb-4"
            />
            {error && (
              <p className="text-red-400 text-sm mb-3">{error}</p>
            )}
            <div className="flex gap-3">
              <button
                className="btn-secondary flex-1"
                onClick={handleBack}
                disabled={loading}
              >
                Back
              </button>
              <button
                className="btn-primary flex-1"
                onClick={handleJoin}
                disabled={loading}
              >
                {loading ? 'Joining...' : 'Join'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Rules summary */}
      <div
        className="animate-slide-up mt-12 w-full max-w-sm text-center"
        style={{ animationDelay: '0.2s', opacity: 0 }}
      >
        <div className="game-card p-5">
          <h3 className="text-sm font-bold text-game-muted uppercase tracking-wider mb-3">
            How to Play
          </h3>
          <ul className="text-sm text-game-muted space-y-2 text-left">
            <li>🎯 Each round, one player gives a one-word clue about a secret color</li>
            <li>🤔 Other players guess the color on the grid</li>
            <li>💡 After guess 1, the clue giver gives a second word</li>
            <li>🏆 Closer guesses earn more points!</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
