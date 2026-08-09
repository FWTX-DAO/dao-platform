import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist_Mono } from "next/font/google";
import "./globals.css";

const mono = Geist_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
});

const title = "Fort Worth Talent Network | FWTX DAO";
const description =
  "Join the FWTX DAO talent network for builders, technologists, creatives, and civic innovators shaping Fort Worth's next 25 years.";

export const viewport: Viewport = {
  themeColor: "#0A0F1C",
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host?.includes("localhost") ? "http" : "https");
  const metadataBase = new URL(
    host ? `${protocol}://${host}` : process.env.PUBLIC_SITE_URL ?? "http://localhost:3000",
  );

  return {
    metadataBase,
    title: {
      default: title,
      template: "%s | FWTX DAO",
    },
    description,
    applicationName: "FWTX DAO",
    authors: [{ name: "FWTX DAO", url: "https://fwtx.city/" }],
    creator: "FWTX DAO",
    publisher: "FWTX DAO",
    keywords: [
      "Fort Worth",
      "FWTX DAO",
      "talent network",
      "civic innovation",
      "technology",
      "Web3",
      "builders",
      "workforce development",
      "Texas",
    ],
    alternates: { canonical: "https://talent.fwtx.city/" },
    robots: { index: true, follow: true },
    icons: {
      icon: [{ url: "https://fwtx.city/logo.svg", type: "image/svg+xml" }],
      shortcut: ["https://fwtx.city/logo.svg"],
      apple: [{ url: "https://fwtx.city/logo.svg", sizes: "180x180" }],
    },
    openGraph: {
      type: "website",
      url: "https://talent.fwtx.city/",
      siteName: "FWTX DAO",
      locale: "en_US",
      title,
      description,
      images: [{ url: "/og-terminal.png", width: 1536, height: 1024, alt: "Fort Worth Talent Network terminal" }],
    },
    twitter: {
      card: "summary_large_image",
      site: "@FWTX_DAO",
      creator: "@FWTX_DAO",
      title,
      description,
      images: ["/og-terminal.png"],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={mono.variable}>{children}</body>
    </html>
  );
}
