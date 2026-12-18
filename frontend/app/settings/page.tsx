"use client";

import { useState } from "react";
import { Save, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { useTheme } from "@/components/theme-provider";
import type { TaskPriority, WorkspacePreferences } from "@/types/workspace";

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = useState<WorkspacePreferences>({
    theme,
    compact_mode: false,
    default_task_priority: "medium",
    daily_digest_enabled: true,
  });
  const [saved, setSaved] = useState(false);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (typeof window !== "undefined") {
      localStorage.setItem("workspace_preferences", JSON.stringify({ ...prefs, theme }));
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <Settings className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            Settings
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Customize your Expert Assistant workspace preferences.
          </p>
        </div>
        {saved && (
          <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
            Preferences Saved
          </span>
        )}
      </div>

      <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card variant="primary" className="green-glow">
          <CardHeader>
            <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Appearance &amp; Layout
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-200/80">
                Theme Mode
              </label>
              <select
                value={theme}
                onChange={(e) => {
                  const next = e.target.value as WorkspacePreferences["theme"];
                  setPrefs((p) => ({ ...p, theme: next }));
                  setTheme(next);
                }}
                className="glass-input w-full h-9 rounded-xl px-3 text-sm font-medium text-emerald-950 dark:text-emerald-50 dark:bg-zinc-900/80 outline-none"
              >
                <option value="light">Light (Spatial White &amp; Green)</option>
                <option value="dark">Dark (Charcoal &amp; Emerald Glass)</option>
                <option value="system">System</option>
              </select>
            </div>

            <label className="flex items-center gap-3 cursor-pointer pt-1">
              <Checkbox
                checked={prefs.compact_mode}
                onCheckedChange={(checked) =>
                  setPrefs((p) => ({ ...p, compact_mode: Boolean(checked) }))
                }
              />
              <div>
                <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">Compact Mode</p>
                <p className="text-xs text-emerald-900/70 dark:text-emerald-200/70">
                  Tighter spacing across task and note grids.
                </p>
              </div>
            </label>
          </CardContent>
        </Card>

        <Card variant="secondary">
          <CardHeader>
            <CardTitle className="text-base font-bold text-emerald-950 dark:text-emerald-50">
              Workflow Defaults
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-200/80">
                Default Task Priority
              </label>
              <select
                value={prefs.default_task_priority}
                onChange={(e) =>
                  setPrefs((p) => ({
                    ...p,
                    default_task_priority: e.target.value as TaskPriority,
                  }))
                }
                className="glass-input w-full h-9 rounded-xl px-3 text-sm font-medium text-emerald-950 dark:text-emerald-50 dark:bg-zinc-900/80 outline-none"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>

            <label className="flex items-center gap-3 cursor-pointer pt-1">
              <Checkbox
                checked={prefs.daily_digest_enabled}
                onCheckedChange={(checked) =>
                  setPrefs((p) => ({ ...p, daily_digest_enabled: Boolean(checked) }))
                }
              />
              <div>
                <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-50">Daily Digest</p>
                <p className="text-xs text-emerald-900/70 dark:text-emerald-200/70">
                  Receive a morning summary of open tasks and events.
                </p>
              </div>
            </label>
          </CardContent>
        </Card>

        <div className="md:col-span-2">
          <Button type="submit" className="font-bold">
            <Save className="h-4 w-4 mr-1.5" />
            Save Preferences
          </Button>
        </div>
      </form>
    </div>
  );
}
