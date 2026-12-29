import type { Metadata } from "next";
import "./globals.css";
import "./planner.css";
export const metadata: Metadata = {
  title: "Future You Now",
  description: "A little space for the life you are making.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
