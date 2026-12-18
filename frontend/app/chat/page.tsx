"use client";

import { useEffect, useRef, useState } from "react";
import { Bot, FileText, Send, Sparkles, Upload, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import type { UploadedDocument } from "@/types/workspace";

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
  const [documents, setDocuments] = useState<UploadedDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    apiFetch<UploadedDocument[]>("/api/documents")
      .then(setDocuments)
      .catch(() => {
        // Unauthenticated or backend offline
      });
  }, []);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const uploaded = await apiFetch<UploadedDocument>("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      setDocuments((prev) => [uploaded, ...prev]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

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

    const recentHistory = messages
      .filter((m) => m.id !== "welcome")
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const data = await apiFetch<{ reply: string }>("/api/chat", {
        method: "POST",
        body: JSON.stringify({
          message: trimmed,
          provider: "auto",
          history: recentHistory,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-ai`,
          role: "assistant",
          content: data.reply,
        },
      ]);
    } catch (err) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Unable to reach the AI assistant right now.";
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-fallback`,
          role: "assistant",
          content: errorMsg,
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
          Gemini &amp; Groq AI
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
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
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

        <div className="space-y-5">
          <Card variant="secondary">
            <CardHeader>
              <CardTitle className="text-sm font-bold text-emerald-950 dark:text-emerald-50">
                Quick Prompts
              </CardTitle>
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

          <Card variant="secondary">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold text-emerald-950 dark:text-emerald-50 flex items-center justify-between">
                <span>Knowledge Files</span>
                <Badge variant="outline">{documents.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md"
                onChange={handleUpload}
                className="hidden"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="w-full font-semibold"
              >
                <Upload className="h-3.5 w-3.5 mr-1.5" />
                {uploading ? "Uploading..." : "Upload PDF / TXT / MD"}
              </Button>
              {uploadError && (
                <p className="text-xs text-red-600 dark:text-red-400">{uploadError}</p>
              )}
              {documents.length > 0 && (
                <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 text-xs text-emerald-950 dark:text-emerald-100 glass-secondary px-2.5 py-2 rounded-xl"
                    >
                      <span className="flex items-center gap-1.5 truncate font-medium">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <span className="truncate">{doc.filename}</span>
                      </span>
                      <span className="text-[10px] uppercase text-emerald-700 dark:text-emerald-400 shrink-0">
                        {doc.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
