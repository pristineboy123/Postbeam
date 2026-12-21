"use client";

/**
 * ChatWidget.tsx — "Beam", the floating chat assistant.
 *
 * A round button sits at the bottom-right of EVERY page
 * (landing + app). Clicking it opens a chat panel where
 * members can ask questions. Beam's answers come from the
 * rule-based brain in src/lib/bot.ts — no AI API yet.
 *
 * The conversation is kept in sessionStorage, so it survives
 * moving between pages but resets when the tab closes.
 */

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

export default function ChatWidget() {
  const [onAdmin] = useState(
    () =>
      typeof window !== "undefined" &&
      window.location.pathname.startsWith("/admin"),
  );
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<BotMessage[]>([
    { from: "beam", text: BOT_GREETING },
  ]);
  const [input, setInput] = useState("");
  const [typing, setTyping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Restore the conversation from this tab session, if any.
  useEffect(() => {
    const restore = () => {
      try {
        const raw = window.sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as BotMessage[];
          if (Array.isArray(saved) && saved.length > 0) setMessages(saved);
        }
      } catch {
        // A broken saved chat is not worth crashing over.
      }
    };
    restore();
  }, []);

  // Remember the conversation for this tab session.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(messages));
    } catch {
      // Storage full/blocked — chat still works without it.
    }
  }, [messages]);

  // Keep the newest message in view, and focus the input.
  useEffect(() => {
    if (open) {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
      inputRef.current?.focus();
    }
  }, [open, messages, typing]);

  /** Send one message (typed, or from a quick-reply chip). */
  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || typing) return;
    setMessages((prev) => [...prev, { from: "user", text: trimmed }]);
    setInput("");
    setTyping(true);
    // A short "typing…" pause makes Beam feel like a chat,
    // even though the answer is computed instantly.
    window.setTimeout(() => {
      setMessages((prev) => [...prev, botReply(trimmed)]);
      setTyping(false);
    }, 700);
  }

  // Beam belongs to the member app/landing — never the Admin Console.
  if (onAdmin) return null;

  return (
    <>
      {/* Floating open button — red P + chat badge */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Chat with Beam, the Postbeam assistant"
          title="Chat with Beam"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-full bg-red-600 py-2 pl-2 pr-4 text-sm font-semibold text-white shadow-lg shadow-red-600/30 transition hover:scale-105 hover:bg-red-500 focus:outline-none focus:ring-2 focus:ring-red-400"
        >
          <Avatar name="Beam" size={34} className="ring-white/40" />
          Chat
          <span aria-hidden>💬</span>
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <section
          aria-label="Chat with Beam, the Postbeam assistant"
          className="fixed bottom-0 right-0 z-50 flex h-[min(560px,100dvh)] w-full flex-col overflow-hidden border border-zinc-900/10 bg-white shadow-2xl dark:border-white/10 dark:bg-zinc-950 sm:bottom-5 sm:right-5 sm:h-[560px] sm:w-[380px] sm:rounded-3xl"
        >
          {/* Header */}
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

          {/* Messages */}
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

            {/* Quick-reply chips (only before the first question) */}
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

          {/* Input */}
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
