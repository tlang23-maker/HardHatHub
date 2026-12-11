import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "Hammer — The Construction Network", description: "The social, professional, and opportunity network for everyone in construction." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
