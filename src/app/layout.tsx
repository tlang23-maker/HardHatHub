import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "HardHatHub — The Construction Network", description: "The professional network for everyone who builds." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
