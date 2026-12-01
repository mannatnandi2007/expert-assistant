"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  theme: ThemeMode;
  resolvedTheme: ResolvedTheme;
  setTheme: (next: ThemeMode, origin?: { x: number; y: number }) => void;
  toggleTheme: (e?: React.MouseEvent<HTMLElement>) => void;
}

const STORAGE_KEY = "ea-theme";
const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function applyDomTheme(resolved: ResolvedTheme) {
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("light");
  const [waveOrigin, setWaveOrigin] = useState<{ x: number; y: number; active: boolean; target: ResolvedTheme } | null>(null);
  const animRef = useRef<number | null>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const stored = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
    const initial: ThemeMode =
      stored === "light" || stored === "dark" || stored === "system" ? stored : "system";
    const resolved = initial === "system" ? getSystemTheme() : initial;
    setThemeState(initial);
    setResolvedTheme(resolved);
    applyDomTheme(resolved);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystemChange = () => {
      const currentStored = localStorage.getItem(STORAGE_KEY) as ThemeMode | null;
      if (!currentStored || currentStored === "system") {
        const nextResolved = getSystemTheme();
        setResolvedTheme(nextResolved);
        applyDomTheme(nextResolved);
      }
    };
    media.addEventListener("change", onSystemChange);
    return () => media.removeEventListener("change", onSystemChange);
  }, []);

  const runLiquidWarp = useCallback(
    (nextMode: ThemeMode, nextResolved: ResolvedTheme, origin?: { x: number; y: number }) => {
      const prefersReduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const commitTheme = () => {
        localStorage.setItem(STORAGE_KEY, nextMode);
        setThemeState(nextMode);
        setResolvedTheme(nextResolved);
        applyDomTheme(nextResolved);
      };

      if (prefersReduced || nextResolved === resolvedTheme) {
        commitTheme();
        return;
      }

      if (animRef.current) cancelAnimationFrame(animRef.current);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);

      const x = origin?.x ?? window.innerWidth / 2;
      const y = origin?.y ?? window.innerHeight / 2;
      const maxRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      );

      const root = document.documentElement;
      const disp = document.getElementById("liquid-theme-displacement");
      const turb = document.getElementById("liquid-theme-turbulence");
      const duration = 700;
      const start = performance.now();

      root.style.filter = "url(#liquid-theme-warp)";
      setWaveOrigin({ x, y, active: true, target: nextResolved });

      const step = (now: number) => {
        const elapsed = now - start;
        const t = Math.min(elapsed / duration, 1);
        // Smooth bell curve: 0 -> peak 26 -> 0
        const intensity = Math.sin(t * Math.PI) * 26;
        if (disp) disp.setAttribute("scale", intensity.toFixed(2));
        if (turb) {
          const freqX = 0.01 + Math.sin(t * Math.PI) * 0.006;
          const freqY = 0.015 + Math.sin(t * Math.PI) * 0.008;
          turb.setAttribute("baseFrequency", `${freqX.toFixed(4)} ${freqY.toFixed(4)}`);
        }

        if (t < 1) {
          animRef.current = requestAnimationFrame(step);
        } else {
          if (disp) disp.setAttribute("scale", "0");
          root.style.filter = "";
          setWaveOrigin(null);
          animRef.current = null;
        }
      };

      animRef.current = requestAnimationFrame(step);

      const docWithVT = document as Document & {
        startViewTransition?: (cb: () => void) => { ready: Promise<void> };
      };

      if (typeof docWithVT.startViewTransition === "function") {
        const transition = docWithVT.startViewTransition(() => {
          commitTheme();
        });
        transition.ready
          .then(() => {
            document.documentElement.animate(
              {
                clipPath: [
                  `circle(0px at ${x}px ${y}px)`,
                  `circle(${maxRadius}px at ${x}px ${y}px)`,
                ],
              },
              {
                duration,
                easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                pseudoElement: "::view-transition-new(root)",
              }
            );
          })
          .catch(() => {
            // View transition aborted or unsupported pseudoElement
          });
      } else {
        timeoutRef.current = setTimeout(() => {
          commitTheme();
        }, 260);
      }
    },
    [resolvedTheme]
  );

  const setTheme = useCallback(
    (next: ThemeMode, origin?: { x: number; y: number }) => {
      const nextResolved: ResolvedTheme = next === "system" ? getSystemTheme() : next;
      runLiquidWarp(next, nextResolved, origin);
    },
    [runLiquidWarp]
  );

  const toggleTheme = useCallback(
    (e?: React.MouseEvent<HTMLElement>) => {
      const next: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
      const rect = e?.currentTarget?.getBoundingClientRect();
      const origin = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : undefined;
      runLiquidWarp(next, next, origin);
    },
    [resolvedTheme, runLiquidWarp]
  );

  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme, toggleTheme }}>
      {children}
      {waveOrigin?.active && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[100] overflow-hidden"
        >
          <span
            className="liquid-wave-ring"
            style={{
              left: `${waveOrigin.x}px`,
              top: `${waveOrigin.y}px`,
            }}
          />
        </div>
      )}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return ctx;
}
