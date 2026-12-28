import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";
import "./portal.css";

export const metadata: Metadata = {
  title: "ClaimDesk | Reimbursement Review",
  description: "Review volunteer reimbursement claims and record decisions.",
  icons: { icon: "/claimdesk.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
