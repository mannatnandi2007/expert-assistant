"use client";

import { useEffect, useState } from "react";
import { CheckSquare, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { apiFetch, ApiError } from "@/lib/api";
import type { Task, TaskPriority } from "@/types/workspace";

export default function TasksPage() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [filter, setFilter] = useState<"all" | "open" | "done">("all");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadTasks() {
    try {
      const data = await apiFetch<Task[]>("/api/tasks");
      setTasks(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401
          ? "Please sign in at /auth to manage your tasks."
          : "Backend /api/tasks is not connected yet — start FastAPI to sync tasks."
      );
    }
  }

  useEffect(() => {
    loadTasks();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const created = await apiFetch<Task>("/api/tasks", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), priority, status: "todo" }),
      });
      setTasks((prev) => [created, ...prev]);
      setTitle("");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create task.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleDone(task: Task) {
    const nextStatus = task.status === "done" ? "todo" : "done";
    const updated = await apiFetch<Task>(`/api/tasks/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: nextStatus }),
    });
    setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
  }

  async function deleteTask(id: string) {
    await apiFetch<void>(`/api/tasks/${id}`, { method: "DELETE" });
    setTasks((prev) => prev.filter((t) => t.id !== id));
  }

  const filteredTasks = tasks.filter((t) => {
    if (filter === "open") return t.status !== "done";
    if (filter === "done") return t.status === "done";
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <CheckSquare className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            Tasks
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Plan, prioritize, and check off your daily action items.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {(["all", "open", "done"] as const).map((tab) => (
            <Button
              key={tab}
              size="sm"
              variant={filter === tab ? "default" : "outline"}
              onClick={() => setFilter(tab)}
              className="capitalize font-semibold"
            >
              {tab}
            </Button>
          ))}
        </div>
      </div>

      {error && (
        <p className="text-sm font-medium text-emerald-950 dark:text-emerald-100 glass-floating p-3.5 rounded-2xl">
          {error}
        </p>
      )}

      <Card variant="primary" className="green-glow">
        <CardHeader>
          <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Add a New Task</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-3">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Build FastAPI tasks router"
              required
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="glass-input h-9 rounded-xl px-3 text-sm font-medium text-emerald-950 dark:text-emerald-50 dark:bg-zinc-900/80 outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
            <Button type="submit" disabled={submitting} className="font-bold">
              <Plus className="h-4 w-4 mr-1" />
              {submitting ? "Saving..." : "Add Task"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {filteredTasks.length === 0 ? (
        <Card variant="secondary">
          <CardContent className="p-8 text-center text-sm text-emerald-900/70 dark:text-emerald-200/70">
            No tasks to display in this view. Add a task above to get started.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTasks.map((task) => (
            <Card key={task.id} variant="secondary" className="glass-interactive">
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Checkbox
                    checked={task.status === "done"}
                    onCheckedChange={() => toggleDone(task)}
                  />
                  <span
                    className={
                      task.status === "done"
                        ? "line-through text-emerald-900/40 dark:text-emerald-200/40 truncate"
                        : "font-semibold text-emerald-950 dark:text-emerald-50 truncate"
                    }
                  >
                    {task.title}
                  </span>
                  <Badge variant="outline" className="capitalize shrink-0">
                    {task.priority}
                  </Badge>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => deleteTask(task.id)}
                  className="hover:bg-red-500/10 shrink-0"
                  aria-label="Delete task"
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
