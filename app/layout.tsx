import type { Metadata } from "next";
import { Geist, Geist_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const sourceSerif = Source_Serif_4({
  variable: "--font-source-serif",
  subsets: ["latin"],
});

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL}`
    : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl.startsWith("http") ? siteUrl : `https://${siteUrl}`),
  title: {
    default: "NorthPole",
    template: "%s · NorthPole",
  },
  description: "AI conversations disappear. Knowledge shouldn't.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.svg",
    apple: "/favicon.svg",
  },
  openGraph: {
    title: "NorthPole",
    description: "AI conversations disappear. Knowledge shouldn't.",
    url: "/",
    siteName: "NorthPole",
    locale: "en_US",
    type: "website",
    images: [
      {
        url: "/northpole-og.webp",
        width: 1672,
        height: 941,
        type: "image/webp",
        alt: "NorthPole — AI conversations disappear. Knowledge shouldn't.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "NorthPole",
    description: "AI conversations disappear. Knowledge shouldn't.",
    images: [
      {
        url: "/northpole-og.webp",
        width: 1672,
        height: 941,
        alt: "NorthPole — AI conversations disappear. Knowledge shouldn't.",
      },
    ],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} ${sourceSerif.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
