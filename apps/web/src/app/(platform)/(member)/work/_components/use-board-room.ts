"use client";
import { useEffect, useState, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePlatformClient } from "@hooks/usePlatformClient";
import { useAuthReady } from "@hooks/useAuthReady";

export function useBoardRoom(slug: string, sequence: string | undefined) {
  const cache = useQueryClient(),
    client = usePlatformClient(),
    ready = useAuthReady();
  const [connected, setConnected] = useState(false),
    [present, setPresent] = useState<string[]>([]);
  const cursor = useRef(0);
  const loaded = sequence !== undefined;
  useEffect(() => {
    cursor.current = Number(sequence ?? 0);
  }, [sequence]);
  useEffect(() => {
    if (!ready || !loaded) return;
    let stopped = false,
      socket: WebSocket | undefined,
      retry: ReturnType<typeof setTimeout> | undefined;
    async function connect() {
      try {
        const access = await client.work.ticket({ board: slug });
        if (stopped) return;
        const url = new URL(access.url);
        url.searchParams.set("after", String(cursor.current));
        socket = new WebSocket(url, ["board.v1", access.ticket]);
        socket.onopen = () => {
          if (!stopped) setConnected(true);
        };
        socket.onmessage = ({ data }) => {
          if (stopped) return;
          try {
            const evt = JSON.parse(data);
            if (evt.type === "presence" && Array.isArray(evt.members)) {
              setPresent(evt.members);
              return;
            }
            if (evt.type === "events" || evt.type === "reset") {
              void cache.invalidateQueries({ queryKey: ["work"] });
            }
          } catch {
            socket?.close();
          }
        };
        socket.onclose = () => {
          if (!stopped) {
            setConnected(false);
            setPresent([]);
            retry = setTimeout(connect, 1500);
          }
        };
        socket.onerror = () => socket?.close();
      } catch {
        if (!stopped) {
          setConnected(false);
          retry = setTimeout(connect, 5000);
        }
      }
    }
    void connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [ready, loaded, slug, cache, client]);
  return { connected, present };
}
