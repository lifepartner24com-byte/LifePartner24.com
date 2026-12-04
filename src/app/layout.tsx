import type { Metadata } from "next";
import { headers } from "next/headers";
import "@fontsource-variable/cormorant-garamond";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "./globals.css";
import { AppProviders } from "@/components/AppProviders";

export const metadata: Metadata = {
  title: "Lifepartner24 Matrimony | Registration-Desk Assisted Matrimony",
  description:
    "Your Dream Partner, Our Commitment. All Hindu Castes · All Christian Denominations. Staff-assisted matrimony and Event Management in Hyderabad.",
  robots: {
    index: true,
    follow: true,
  },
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
