import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Danh sách góp ý",
};

export default function FeedbackListLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}