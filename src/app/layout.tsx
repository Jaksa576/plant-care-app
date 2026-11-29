import type { Metadata } from "next";
import localFont from "next/font/local";

import "./globals.css";

const nunitoSans = localFont({
  src: [
    { path: "./fonts/nunito-sans.woff2", weight: "400" },
    { path: "./fonts/nunito-sans.woff2", weight: "500" },
    { path: "./fonts/nunito-sans.woff2", weight: "600" },
    { path: "./fonts/nunito-sans.woff2", weight: "700" },
  ],
  style: "normal",
  display: "swap",
  adjustFontFallback: "Arial",
  variable: "--font-body",
});

export const metadata: Metadata = {
  title: "Plant Care App",
  description: "A personal plant care app for tracking collections, routines, and notes.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${nunitoSans.variable} antialiased`}>{children}</body>
    </html>
  );
}
