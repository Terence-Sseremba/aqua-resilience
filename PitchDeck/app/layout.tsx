import type { Metadata, Viewport } from "next";
import { fontVariableClasses } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "AquaResilience — Competition Pitch",
  description:
    "AquaResilience is a community-driven water resilience platform that helps communities anticipate water shortages, manage available resources and coordinate preparedness actions.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
  openGraph: {
    title: "AquaResilience — Competition Pitch",
    description:
      "A community-driven water resilience platform that helps communities anticipate water shortages, manage available resources and coordinate preparedness actions.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#041018",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${fontVariableClasses} h-full antialiased`}
    >
      <body className="h-full overflow-hidden bg-ink text-cream">{children}</body>
    </html>
  );
}
