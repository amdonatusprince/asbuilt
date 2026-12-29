import type { Metadata, Viewport } from "next";
import { B612, Besley } from "next/font/google";
import { connection } from "next/server";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

// Airbus commissioned B612 for reading instruments in a cockpit, which suits engineers checking numbers.
const b612 = B612({ variable: "--font-b612", subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"] });

// A Clarendon, the letters cast into machine nameplates. Headlines only.
const besley = Besley({ variable: "--font-besley", subsets: ["latin"], weight: "400" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Asbuilt", template: "%s – Asbuilt" },
  description: "The AI execution layer for mission-critical industries. Asbuilt learns how your teams handle requests, and earns the right to act.",
};
export const viewport: Viewport = { themeColor: "#0e1215" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Each response needs its own security nonce, so no page is built ahead of time.
  await connection();
  return (
    <html lang="en" className={`${b612.variable} ${besley.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        {children}
        <Toaster />
      </body>
    </html>
  );
}
