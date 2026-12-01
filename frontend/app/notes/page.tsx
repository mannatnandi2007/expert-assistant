"use client";

import { useEffect, useState } from "react";
import { FileText, Plus, Tag, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, ApiError } from "@/lib/api";
import type { Note } from "@/types/workspace";

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadNotes() {
    try {
      const data = await apiFetch<Note[]>("/api/notes");
      setNotes(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Please sign in at /auth to manage your notes."
          : "Backend /api/notes is not connected yet — start FastAPI to sync notes."
      );
    }
  }

  useEffect(() => {
    loadNotes();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSubmitting(true);
    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      const created = await apiFetch<Note>("/api/notes", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), content: content.trim(), tags }),
      });
      setNotes((prev) => [created, ...prev]);
      setTitle("");
      setContent("");
      setTagsInput("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save note.");
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteNote(id: string) {
    await apiFetch<void>(`/api/notes/${id}`, { method: "DELETE" });
    setNotes((prev) => prev.filter((n) => n.id !== id));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <FileText className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            Notes
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Capture structured study notes &amp; snippets ready for Day 2 AI retrieval.
          </p>
        </div>
        <Badge variant="secondary" className="px-3 py-1 font-semibold">
          {notes.length} Notes
        </Badge>
      </div>

      {error && (
        <p className="text-sm font-medium text-emerald-950 dark:text-emerald-100 glass-floating p-3.5 rounded-2xl">
          {error}
        </p>
      )}

      <Card variant="primary" className="green-glow">
        <CardHeader>
          <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Create a Note</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Note title (e.g. FastAPI AsyncMongoClient)"
                required
              />
              <Input
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="Tags comma-separated (e.g. fastapi, mongodb)"
              />
            </div>
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your note content here..."
              rows={4}
              required
            />
            <Button type="submit" disabled={submitting} className="font-bold">
              <Plus className="h-4 w-4 mr-1" />
              {submitting ? "Saving..." : "Save Note"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {notes.length === 0 ? (
        <Card variant="secondary">
          <CardContent className="p-8 text-center text-sm text-emerald-900/70 dark:text-emerald-200/70">
            No notes yet. Create your first note above.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {notes.map((note) => (
            <Card key={note.id} variant="secondary" className="glass-interactive flex flex-col">
              <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2">
                <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50 leading-snug">
                  {note.title}
                </CardTitle>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => deleteNote(note.id)}
                  className="hover:bg-red-500/10 shrink-0"
                  aria-label="Delete note"
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </CardHeader>
              <CardContent className="space-y-3 flex-1 flex flex-col justify-between">
                <p className="text-sm text-emerald-900/80 dark:text-emerald-200/80 whitespace-pre-line line-clamp-4">
                  {note.content}
                </p>
                {note.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2">
                    {note.tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-xs">
                        <Tag className="h-3 w-3 mr-1" />
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
