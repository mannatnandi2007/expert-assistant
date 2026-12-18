"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn, LogOut, ShieldCheck, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import type { User } from "@/types/workspace";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("mode") === "register") {
        setMode("register");
      }
    }
    apiFetch<User>("/api/auth/me")
      .then((u) => setUser(u))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { full_name: fullName, email, password };

      const authedUser = await apiFetch<User>(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setUser(authedUser);
      setPassword("");
      router.push("/tasks");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogout() {
    await apiFetch<{ detail: string }>("/api/auth/logout", { method: "POST" });
    setUser(null);
  }

  return (
    <div className="max-w-lg mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 flex items-center gap-2.5">
            <ShieldCheck className="h-7 w-7 text-emerald-700 dark:text-emerald-400" />
            Account
          </h1>
          <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
            Sign in or create an account to sync tasks, notes, and events.
          </p>
        </div>
        <Badge variant="secondary" className="px-3 py-1 font-semibold">
          JWT Cookie
        </Badge>
      </div>

      {checking ? (
        <Card variant="secondary">
          <CardContent className="p-6 text-sm text-emerald-900/70 dark:text-emerald-200/70">
            Checking session...
          </CardContent>
        </Card>
      ) : user ? (
        <Card variant="primary" className="green-glow">
          <CardHeader>
            <CardTitle className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
              Signed in as {user.full_name}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-emerald-900/80 dark:text-emerald-200/80">
              Email: <span className="font-semibold text-emerald-950 dark:text-emerald-50">{user.email}</span>
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button render={<Link href="/tasks" />} className="font-bold">
                Go to Tasks
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
              <Button variant="outline" onClick={handleLogout} className="font-bold">
                <LogOut className="h-4 w-4 mr-1.5" />
                Sign Out
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card variant="primary" className="green-glow">
          <CardHeader className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={mode === "login" ? "default" : "outline"}
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className="font-semibold"
              >
                <LogIn className="h-4 w-4 mr-1.5" />
                Sign In
              </Button>
              <Button
                type="button"
                variant={mode === "register" ? "default" : "outline"}
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className="font-semibold"
              >
                <UserPlus className="h-4 w-4 mr-1.5" />
                Create Account
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <p className="text-sm font-medium text-red-700 dark:text-red-300 glass-floating bg-red-50/75 dark:bg-red-950/50 p-3 rounded-xl border-red-400/35">
                  {error}
                </p>
              )}

              {mode === "register" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-200/80">
                    Full Name
                  </label>
                  <Input
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Rivera"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-200/80">
                  Email
                </label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-emerald-900/80 dark:text-emerald-200/80">
                  Password
                </label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  minLength={6}
                  required
                />
              </div>

              <Button type="submit" disabled={submitting} className="w-full h-10 font-bold">
                {submitting
                  ? "Please wait..."
                  : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
