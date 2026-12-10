import { useEffect, useRef, useState, useCallback } from "react";

interface UseChatWebSocketOptions {
  chatId: string;
  role: "user" | "agent";
  enabled?: boolean;
  onMessageReceived?: (message: any) => void;
  onStatusChange?: (status: string) => void;
}

/**
 * Dual-transport authenticated realtime escalation hook:
 * - Uses signed room tokens minted by `/api/chat/realtime-token`
 * - Connects to external WebSocket server when `VITE_WS_URL` (or local dev port 3000) is reachable
 * - Automatically falls back to Vercel-native serverless `/api/chat/live` transport when hosted on Vercel
 *   without a separate WebSocket server or if the WS connection drops.
 */
export function useChatWebSocket({
  chatId,
  role,
  enabled = true,
  onMessageReceived,
  onStatusChange,
}: UseChatWebSocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const tokenRef = useRef<string | null>(null);
  const transportModeRef = useRef<"ws" | "http">("http");
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const pendingLocalUserTextsRef = useRef<string[]>([]);
  const lastSinceRef = useRef<string | null>(null);

  const [isConnected, setIsConnected] = useState(false);
  const [isAgentOnline, setIsAgentOnline] = useState(false);
  const [isTyping, setIsTyping] = useState(false);

  const onMessageRef = useRef(onMessageReceived);
  const onStatusRef = useRef(onStatusChange);
  onMessageRef.current = onMessageReceived;
  onStatusRef.current = onStatusChange;

  const deliverIncomingMessage = useCallback(
    (msg: any) => {
      if (!msg || !msg.id) return;
      if (seenMessageIdsRef.current.has(msg.id)) return;
      seenMessageIdsRef.current.add(msg.id);

      // Widget visitors optimistically append their own user bubble before calling sendMessage(),
      // so consume matching pending self-messages once instead of rendering duplicate bubbles.
      if (role === "user" && msg.role === "user") {
        const msgText =
          typeof msg.content === "string"
            ? msg.content
            : msg.parts?.find((p: any) => p.type === "text")?.text || "";
        const pendingIdx = pendingLocalUserTextsRef.current.indexOf(msgText);
        if (pendingIdx !== -1) {
          pendingLocalUserTextsRef.current.splice(pendingIdx, 1);
          return;
        }
        return;
      }

      onMessageRef.current?.(msg);
    },
    [role]
  );

  useEffect(() => {
    seenMessageIdsRef.current.clear();
    pendingLocalUserTextsRef.current = [];
    lastSinceRef.current = new Date(Date.now() - 2000).toISOString();
    tokenRef.current = null;
  }, [chatId]);

  useEffect(() => {
    if (!chatId || !enabled) {
      setIsConnected(false);
      setIsAgentOnline(false);
      setIsTyping(false);
      return;
    }

    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const startHttpFallback = (token: string) => {
      if (cancelled) return;
      transportModeRef.current = "http";
      setIsConnected(true);
      if (role === "agent") setIsAgentOnline(true);

      fetch("/api/chat/live", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Realtime-Token": token,
        },
        body: JSON.stringify({ action: "join" }),
      }).catch(() => {});

      const poll = async () => {
        if (cancelled || transportModeRef.current !== "http") return;
        try {
          const qs = new URLSearchParams({ chatId });
          if (lastSinceRef.current) qs.set("since", lastSinceRef.current);

          const res = await fetch(`/api/chat/live?${qs.toString()}`, {
            headers: { "X-Realtime-Token": token },
          });
          if (!res.ok) return;
          const data = await res.json();

          if (typeof data.agentOnline === "boolean") {
            setIsAgentOnline(role === "agent" ? true : data.agentOnline);
          }
          setIsTyping(Boolean(data.isTyping));

          if (data.status && data.status !== "escalated") {
            onStatusRef.current?.(data.status);
          }

          if (Array.isArray(data.messages) && data.messages.length > 0) {
            for (const m of data.messages) {
              deliverIncomingMessage(m);
              if (m.createdAt) {
                lastSinceRef.current = m.createdAt;
              }
            }
          } else if (!lastSinceRef.current && data.serverTime) {
            lastSinceRef.current = data.serverTime;
          }
        } catch {}
      };

      poll();
      pollTimer = setInterval(poll, 2000);
    };

    const boot = async () => {
      try {
        const tokenRes = await fetch("/api/chat/realtime-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ chatId, role }),
        });

        if (!tokenRes.ok || cancelled) return;
        const { token } = await tokenRes.json();
        if (!token || cancelled) return;
        tokenRef.current = token;

        const explicitWsUrl = import.meta.env.VITE_WS_URL as string | undefined;
        const isLocal =
          typeof window !== "undefined" &&
          (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1");

        // On Vercel without VITE_WS_URL, go straight to Vercel-native HTTP realtime transport
        const targetWsUrl = explicitWsUrl || (isLocal ? "ws://localhost:3000/ws" : null);
        if (!targetWsUrl) {
          startHttpFallback(token);
          return;
        }

        let wsOpened = false;
        const ws = new WebSocket(targetWsUrl);
        wsRef.current = ws;
        transportModeRef.current = "ws";

        const fallbackTimeout = setTimeout(() => {
          if (!wsOpened && !cancelled) {
            try {
              ws.close();
            } catch {}
            startHttpFallback(token);
          }
        }, 2500);

        ws.onopen = () => {
          wsOpened = true;
          clearTimeout(fallbackTimeout);
          if (cancelled) return;
          setIsConnected(true);
          ws.send(JSON.stringify({ type: "join", chatId, role, token }));
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            switch (data.type) {
              case "joined":
                if (data.role === "agent") setIsAgentOnline(true);
                break;
              case "agent_joined":
                setIsAgentOnline(true);
                break;
              case "agent_left":
                setIsAgentOnline(false);
                onStatusRef.current?.("unresolved");
                break;
              case "typing":
                if (data.role !== role) {
                  setIsTyping(Boolean(data.isTyping));
                }
                break;
              case "message":
                if (data.message) {
                  deliverIncomingMessage(data.message);
                }
                break;
            }
          } catch {}
        };

        ws.onerror = () => {
          if (!wsOpened && !cancelled) {
            clearTimeout(fallbackTimeout);
            startHttpFallback(token);
          }
        };

        ws.onclose = () => {
          clearTimeout(fallbackTimeout);
          if (cancelled) return;
          if (!wsOpened) {
            startHttpFallback(token);
            return;
          }
          setIsConnected(false);
          setIsAgentOnline(false);
          reconnectTimer = setTimeout(() => {
            if (!cancelled) boot();
          }, 3000);
        };
      } catch {
        // Silent retry
      }
    };

    boot();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (reconnectTimer) clearTimeout(reconnectTimer);

      const activeToken = tokenRef.current;
      if (transportModeRef.current === "http" && activeToken) {
        fetch("/api/chat/live", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Realtime-Token": activeToken,
          },
          body: JSON.stringify({ action: "leave" }),
          keepalive: true,
        }).catch(() => {});
      }

      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: "leave", chatId }));
          }
          wsRef.current.close();
        } catch {}
        wsRef.current = null;
      }
    };
  }, [chatId, role, enabled, deliverIncomingMessage]);

  const sendTextMessage = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (role === "user") {
        pendingLocalUserTextsRef.current.push(trimmed);
      }

      if (transportModeRef.current === "ws" && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "message", chatId, text: trimmed, role }));
        return;
      }

      const token = tokenRef.current;
      if (!token) return;

      fetch("/api/chat/live", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Realtime-Token": token,
        },
        body: JSON.stringify({ action: "message", text: trimmed }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.message) {
            deliverIncomingMessage(data.message);
            if (data.message.createdAt) {
              lastSinceRef.current = data.message.createdAt;
            }
          }
        })
        .catch(() => {});
    },
    [chatId, role, deliverIncomingMessage]
  );

  const sendTyping = useCallback(
    (typingState: boolean) => {
      if (transportModeRef.current === "ws" && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "typing", chatId, role, isTyping: typingState }));
        return;
      }

      const token = tokenRef.current;
      if (!token) return;

      fetch("/api/chat/live", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Realtime-Token": token,
        },
        body: JSON.stringify({ action: "typing", isTyping: typingState }),
      }).catch(() => {});
    },
    [chatId, role]
  );

  return {
    isConnected,
    isAgentOnline,
    isTyping,
    sendMessage: sendTextMessage,
    sendTyping,
  };
}
