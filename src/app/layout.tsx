import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/playfair-display";
import "@fontsource-variable/inter";
import "./globals.css";
import { AppProviders } from "@/components/AppProviders";

export const metadata: Metadata = {
  title: "Lifepartner24.com Matrimony | Find Your Life Partner With Confidence",
  description:
    "A trusted, privacy-first matrimonial platform in Hyderabad bringing compatible individuals and families together. All Hindu castes, all Christian denominations. Event Management services also available.",
  icons: {
    icon: "/brand/logo.jpg",
    apple: "/brand/logo.jpg",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f6ed",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hdrs = await headers();
  const nonce = hdrs.get("x-nonce") ?? undefined;

  return (
    <html lang="en" suppressHydrationWarning>
      <body data-csp-nonce={nonce ? "active" : undefined}>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
