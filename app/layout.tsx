import type { Metadata } from "next";
import { Fraunces, Inter } from "next/font/google";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { isSitePublic, siteOrigin } from "@/lib/site";
import { VisitCount } from "@/components/site/VisitCount";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz", "SOFT", "WONK"],
});

export async function generateMetadata(): Promise<Metadata> {
  const sitePublic = isSitePublic();
  return {
    metadataBase: new URL(siteOrigin()),
    title: "The Empty Seat",
    description:
      "Who is ahead in robotaxis: fleets, cities, miles and rides for each operator, every figure sourced and dated.",
    ...(sitePublic
      ? {}
      : {
          robots: {
            index: false,
            follow: false,
            noarchive: true,
          },
        }),
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
          <TooltipProvider>{children}</TooltipProvider>
          <VisitCount />
        </body>
    </html>
  );
}
