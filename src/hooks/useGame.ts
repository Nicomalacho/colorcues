'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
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

  // Keep ref in sync so realtime callbacks see latest round
  useEffect(() => {
    currentRoundRef.current = currentRound;
  }, [currentRound]);

  // ── Fetch helpers ──────────────────────────────────────────────

  const fetchRoom = useCallback(async (): Promise<Room | null> => {
    const { data, error: err } = await supabase
      .from('rooms')
      .select('*')
      .eq('code', roomCode)
      .single();

    if (err) {
      setError(`Failed to fetch room: ${err.message}`);
      return null;
    }
    setRoom(data as Room);
    return data as Room;
  }, [roomCode]);

  const fetchPlayers = useCallback(async (roomId: string): Promise<Player[]> => {
    const { data, error: err } = await supabase
      .from('players')
      .select('*')
      .eq('room_id', roomId)
      .order('turn_order', { ascending: true });

    if (err) {
      setError(`Failed to fetch players: ${err.message}`);
      return [];
    }
    const playersList = (data ?? []) as Player[];
    setPlayers(playersList);
    return playersList;
  }, []);

  const fetchCurrentRound = useCallback(async (roomId: string): Promise<Round | null> => {
    const { data, error: err } = await supabase
      .from('rounds')
      .select('*')
      .eq('room_id', roomId)
      .order('round_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (err) {
      setError(`Failed to fetch round: ${err.message}`);
      return null;
    }
    const round = (data as Round) ?? null;
    setCurrentRound(round);
    return round;
  }, []);

  const fetchGuesses = useCallback(async (roundId: string): Promise<Guess[]> => {
    const { data, error: err } = await supabase
      .from('guesses')
      .select('*')
      .eq('round_id', roundId)
      .order('created_at', { ascending: true });

    if (err) {
      setError(`Failed to fetch guesses: ${err.message}`);
      return [];
    }
    const guessList = (data ?? []) as Guess[];
    setGuesses(guessList);
    return guessList;
  }, []);

  // ── Full state refresh ─────────────────────────────────────────

  const refreshState = useCallback(async () => {
    setError(null);
    setLoading(true);

    try {
      const fetchedRoom = await fetchRoom();
      if (!fetchedRoom) {
        setLoading(false);
        return;
      }

      const fetchedPlayers = await fetchPlayers(fetchedRoom.id);

      const fetchedRound = await fetchCurrentRound(fetchedRoom.id);

      if (fetchedRound) {
        await fetchGuesses(fetchedRound.id);
      } else {
        setGuesses([]);
      }

      // Resolve my player from localStorage
      const myId = getMyPlayerId();
      if (myId) {
        const me = fetchedPlayers.find((p) => p.id === myId) ?? null;
        setMyPlayer(me);
      } else {
        setMyPlayer(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unknown error loading game state');
    } finally {
      setLoading(false);
    }
  }, [fetchRoom, fetchPlayers, fetchCurrentRound, fetchGuesses]);

  // ── Realtime subscriptions ─────────────────────────────────────

  const setupSubscriptions = useCallback(
    (roomId: string) => {
      // Clean up any existing channels first
      channelsRef.current.forEach((ch) => supabase.removeChannel(ch));
      channelsRef.current = [];

      // 1. Room changes
      const roomChannel = supabase
        .channel(`room-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rooms',
            filter: `id=eq.${roomId}`,
          },
          (payload) => {
            if (payload.eventType === 'UPDATE') {
              setRoom(payload.new as Room);
            } else if (payload.eventType === 'DELETE') {
              setRoom(null);
            }
          }
        )
        .subscribe();

      // 2. Players changes
      const playersChannel = supabase
        .channel(`players-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'players',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              setPlayers((prev) => {
                // Avoid duplicates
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
              const myId = getMyPlayerId();
              if (myId && (payload.old as Partial<Player>).id === myId) {
                setMyPlayer(null);
              }
            }
          }
        )
        .subscribe();

      // 3. Rounds changes
      const roundsChannel = supabase
        .channel(`rounds-${roomId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'rounds',
            filter: `room_id=eq.${roomId}`,
          },
          (payload) => {
            if (payload.eventType === 'INSERT') {
              const newRound = payload.new as Round;
              setCurrentRound(newRound);
              // New round means no guesses yet
              setGuesses([]);
              // Re-subscribe to guesses for the new round
              subscribeToGuesses(newRound.id, roomId);
            } else if (payload.eventType === 'UPDATE') {
              const updatedRound = payload.new as Round;
              // Only update if this is the current (latest) round
              const cur = currentRoundRef.current;
              if (!cur || updatedRound.round_number >= cur.round_number) {
                setCurrentRound(updatedRound);
              }
            }
          }
        )
        .subscribe();

      channelsRef.current.push(roomChannel, playersChannel, roundsChannel);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const subscribeToGuesses = useCallback((roundId: string, roomId: string) => {
    // Remove any previous guesses channel
    const existing = channelsRef.current.find(
      (ch) => ch.topic.startsWith('realtime:guesses-')
    );
    if (existing) {
      supabase.removeChannel(existing);
      channelsRef.current = channelsRef.current.filter((ch) => ch !== existing);
    }

    const guessesChannel = supabase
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
      .subscribe();

    channelsRef.current.push(guessesChannel);
  }, []);

  // ── Initialise on mount ────────────────────────────────────────

  useEffect(() => {
    let cancelled = false;

    async function init() {
      setError(null);
      setLoading(true);

      try {
        const fetchedRoom = await fetchRoom();
        if (cancelled || !fetchedRoom) {
          if (!cancelled) setLoading(false);
          return;
        }

        const fetchedPlayers = await fetchPlayers(fetchedRoom.id);
        if (cancelled) return;

        const fetchedRound = await fetchCurrentRound(fetchedRoom.id);
        if (cancelled) return;

        if (fetchedRound) {
          await fetchGuesses(fetchedRound.id);
          if (cancelled) return;
          // Subscribe to guesses for the current round
          subscribeToGuesses(fetchedRound.id, fetchedRoom.id);
        }

        // Resolve my player
        const myId = getMyPlayerId();
        if (myId) {
          const me = fetchedPlayers.find((p) => p.id === myId) ?? null;
          setMyPlayer(me);
        }

        // Set up realtime subscriptions
        setupSubscriptions(fetchedRoom.id);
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
      // Cleanup all channels
      channelsRef.current.forEach((ch) => supabase.removeChannel(ch));
      channelsRef.current = [];
    };
  }, [roomCode, fetchRoom, fetchPlayers, fetchCurrentRound, fetchGuesses, setupSubscriptions, subscribeToGuesses]);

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
