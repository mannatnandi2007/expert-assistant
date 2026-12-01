"use client";

import { useEffect, useState } from "react";
import { Calendar, Clock, MapPin, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiError } from "@/lib/api";
import type { CalendarEvent } from "@/types/workspace";

export default function EventsPage() {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadEvents() {
    try {
      const data = await apiFetch<CalendarEvent[]>("/api/events");
      setEvents(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Please sign in at /auth to manage your calendar."
          : "Backend /api/events is not connected yet — start FastAPI to sync events."
      );
    }
  }

  useEffect(() => {
    loadEvents();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startsAt) return;
    setSubmitting(true);
    try {
      const created = await apiFetch<CalendarEvent>("/api/events", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          starts_at: new Date(startsAt).toISOString(),
          location: location.trim() || null,
        }),
      });
      setEvents((prev) =>
        [...prev, created].sort(
          (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
        )
      );
      setTitle("");
      setStartsAt("");
      setLocation("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create event.");
    } finally {
      setSubmitting(false);
    }
  }

  async function deleteEvent(id: string) {
    await apiFetch<void>(`/api/events/${id}`, { method: "DELETE" });
    setEvents((prev) => prev.filter((ev) => ev.id !== id));
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <Calendar className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            Calendar
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Track upcoming workshops, deadlines, and meetings in one grid.
          </p>
        </div>
        <Badge variant="secondary" className="px-3 py-1 font-semibold">
          {events.length} Events
        </Badge>
      </div>

      {error && (
        <p className="text-sm font-medium text-emerald-950 dark:text-emerald-100 glass-floating p-3.5 rounded-2xl">
          {error}
        </p>
      )}

      <Card variant="primary" className="green-glow">
        <CardHeader>
          <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Schedule an Event</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr_1fr_auto] gap-3">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Event title (e.g. GDG Workshop Demo)"
              required
            />
            <Input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              required
            />
            <Input
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Location (optional)"
            />
            <Button type="submit" disabled={submitting} className="font-bold">
              <Plus className="h-4 w-4 mr-1" />
              {submitting ? "Adding..." : "Add Event"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {events.length === 0 ? (
        <Card variant="secondary">
          <CardContent className="p-8 text-center text-sm text-emerald-900/70 dark:text-emerald-200/70">
            No upcoming events scheduled yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.map((ev) => (
            <Card key={ev.id} variant="secondary" className="glass-interactive">
              <CardContent className="p-4 flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <h3 className="font-bold text-base text-emerald-950 dark:text-emerald-50">{ev.title}</h3>
                  <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" />
                    {new Date(ev.starts_at).toLocaleString()}
                  </p>
                  {ev.location && (
                    <p className="text-xs text-emerald-900/70 dark:text-emerald-200/70 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" />
                      {ev.location}
                    </p>
                  )}
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteEvent(ev.id)}
                  className="hover:bg-red-500/10 shrink-0"
                  aria-label="Delete event"
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
