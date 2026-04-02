'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabase } from '@/lib/supabase';
import { Room, Player, Round, Guess } from '@/lib/types';

const PLAYER_ID_KEY = 'colorcues_player_id';

function getMyPlayerId(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(PLAYER_ID_KEY);
}

export function useGame(roomCode: string) {
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [currentRound, setCurrentRound] = useState<Round | null>(null);
  const [guesses, setGuesses] = useState<Guess[]>([]);
  const [myPlayer, setMyPlayer] = useState<Player | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const channelsRef = useRef<RealtimeChannel[]>([]);
  const currentRoundRef = useRef<Round | null>(null);
  const roomIdRef = useRef<string | null>(null);

  // Keep refs in sync so realtime callbacks see latest values
  useEffect(() => {
    currentRoundRef.current = currentRound;
  }, [currentRound]);

  // ── Cleanup helper ────────────────────────────────────────────

  const cleanupChannels = useCallback(() => {
    const sb = getSupabase();
    channelsRef.current.forEach((ch) => {
      sb.removeChannel(ch);
    });
    channelsRef.current = [];
  }, []);

  // ── Subscribe to guesses for a specific round ─────────────────

  const subscribeToGuesses = useCallback((roundId: string) => {
    const sb = getSupabase();

    // Remove any previous guesses channels
    const toRemove = channelsRef.current.filter(
      (ch) => ch.topic.includes('guesses-')
    );
    toRemove.forEach((ch) => {
      sb.removeChannel(ch);
    });
    channelsRef.current = channelsRef.current.filter(
      (ch) => !ch.topic.includes('guesses-')
    );

    const guessesChannel = sb
      .channel(`guesses-${roundId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'guesses',
          filter: `round_id=eq.${roundId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            setGuesses((prev) => {
              if (prev.some((g) => g.id === (payload.new as Guess).id)) return prev;
              return [...prev, payload.new as Guess];
            });
          } else if (payload.eventType === 'UPDATE') {
            setGuesses((prev) =>
              prev.map((g) =>
                g.id === (payload.new as Guess).id ? (payload.new as Guess) : g
              )
            );
          } else if (payload.eventType === 'DELETE') {
            setGuesses((prev) =>
              prev.filter((g) => g.id !== (payload.old as Partial<Guess>).id)
            );
          }
        }
      )
      .subscribe((status) => {
        console.log(`[ColorCues] Guesses channel (${roundId}):`, status);
      });

    channelsRef.current.push(guessesChannel);
  }, []);

  // ── Full state refresh ─────────────────────────────────────────

  const refreshState = useCallback(async () => {
    const sb = getSupabase();
    setError(null);

    try {
      const { data: roomData, error: roomErr } = await sb
        .from('rooms')
        .select('*')
        .eq('code', roomCode)
        .single();

      if (roomErr || !roomData) {
        setError(roomErr?.message ?? 'Room not found');
        return;
      }
      const fetchedRoom = roomData as Room;
      setRoom(fetchedRoom);

      const { data: playersData } = await sb
        .from('players')
        .select('*')
        .eq('room_id', fetchedRoom.id)
        .order('turn_order', { ascending: true });

      const fetchedPlayers = (playersData ?? []) as Player[];
      setPlayers(fetchedPlayers);

      const { data: roundData } = await sb
        .from('rounds')
        .select('*')
        .eq('room_id', fetchedRoom.id)
        .order('round_number', { ascending: false })
        .limit(1)
        .maybeSingle();

      const fetchedRound = (roundData as Round) ?? null;
      setCurrentRound(fetchedRound);

      if (fetchedRound) {
        const { data: guessData } = await sb
          .from('guesses')
          .select('*')
          .eq('round_id', fetchedRound.id)
          .order('created_at', { ascending: true });

        setGuesses((guessData ?? []) as Guess[]);
      } else {
        setGuesses([]);
      }

      // Resolve my player
      const myId = getMyPlayerId();
      if (myId) {
        const me = fetchedPlayers.find((p) => p.id === myId) ?? null;
        setMyPlayer(me);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error');
    }
  }, [roomCode]);

  // ── Initialise + subscribe on mount ─────────────────────────────

  useEffect(() => {
    let cancelled = false;
    const sb = getSupabase();

    async function init() {
      setError(null);
      setLoading(true);

      try {
        // 1. Fetch room
        const { data: roomData, error: roomErr } = await sb
          .from('rooms')
          .select('*')
          .eq('code', roomCode)
          .single();

        if (cancelled) return;
        if (roomErr || !roomData) {
          setError(roomErr?.message ?? 'Room not found');
          setLoading(false);
          return;
        }

        const fetchedRoom = roomData as Room;
        setRoom(fetchedRoom);
        roomIdRef.current = fetchedRoom.id;

        // 2. Fetch players
        const { data: playersData } = await sb
          .from('players')
          .select('*')
          .eq('room_id', fetchedRoom.id)
          .order('turn_order', { ascending: true });

        if (cancelled) return;
        const fetchedPlayers = (playersData ?? []) as Player[];
        setPlayers(fetchedPlayers);

        // 3. Fetch current round
        const { data: roundData } = await sb
          .from('rounds')
          .select('*')
          .eq('room_id', fetchedRoom.id)
          .order('round_number', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled) return;
        const fetchedRound = (roundData as Round) ?? null;
        setCurrentRound(fetchedRound);

        // 4. Fetch guesses if there's a round
        if (fetchedRound) {
          const { data: guessData } = await sb
            .from('guesses')
            .select('*')
            .eq('round_id', fetchedRound.id)
            .order('created_at', { ascending: true });

          if (cancelled) return;
          setGuesses((guessData ?? []) as Guess[]);
        }

        // 5. Resolve my player
        const myId = getMyPlayerId();
        if (myId) {
          const me = fetchedPlayers.find((p) => p.id === myId) ?? null;
          setMyPlayer(me);
        }

        // 6. Set up ALL Realtime subscriptions (after data is loaded)
        if (!cancelled) {
          // Room channel
          const roomChannel = sb
            .channel(`room-${fetchedRoom.id}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'rooms',
                filter: `id=eq.${fetchedRoom.id}`,
              },
              (payload) => {
                if (payload.eventType === 'UPDATE') {
                  setRoom(payload.new as Room);
                } else if (payload.eventType === 'DELETE') {
                  setRoom(null);
                }
              }
            )
            .subscribe((status) => {
              console.log('[ColorCues] Room channel:', status);
            });

          // Players channel
          const playersChannel = sb
            .channel(`players-${fetchedRoom.id}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'players',
                filter: `room_id=eq.${fetchedRoom.id}`,
              },
              (payload) => {
                if (payload.eventType === 'INSERT') {
                  setPlayers((prev) => {
                    if (prev.some((p) => p.id === (payload.new as Player).id)) return prev;
                    return [...prev, payload.new as Player].sort(
                      (a, b) => a.turn_order - b.turn_order
                    );
                  });
                } else if (payload.eventType === 'UPDATE') {
                  setPlayers((prev) =>
                    prev
                      .map((p) =>
                        p.id === (payload.new as Player).id ? (payload.new as Player) : p
                      )
                      .sort((a, b) => a.turn_order - b.turn_order)
                  );
                  // Update myPlayer if it's me
                  const myId = getMyPlayerId();
                  if (myId && (payload.new as Player).id === myId) {
                    setMyPlayer(payload.new as Player);
                  }
                } else if (payload.eventType === 'DELETE') {
                  setPlayers((prev) =>
                    prev.filter((p) => p.id !== (payload.old as Partial<Player>).id)
                  );
                }
              }
            )
            .subscribe((status) => {
              console.log('[ColorCues] Players channel:', status);
            });

          // Rounds channel
          const roundsChannel = sb
            .channel(`rounds-${fetchedRoom.id}`)
            .on(
              'postgres_changes',
              {
                event: '*',
                schema: 'public',
                table: 'rounds',
                filter: `room_id=eq.${fetchedRoom.id}`,
              },
              (payload) => {
                if (payload.eventType === 'INSERT') {
                  const newRound = payload.new as Round;
                  setCurrentRound(newRound);
                  setGuesses([]);
                  // Subscribe to guesses for the new round
                  subscribeToGuesses(newRound.id);
                } else if (payload.eventType === 'UPDATE') {
                  const updatedRound = payload.new as Round;
                  const cur = currentRoundRef.current;
                  if (!cur || updatedRound.round_number >= cur.round_number) {
                    setCurrentRound(updatedRound);
                  }
                }
              }
            )
            .subscribe((status) => {
              console.log('[ColorCues] Rounds channel:', status);
            });

          channelsRef.current.push(roomChannel, playersChannel, roundsChannel);

          // Subscribe to guesses if there's already a round in progress
          if (fetchedRound) {
            subscribeToGuesses(fetchedRound.id);
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Unknown error loading game state');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      channelsRef.current.forEach((ch) => sb.removeChannel(ch));
      channelsRef.current = [];
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomCode]);

  // ── Derived state ──────────────────────────────────────────────

  const isMyTurn =
    myPlayer !== null &&
    currentRound !== null &&
    currentRound.clue_giver_id === myPlayer.id;

  const isHost =
    myPlayer !== null &&
    room !== null &&
    room.host_player_id === myPlayer.id;

  return {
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
  };
}
