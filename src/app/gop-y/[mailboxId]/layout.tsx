import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Gửi ý kiến đóng góp",
};

export default function FeedbackLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}