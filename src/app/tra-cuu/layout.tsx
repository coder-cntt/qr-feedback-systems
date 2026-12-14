import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Tra cứu ý kiến",
};

export default function LookupLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}