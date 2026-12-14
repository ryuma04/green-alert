import type { Metadata } from "next";
import { Suspense } from "react";
import { Bricolage_Grotesque, JetBrains_Mono, Outfit } from "next/font/google";
import "./globals.css";
import { TopNav } from "@/components/TopNav";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  weight: ["700", "800"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["500", "700"],
});

export const metadata: Metadata = {
  title: "GreenAlert · Golden-Hour Ambulance Routing (Mumbai)",
  description:
    "Identifying the hospital that is clinically ready, not merely the nearest. Mumbai Golden-Hour Emergency Dispatch.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${outfit.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Suspense fallback={<div className="h-[84px]" />}>
          <TopNav />
        </Suspense>
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-6 pb-16 pt-4">
          {children}
        </main>
      </body>
    </html>
  );
}
