import type { Metadata } from "next";
import { Montserrat, Geist_Mono } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/ui/app-shell";
import { LiquidGlassFilter } from "@/components/ui/liquid-glass-filter";
import { ThemeProvider } from "@/components/theme-provider";

const montserrat = Montserrat({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Expert Assistant",
  description: "Personal Workspace · Tasks, Notes, Calendar & AI Assistant",
};

const themeInitScript = `
(function() {
  try {
    var stored = localStorage.getItem('ea-theme');
    var dark = stored === 'dark' || (!stored || stored === 'system') && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${montserrat.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col font-sans bg-liquid-canvas text-emerald-950 dark:text-emerald-50 selection:bg-emerald-200/70 selection:text-emerald-950 dark:selection:bg-emerald-500/30 dark:selection:text-emerald-50">
        <ThemeProvider>
          <LiquidGlassFilter />
          <AppShell>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
