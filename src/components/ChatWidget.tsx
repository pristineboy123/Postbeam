"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import {
  BOT_GREETING,
  BOT_QUICK_REPLIES,
  botReply,
  type BotMessage,
} from "@/lib/bot";

const SESSION_KEY = "postbeam-beam-chat-v1";
const POS_KEY = "postbeam-beam-pos-v1";
const EDGE = 20;
const DRAG_THRESHOLD = 6;

export default function ChatWidget() {
  const [onAdmin] = useState(
    () =>
      typeof window !== "undefined" &&
      window.location.pathname.startsWith("/admin"),
  );
  const [open, setOpen] = useState(false);
  // Expanded "Ask Beam" pill on every website entry, shrinking to the
  // circular button after a few seconds (like the Ask Meta AI pill).
  const [expanded, setExpanded] = useState(true);
  const [messages, setMessages] = useState<BotMessage[]>([
    { from: "beam", text: BOT_GREETING },
  ]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const [dragging, setDragging] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragRef = useRef<{
    pointerId: number; startX: number; startY: number;
    originX: number; originY: number; moved: boolean;
  } | null>(null);

  const clampPos = (x: number, y: number) => {
    const w = buttonRef.current?.offsetWidth ?? 42;
    const h = buttonRef.current?.offsetHeight ?? 42;
    return {
      x: Math.min(Math.max(EDGE, x), Math.max(EDGE, window.innerWidth - w - EDGE)),
      y: Math.min(Math.max(EDGE, y), Math.max(EDGE, window.innerHeight - h - EDGE)),
    };
  };

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(POS_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { x?: number; y?: number };
        if (typeof saved.x === "number" && typeof saved.y === "number") {
          setPos(clampPos(saved.x, saved.y));
        }
      }
    } catch {  }
    const onResize = () =>
      setPos((prev) => (prev ? clampPos(prev.x, prev.y) : prev));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY,
      originX: rect.left, originY: rect.top,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    drag.moved = true;
    setDragging(true);
    setPos(clampPos(drag.originX + dx, drag.originY + dy));
  }
  function onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (!drag.moved) {
      setOpen(true); 
      return;
    }
    setPos((prev) => {
      if (!prev) return prev;
      const w = buttonRef.current?.offsetWidth ?? 42;
      const snapped = clampPos(
        prev.x + w / 2 < window.innerWidth / 2
          ? EDGE
          : window.innerWidth - w - EDGE,
        prev.y,
      );
      try {
        window.localStorage.setItem(POS_KEY, JSON.stringify(snapped));
      } catch {  }
      return snapped;
    });
  }

  const panelStyle = (): React.CSSProperties => {
    if (!pos || typeof window === "undefined") return {};
    const width = Math.min(380, window.innerWidth - 16);
    const height = Math.min(560, window.innerHeight - 16);
    const btnH = buttonRef.current?.offsetHeight ?? 42;
    const left = Math.min(Math.max(8, pos.x), window.innerWidth - width - 8);
    const above = pos.y - height - 12;
    const top = above >= 8
      ? above
      : Math.min(pos.y + btnH + 12, window.innerHeight - height - 8);
    return { left, top: Math.max(8, top), width, height };
  };

  // Shrink the intro pill after 10s. Reduced-motion users start shrunk.
  // Pauses while dragging or while the chat is open.
  useEffect(() => {
    if (!expanded) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setExpanded(false);
      return;
    }
    if (dragging || open) return;
    const t = window.setTimeout(() => {
      // Shrink toward the right-hand side: the pill's right edge stays
      // fixed and the label collapses leftwards into the circle. Moving
      // `left` by exactly the width lost, with the same duration/easing
      // as the width transition, keeps the right edge still throughout.
      setPos((prev) => {
        if (!prev) return prev;
        const w = buttonRef.current?.offsetWidth ?? 168;
        const h = buttonRef.current?.offsetHeight ?? 52;
        return {
          x: Math.min(
            Math.max(EDGE, prev.x + w - 42),
            Math.max(EDGE, window.innerWidth - 42 - EDGE),
          ),
          y: Math.min(
            Math.max(EDGE, prev.y + (h - 42) / 2),
            Math.max(EDGE, window.innerHeight - 42 - EDGE),
          ),
        };
      });
      setExpanded(false);
    }, 10000);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, dragging, open]);

  // Keep the wider pill on-screen when a saved position was for the circle.
  useEffect(() => {
    if (expanded) {
      setPos((prev) => (prev ? clampPos(prev.x, prev.y) : prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  useEffect(() => {
    const restore = () => {
      try {
        const raw = window.sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as BotMessage[];
          if (Array.isArray(saved) && saved.length > 0) setMessages(saved);
        }
      } catch {
      }
    };
    restore();
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    } catch {
    }
  }, [messages]);

  useEffect(() => {
    if (open) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
      inputRef.current?.focus();
    }
  }, [open, messages, typing]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || typing) return;
    setMessages((prev) => [...prev, { from: "user", text: trimmed }]);
    setInput("");
    setTyping(true);
    window.setTimeout(() => {
      setMessages((prev) => [...prev, botReply(trimmed)]);
      setTyping(false);
    }, 700);
  }

  if (onAdmin) return null;

  return (
    <>
      {!open && (
        <button
          ref={buttonRef}
          type="button"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => { dragRef.current = null; setDragging(false); }}
          aria-label="Chat with Beam, the Postbeam assistant (drag to move)"
          title="Chat with Beam — drag to move"
          style={pos ? { left: pos.x, top: pos.y } : undefined}
          className={`beam-pop fixed z-50 flex touch-none select-none items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e11d2e] focus-visible:ring-offset-2 duration-700 ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none ${expanded ? "h-[52px] w-[168px] bg-zinc-900 shadow-[0_14px_36px_rgba(0,0,0,0.45)] ring-1 ring-white/15" : "h-[42px] w-[42px] bg-transparent"} ${dragging ? "cursor-grabbing transition-none" : "cursor-grab transition-[width,height,left,top,background-color,box-shadow]"} ${pos ? "" : "bottom-5 right-5"}`}
        >
          <span aria-hidden className={`beam-ring absolute inset-[7px] rounded-full border-[3px] border-[#e11d2e]/80 ${expanded ? "hidden" : ""}`} />
          <span aria-hidden className={`beam-ring beam-ring-delay absolute inset-[7px] rounded-full border-2 border-[#f04438]/60 ${expanded ? "hidden" : ""}`} />
          <span aria-hidden className={`beam-float relative block h-[30px] w-[30px] shrink-0 overflow-visible rounded-full bg-black shadow-[0_10px_28px_rgba(225,29,46,0.45)] ring-2 ring-[#e11d2e] ${dragging || expanded ? "[animation-play-state:paused]" : ""}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/postbeam-logo.jpg" alt="" draggable={false} className="h-full w-full scale-[1.12] rounded-full object-cover" />
          </span>
          <span aria-hidden className={`overflow-hidden whitespace-nowrap text-[15px] font-semibold text-white transition-all duration-700 ease-[cubic-bezier(0.34,1.3,0.64,1)] motion-reduce:transition-none ${expanded ? "ml-2.5 max-w-[80px] opacity-100" : "ml-0 max-w-0 opacity-0"}`}>
            Ask Beam
          </span>
          <span aria-hidden className={`absolute bottom-0 right-0 flex h-[16px] w-[16px] items-center justify-center gap-[1.5px] rounded-full bg-white shadow-lg ring-2 ring-[#e11d2e] transition-opacity duration-500 dark:bg-zinc-900 ${expanded ? "opacity-0" : "opacity-100"}`}>
            <span className="beam-bar h-[7px] w-[2px] rounded-full bg-[#e11d2e]" />
            <span className="beam-bar beam-bar-2 h-[9px] w-[2px] rounded-full bg-[#e11d2e]" />
            <span className="beam-bar beam-bar-3 h-[6px] w-[2px] rounded-full bg-[#e11d2e]" />
          </span>
        </button>
      )}

      {open && (
        <section
          aria-label="Chat with Beam, the Postbeam assistant"
          style={panelStyle()}
          className={`fixed z-50 flex flex-col overflow-hidden rounded-3xl border border-zinc-900/10 bg-white shadow-2xl dark:border-white/10 dark:bg-zinc-950 ${pos ? "" : "bottom-0 right-0 h-[min(560px,100dvh)] w-full sm:bottom-5 sm:right-5 sm:h-[560px] sm:w-[380px]"}`}
        >
          <header className="flex items-center gap-3 border-b border-zinc-900/10 bg-zinc-900/[0.03] px-4 py-3 dark:border-white/10 dark:bg-white/[0.03]">
            <Avatar name="Beam" size={40} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight text-zinc-900 dark:text-white">
                Beam — Postbeam assistant
              </p>
              <p className="text-xs text-zinc-500">
                <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500 align-middle" />
                Online · answers instantly
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              title="Close chat"
              className="rounded-full px-2.5 py-1.5 text-lg leading-none text-zinc-500 transition hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
            >
              ✕
            </button>
          </header>

          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto px-4 py-4"
            aria-live="polite"
          >
            {messages.map((msg, i) =>
              msg.from === "beam" ? (
                <div key={i} className="flex items-end gap-2">
                  <Avatar name="Beam" size={26} />
                  <div className="max-w-[80%]">
                    <p className="whitespace-pre-line rounded-2xl rounded-bl-md bg-zinc-900/5 px-3.5 py-2.5 text-sm leading-relaxed text-zinc-800 dark:bg-white/10 dark:text-zinc-100">
                      {msg.text}
                    </p>
                    {msg.action && (
                      <Link
                        href={msg.action.href}
                        onClick={() => setOpen(false)}
                        className="mt-2 inline-block rounded-full border border-red-600/40 bg-red-600/10 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-600/20 dark:text-red-300"
                      >
                        {msg.action.label} →
                      </Link>
                    )}
                  </div>
                </div>
              ) : (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[80%] whitespace-pre-line rounded-2xl rounded-br-md bg-red-600 px-3.5 py-2.5 text-sm leading-relaxed text-white">
                    {msg.text}
                  </p>
                </div>
              ),
            )}

            {typing && (
              <div className="flex items-end gap-2" aria-label="Beam is typing">
                <Avatar name="Beam" size={26} />
                <p className="rounded-2xl rounded-bl-md bg-zinc-900/5 px-3.5 py-2.5 text-sm text-zinc-500 dark:bg-white/10">
                  <span className="animate-pulse">Beam is typing…</span>
                </p>
              </div>
            )}

            {messages.length === 1 && !typing && (
              <div className="flex flex-wrap gap-2 pt-1">
                {BOT_QUICK_REPLIES.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => send(chip)}
                    className="rounded-full border border-red-600/40 bg-red-600/5 px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-600/15 dark:text-red-300"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            className="flex items-center gap-2 border-t border-zinc-900/10 px-3 py-3 dark:border-white/10"
            onSubmit={(e) => {
              e.preventDefault();
              send(input);
            }}
          >
            <label htmlFor="beam-chat-input" className="sr-only">
              Message Beam
            </label>
            <input
              id="beam-chat-input"
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask Beam anything…"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-full border border-zinc-900/10 bg-zinc-900/[0.03] px-4 py-2.5 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-red-500 dark:border-white/10 dark:bg-white/[0.05] dark:text-white"
            />
            <button
              type="submit"
              aria-label="Send message"
              disabled={!input.trim() || typing}
              className="shrink-0 rounded-full bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Send
            </button>
          </form>
        </section>
      )}
    </>
  );
}
