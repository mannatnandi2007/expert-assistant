"use client";

import { useState } from "react";
import { Bot, Send, Sparkles, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const starterPrompts = [
  "Summarize my open tasks for today",
  "What upcoming events do I have this week?",
  "Draft a study plan from my recent notes",
];

export default function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Hi! I'm your Expert Assistant. Ask me about your tasks, notes, or upcoming events.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    const userMsg: ChatMessage = {
      id: `${Date.now()}-user`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setSending(true);

    try {
      const data = await apiFetch<{ reply: string }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: trimmed }),
      });
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-ai`, role: "assistant", content: data.reply },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-fallback`,
          role: "assistant",
          content:
            "The AI endpoint (/api/chat) isn't connected yet. Once your FastAPI Day 2 RAG route is running, replies will appear here!",
        },
      ]);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <Sparkles className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            AI Assistant
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Chat with your personal workspace context.
          </p>
        </div>
        <Badge variant="secondary" className="px-3 py-1 font-semibold">
          Day 2 RAG Ready
        </Badge>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-5 items-start">
        <Card variant="primary" className="green-glow">
          <CardHeader className="border-b border-emerald-500/15">
            <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Conversation</CardTitle>
          </CardHeader>
          <CardContent className="p-4 space-y-4">
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {msg.role === "assistant" && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                      <Bot className="h-4 w-4" />
                    </div>
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-emerald-600/90 text-white font-medium backdrop-blur-md shadow-[0_6px_16px_-4px_rgba(16,185,129,0.4),inset_0_1px_0_rgba(255,255,255,0.4)]"
                        : "glass-secondary text-emerald-950 dark:text-emerald-50"
                    }`}
                  >
                    {msg.content}
                  </div>
                  {msg.role === "user" && (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600/90 text-white shadow-[0_4px_12px_-2px_rgba(16,185,129,0.4),inset_0_1px_0_rgba(255,255,255,0.4)]">
                      <User className="h-4 w-4" />
                    </div>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage(input);
              }}
              className="flex gap-2 pt-3 border-t border-emerald-500/15"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask anything about your tasks, notes, or schedule..."
              />
              <Button type="submit" disabled={sending} className="font-bold">
                <Send className="h-4 w-4 mr-1" />
                {sending ? "..." : "Send"}
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card variant="secondary">
          <CardHeader>
            <CardTitle className="text-sm font-bold text-emerald-950 dark:text-emerald-50">Quick Prompts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {starterPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendMessage(prompt)}
                className="w-full text-left text-xs font-semibold text-emerald-950 dark:text-emerald-100 glass-secondary glass-interactive p-3 rounded-xl"
              >
                {prompt}
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
