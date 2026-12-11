
import { NextRequest, NextResponse } from "next/server";

import {
  authenticateCredentials,
  createAuthSession,
} from "@/lib/auth";

// export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    // Kiểm tra Origin để hạn chế request đăng nhập giả mạo.
    const origin = request.headers.get("origin");

    if (
      origin &&
      origin !== new URL(request.url).origin
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid request origin.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();

    const username =
      typeof body.username === "string"
        ? body.username
        : "";

    const password =
      typeof body.password === "string"
        ? body.password
        : "";

    if (!username.trim() || !password) {
      return NextResponse.json(
        {
          success: false,
          message: "Vui lòng nhập tên đăng nhập và mật khẩu.",
        },
        { status: 400 }
      );
    }

    const user = await authenticateCredentials(
      username,
      password
    );

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
        },
        { status: 401 }
      );
    }

    await createAuthSession(user);

    return NextResponse.json({
      success: true,
      message: "Đăng nhập thành công.",
      user: {
        userId: user.userId,
        username: user.username,
        fullName: user.fullName,
        role: user.role,
      },
    });
  } catch (error) {
    console.error("Login API error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Không thể xử lý đăng nhập. Vui lòng thử lại.",
      },
      { status: 500 }
    );
  }
}
