import type { Metadata } from "next";
import { Inter, Source_Serif_4, JetBrains_Mono } from "next/font/google";
import "./globals.css";

import { ThemeProvider } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

const fontSans = Inter({
  subsets: ["latin", "greek"],
  variable: "--font-sans",
});

const fontSerif = Source_Serif_4({
  subsets: ["latin", "greek"],
  variable: "--font-serif",
});

const fontMono = JetBrains_Mono({
  subsets: ["latin", "greek"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "SolviScope-Mixtures | Solvent-Antisolvent Ranking Platform",
  description: "Rank-order solvent and solvent-antisolvent pairs with SolviScope-Mixtures.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={cn("font-sans", fontSans.variable)}>
      <body className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
