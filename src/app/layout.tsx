import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: "Video Generation AI — Property Video Generator",
  description:
    "Enterprise-grade SaaS platform for generating property marketing videos using AI. Convert raw property details into professional videos with Kannada TTS, subtitles, and social media content.",
  keywords: [
    "real estate",
    "property video",
    "AI video generator",
    "Kannada TTS",
    "property marketing",
    "Instagram reels",
    "real estate marketing",
  ],
  authors: [{ name: "Video Generation AI" }],
  openGraph: {
    type: "website",
    title: "Video Generation AI — Property Video Generator",
    description:
      "Convert raw property details into professional marketing videos with AI.",
    siteName: "Video Generation AI",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable} suppressHydrationWarning>
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&family=Lato:wght@400;700&family=Montserrat:wght@400;700&family=Open+Sans:wght@400;700&family=Oswald:wght@400;700&family=Playfair+Display:wght@400;700&family=Poppins:wght@400;700&family=Raleway:wght@400;700&family=Roboto:wght@400;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="font-sans antialiased">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
