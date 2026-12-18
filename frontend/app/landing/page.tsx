import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CheckSquare,
  FileText,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const features = [
  {
    title: "Smart Task Grid",
    description:
      "Capture priorities, track status from todo to done, and keep daily execution sharp.",
    icon: CheckSquare,
    tag: "Productivity",
  },
  {
    title: "Structured Notes",
    description:
      "Write fast markdown-ready notes tagged by topic and prepared for Day 2 AI retrieval.",
    icon: FileText,
    tag: "Knowledge",
  },
  {
    title: "Upcoming Events",
    description:
      "Keep deadlines, study sessions, and workshop milestones visible on a single timeline.",
    icon: CalendarClock,
    tag: "Schedule",
  },
];

export default function LandingPage() {
  return (
    <div className="space-y-12 py-4">
      {/* Hero Section with Spatial Liquid Glass + Ambient Emerald Glow */}
      <section className="relative overflow-hidden rounded-3xl p-8 md:p-12 glass-primary green-glow">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 -right-24 h-72 w-72 rounded-full bg-emerald-400/25 dark:bg-emerald-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-green-300/25 dark:bg-emerald-400/15 blur-3xl"
        />

        <div className="relative z-10 max-w-3xl space-y-6">
          <Badge variant="secondary" className="px-3 py-1 text-xs font-bold uppercase tracking-wider">
            <Sparkles className="h-3.5 w-3.5 mr-1.5 text-emerald-700 dark:text-emerald-300" />
            Expert Assistant · Build Edition
          </Badge>

          <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 leading-[1.1]">
            Organize your work with{" "}
            <span className="rounded-xl bg-emerald-200/55 dark:bg-emerald-500/25 px-2.5 py-0.5 text-emerald-950 dark:text-emerald-100 backdrop-blur-xs border border-emerald-400/30">
              clarity &amp; speed.
            </span>
          </h1>

          <p className="text-base md:text-lg text-emerald-900/80 dark:text-emerald-100/80 max-w-2xl leading-relaxed">
            One unified spatial workspace for tasks, notes, calendar events, and AI-powered
            assistance—built with Next.js, FastAPI, and MongoDB Atlas.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Button render={<Link href="/auth?mode=register" />} className="h-11 px-6 font-bold">
              Sign Up Free
              <ArrowRight className="h-4 w-4 ml-2" />
            </Button>

            <Button variant="outline" render={<Link href="/auth" />} className="h-11 px-6 font-bold">
              Sign In
            </Button>
          </div>
        </div>
      </section>

      {/* Bento Grid Highlights */}
      <section className="space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50">
            Built for Focused Execution
          </h2>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            3 Core Modules
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {features.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.title} variant="secondary" className="glass-interactive">
                <CardHeader className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge variant="outline" className="font-semibold">
                      {feature.tag}
                    </Badge>
                  </div>
                  <CardTitle className="text-lg font-bold text-emerald-950 dark:text-emerald-50">
                    {feature.title}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 leading-relaxed">
                    {feature.description}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* Bottom Trust / Stack Strip */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <Card variant="secondary" className="glass-interactive">
          <CardContent className="p-6 flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-emerald-950 dark:text-emerald-50">FastAPI + Async MongoDB</h3>
              <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
                Real-time persistence powered by Pydantic validation and PyMongo Async.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card variant="secondary" className="glass-interactive">
          <CardContent className="p-6 flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100/80 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-emerald-950 dark:text-emerald-50">Ready for AI Workflows</h3>
              <p className="text-sm text-emerald-900/75 dark:text-emerald-200/75 mt-1">
                Cleanly structured types and modular routes ready for Day 2 RAG &amp; chat.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
