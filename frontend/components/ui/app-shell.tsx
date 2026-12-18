"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CheckSquare,
  FileText,
  Calendar,
  MessageSquare,
  Settings,
  Sparkles,
  Menu,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useTheme } from "@/components/theme-provider";

const navItems = [
  { href: "/tasks", label: "Tasks", icon: CheckSquare },
  { href: "/notes", label: "Notes", icon: FileText },
  { href: "/events", label: "Calendar", icon: Calendar },
  { href: "/chat", label: "AI Assistant", icon: MessageSquare },
  { href: "/settings", label: "Settings", icon: Settings },
];

function NavLinks({
  pathname,
  collapsed = false,
  closeOnSelect = false,
}: {
  pathname: string;
  collapsed?: boolean;
  closeOnSelect?: boolean;
}) {
  return (
    <nav className="flex flex-col gap-1.5">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href;
        const linkClassName = `group relative flex items-center ${
          collapsed ? "justify-center px-2.5" : "gap-3 px-3.5"
        } rounded-xl py-2.5 text-sm font-semibold transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          active
            ? "bg-emerald-500/18 dark:bg-emerald-500/22 text-emerald-950 dark:text-emerald-50 border border-emerald-500/35 shadow-[0_6px_18px_-4px_rgba(16,185,129,0.28),inset_0_1px_0_rgba(255,255,255,0.9)] dark:shadow-[0_6px_18px_-4px_rgba(16,185,129,0.35),inset_0_1px_0_rgba(255,255,255,0.12)]"
            : "text-emerald-950/75 dark:text-emerald-100/75 border border-transparent hover:bg-white/70 dark:hover:bg-white/10 hover:border-emerald-500/20 hover:text-emerald-950 dark:hover:text-emerald-50 hover:shadow-[0_4px_14px_-4px_rgba(6,78,59,0.08),inset_0_1px_0_rgba(255,255,255,0.85)] dark:hover:shadow-[0_4px_14px_-4px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.08)]"
        }`;

        const content = (
          <>
            <Icon
              className={`h-4 w-4 shrink-0 transition-transform duration-300 group-hover:scale-110 ${
                active
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-emerald-800/75 dark:text-emerald-300/75"
              }`}
            />
            {!collapsed && <span className="truncate">{item.label}</span>}
            {collapsed && (
              <span
                role="tooltip"
                className="pointer-events-none absolute left-full ml-3 z-50 whitespace-nowrap rounded-xl px-2.5 py-1 text-xs font-semibold text-emerald-950 dark:text-emerald-50 glass-floating opacity-0 translate-x-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-x-0"
              >
                {item.label}
              </span>
            )}
          </>
        );

        if (closeOnSelect) {
          return (
            <DialogClose
              key={item.href}
              render={<Link href={item.href} className={linkClassName} />}
            >
              {content}
            </DialogClose>
          );
        }

        return (
          <Link
            key={item.href}
            href={item.href}
            className={linkClassName}
            title={collapsed ? item.label : undefined}
          >
            {content}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [sidebarJiggle, setSidebarJiggle] = useState(false);
  const { resolvedTheme, toggleTheme } = useTheme();
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Subtle buoyant scroll inertia & follow-through across glass cards
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    let lastY = window.scrollY;
    let rafId: number | null = null;
    const root = document.documentElement;

    const resetInertia = () => {
      root.style.setProperty("--scroll-inertia", "0");
      root.style.setProperty("--scroll-squash", "0");
    };

    const onScroll = () => {
      const currentY = window.scrollY;
      const delta = currentY - lastY;
      lastY = currentY;

      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const clamped = Math.max(-4.5, Math.min(4.5, delta * 0.16));
        const squash = Math.min(0.008, Math.abs(delta) * 0.00035);
        root.style.setProperty("--scroll-inertia", clamped.toFixed(2));
        root.style.setProperty("--scroll-squash", squash.toFixed(4));
      });

      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      settleTimerRef.current = setTimeout(resetInertia, 130);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) cancelAnimationFrame(rafId);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      resetInertia();
    };
  }, []);

  const handleToggleSidebar = () => {
    setCollapsed((prev) => !prev);
    setSidebarJiggle(true);
    setTimeout(() => setSidebarJiggle(false), 450);
  };

  const showSidebar =
    pathname !== "/" && pathname !== "/landing" && pathname !== "/auth";

  return (
    <div className="min-h-screen flex bg-liquid-canvas text-emerald-950 dark:text-emerald-50">
      {/* Fixed Desktop Liquid-Glass Morphing Sidebar */}
      {showSidebar && (
      <aside
        className={`hidden md:flex md:sticky md:top-3 md:h-[calc(100vh-1.5rem)] md:overflow-y-auto flex-col shrink-0 m-3 mr-0 rounded-2xl glass-primary transition-[width] duration-450 ease-[cubic-bezier(0.34,1.56,0.64,1)] ${
          collapsed ? "w-[76px] p-3" : "w-64 p-4"
        } ${sidebarJiggle ? "liquid-jiggle" : ""}`}
      >
        <div
          className={`flex ${
            collapsed
              ? "flex-col items-center gap-2"
              : "items-center justify-between px-1"
          } py-2 mb-4`}
        >
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600/90 text-white shadow-[0_6px_16px_-3px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.45)] transition-transform duration-300 hover:scale-105 active:scale-95">
              <Sparkles className="h-4 w-4" />
            </div>
            {!collapsed && (
              <span className="font-bold text-base tracking-tight text-emerald-950 dark:text-emerald-50 truncate">
                Expert Assistant
              </span>
            )}
          </Link>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleToggleSidebar}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="text-emerald-900/70 dark:text-emerald-200/75 hover:text-emerald-950 dark:hover:text-emerald-50 shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        </div>

        <NavLinks pathname={pathname} collapsed={collapsed} />
      </aside>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Floating Glass Header */}
        <header className="sticky top-3 z-30 mx-3 md:mx-6 mt-3 h-14 rounded-2xl glass-primary px-4 md:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {showSidebar ? (
            <Dialog>
              <DialogTrigger
                render={
                  <Button
                    variant="outline"
                    size="icon"
                    className="md:hidden"
                    aria-label="Open navigation menu"
                  />
                }
              >
                <Menu className="h-4 w-4 text-emerald-950 dark:text-emerald-50" />
              </DialogTrigger>
              <DialogContent className="top-3 left-3 h-[calc(100%-1.5rem)] w-68 max-w-[82vw] translate-x-0 translate-y-0 rounded-2xl glass-floating p-4 sm:max-w-68 content-start">
                <DialogHeader className="mb-2">
                  <DialogTitle className="flex items-center gap-2.5 px-2 py-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-600/90 text-white shadow-[0_6px_16px_-3px_rgba(16,185,129,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <span className="font-bold text-lg tracking-tight text-emerald-950 dark:text-emerald-50">
                      Expert Assistant
                    </span>
                  </DialogTitle>
                </DialogHeader>
                <NavLinks pathname={pathname} closeOnSelect />
              </DialogContent>
            </Dialog>
            ) : (
              <Link href="/" className="flex items-center gap-2 font-bold text-sm text-emerald-950 dark:text-emerald-50">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-600/90 text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <span>Expert Assistant</span>
              </Link>
            )}
            <span className="font-semibold text-sm text-emerald-950/80 dark:text-emerald-100/85">
              Personal Workspace
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={toggleTheme}
              aria-label={
                resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              title={
                resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              className="rounded-xl"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4 w-4 text-emerald-300" />
              ) : (
                <Moon className="h-4 w-4 text-emerald-800" />
              )}
            </Button>
            <Button size="sm" render={<Link href="/auth" />} className="font-bold">
              Account
            </Button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-8 max-w-6xl w-full mx-auto liquid-enter">
          {children}
        </main>
      </div>
    </div>
  );
}
