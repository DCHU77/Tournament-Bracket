import type { ReactNode } from "react";
import "./globals.css";

export const metadata = { title: "League Tournament Bracket" };

// The outer shell that wraps every page on the site.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
