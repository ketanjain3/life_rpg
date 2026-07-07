import type { Metadata } from "next";
import { Oswald, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

// Condensed uppercase display face for the HUD headers.
const display = Oswald({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const sans = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Reflect — System",
  description: "A journal and thought-pattern tracker.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full dark">
      <body
        className={`${display.variable} ${sans.variable} ${mono.variable} font-sans min-h-screen bg-void text-ink antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
