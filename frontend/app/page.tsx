"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogOut, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch, ApiError } from "@/lib/api";
import { useTheme } from "@/components/theme-provider";
import type { TaskPriority, User, WorkspacePreferences } from "@/types/workspace";

export default function SettingsPage() {
  const router = useRouter();
  const { setTheme } = useTheme();
  const [user, setUser] = useState<User | null>(null);
  const [prefs, setPrefs] = useState<WorkspacePreferences>({
    theme: "light",
    compact_mode: false,
    default_task_priority: "medium",
    daily_digest_enabled: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<User>("/api/auth/me"),
      apiFetch<WorkspacePreferences>("/api/preferences"),
    ])
      .then(([me, loadedPrefs]) => {
        setUser(me);
        setPrefs(loadedPrefs);
        setError(null);
      })
      .catch((err) => {
        setError(
          err instanceof ApiError && err.status === 401
            ? "Please sign in at /auth to manage workspace settings."
            : "Could not load preferences from backend."
        );
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const updated = await apiFetch<WorkspacePreferences>("/api/preferences", {
        method: "PATCH",
        body: JSON.stringify(prefs),
      });
      setPrefs(updated);
      setStatusMsg("Preferences saved to MongoDB!");
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save preferences.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await apiFetch<{ success: boolean }>("/api/auth/logout", { method: "POST" });
    router.push("/auth");
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50">Workspace Settings</h1>
        <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">Customize defaults and manage your session.</p>
      </div>

      {error ? (
        <div className="rounded-2xl glass-floating border-red-400/35 bg-red-50/75 dark:bg-red-950/50 p-3.5 text-sm text-red-700 dark:text-red-300 flex items-center justify-between">
          <span>{error}</span>
          <Link href="/auth" className="font-semibold underline">Sign in</Link>
        </div>
      ) : null}

      {user ? (
        <Card variant="secondary" className="glass-interactive">
          <CardHeader>
            <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Signed-in Account</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-sm">
              <p className="font-semibold text-emerald-950 dark:text-emerald-50">{user.full_name}</p>
              <p className="text-emerald-900/70 dark:text-emerald-200/70">{user.email}</p>
            </div>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4 mr-1" /> Sign Out
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {!loading && !error ? (
        <Card variant="primary" className="green-glow">
          <CardHeader>
            <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">Preferences</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="pref-theme" className="font-medium text-emerald-950 dark:text-emerald-100">Theme</label>
                <select
                  id="pref-theme"
                  value={prefs.theme}
                  onChange={(e) => {
                    const nextTheme = e.target.value as WorkspacePreferences["theme"];
                    setPrefs((p) => ({ ...p, theme: nextTheme }));
                    setTheme(nextTheme);
                  }}
                  className="glass-input h-9 rounded-xl px-3 text-emerald-950 dark:text-emerald-50 dark:bg-zinc-900/80 outline-none"
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                  <option value="system">System</option>
                </select>
              </div>

              <div className="flex items-center justify-between gap-4">
                <label htmlFor="pref-priority" className="font-medium text-emerald-950 dark:text-emerald-100">Default Task Priority</label>
                <select
                  id="pref-priority"
                  value={prefs.default_task_priority}
                  onChange={(e) =>
                    setPrefs((p) => ({
                      ...p,
                      default_task_priority: e.target.value as TaskPriority,
                    }))
                  }
                  className="glass-input h-9 rounded-xl px-3 text-emerald-950 dark:text-emerald-50 dark:bg-zinc-900/80 outline-none"
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </div>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="font-medium text-emerald-950 dark:text-emerald-100">Compact List Mode</span>
                <input
                  type="checkbox"
                  checked={prefs.compact_mode}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, compact_mode: e.target.checked }))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <span className="font-medium text-emerald-950 dark:text-emerald-100">Daily Digest Summary</span>
                <input
                  type="checkbox"
                  checked={prefs.daily_digest_enabled}
                  onChange={(e) =>
                    setPrefs((p) => ({ ...p, daily_digest_enabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>

              {statusMsg ? (
                <p className="text-xs font-medium text-emerald-900 dark:text-emerald-200 glass-floating rounded-xl p-2.5">
                  {statusMsg}
                </p>
              ) : null}

              <Button type="submit" disabled={saving} className="font-bold">
                <Save className="h-4 w-4 mr-1" />
                {saving ? "Saving..." : "Save Preferences"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}