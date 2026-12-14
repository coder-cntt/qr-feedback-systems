import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Quản lý hòm thư QR",
};

export default function FeedbackListLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}