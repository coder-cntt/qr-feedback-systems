import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Đăng nhập quản trị",
};

export default function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}