import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./globals.css";
import TopNav from "./components/TopNav";

export const metadata: Metadata = {
  title: "uiprobe test site",
  description: "Multi-page Next.js test app for uiprobe — intentionally buggy.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TopNav />
        {children}
      </body>
    </html>
  );
}
