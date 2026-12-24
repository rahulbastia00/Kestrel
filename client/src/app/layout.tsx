import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-kestrel",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Kestrel",
    template: "%s · Kestrel",
  },
  description: "Organization-scoped meetings, collaboration, and workspace administration.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={plusJakartaSans.variable}>{children}</body>
    </html>
  );
}
