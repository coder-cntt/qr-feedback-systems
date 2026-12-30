import { NextRequest, NextResponse } from "next/server";

import {
  authenticateCredentials,
  createAuthSession,
} from "@/lib/auth";

import { callAppsScript } from "@/lib/app-script";

type LoginRateLimitResponse = {
  success: boolean;
  allowed: boolean;
  retryAfterSeconds?: number;
};

export async function POST(request: NextRequest) {
  try {
    const origin = request.headers.get("origin");

    if (
      origin &&
      origin !== new URL(request.url).origin
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Nguồn yêu cầu không hợp lệ.",
        },
        { status: 403 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Dữ liệu gửi lên không hợp lệ.",
        },
        { status: 400 }
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Dữ liệu gửi lên không hợp lệ.",
        },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    const username =
      typeof data.username === "string"
        ? data.username.trim().toLowerCase()
        : "";

    const password =
      typeof data.password === "string"
        ? data.password
        : "";

    if (
      !username ||
      username.length > 100 ||
      !password ||
      password.length > 1024
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Tên đăng nhập hoặc mật khẩu không hợp lệ.",
        },
        { status: 400 }
      );
    }

    // Lấy IP từ header do hạ tầng hosting chuyển tiếp.
    const forwardedFor =
      request.headers.get("x-forwarded-for");

    const ip =
      request.headers.get("x-real-ip") ||
      forwardedFor?.split(",")[0].trim() ||
      "";

    // Kiểm tra giới hạn đăng nhập.
    const rateLimit =
      await callAppsScript<LoginRateLimitResponse>(
        "checkLoginRateLimit",
        {
          username,
          ip,
        }
      );

    if (!rateLimit.success) {
      throw new Error("Unable to check login rate limit.");
    }

    if (!rateLimit.allowed) {
      const retryAfter =
        rateLimit.retryAfterSeconds || 900;

      return NextResponse.json(
        {
          success: false,
          message: "Bạn đã đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.",
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(retryAfter),
          },
        }
      );
    }

    // Xác thực tài khoản.
    const user = await authenticateCredentials(
      username,
      password
    );

    if (!user) {
      // Ghi nhận lần đăng nhập thất bại.
      await callAppsScript(
        "recordLoginFailure",
        {
          username,
          ip,
        }
      );

      return NextResponse.json(
        {
          success: false,
          message: "Tên đăng nhập hoặc mật khẩu không chính xác.",
        },
        { status: 401 }
      );
    }

    // Đăng nhập thành công: xóa bộ đếm sai theo username.
    await callAppsScript(
      "clearLoginFailures",
      {
        username,
      }
    );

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
        message: "Hệ thống đang gặp sự cố nên chưa thể đăng nhập. Vui lòng thử lại sau.",
      },
      { status: 500 }
    );
  }
}