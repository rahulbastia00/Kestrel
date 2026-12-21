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
    default: "Sign in · Kestrel",
    template: "%s · Kestrel",
  },
  description: "Secure sign-in and account setup for your Kestrel organization.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={plusJakartaSans.variable}>{children}</body>
    </html>
  );
}
