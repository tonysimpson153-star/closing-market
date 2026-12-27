import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { User } from "../../drizzle/schema";
import jwt from "jsonwebtoken";
import { getUserById } from "../db";
import { ENV } from "./env";
import { sdk } from "./sdk";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: User | null;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let user: User | null = null;

  try {
    const authHeader = opts.req.headers["authorization"];
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      const decoded = jwt.verify(token, ENV.jwtSecret) as { userId: number };
      if (decoded?.userId) {
        user = await getUserById(decoded.userId);
        // 탈퇴했거나 정지된 계정의 토큰은 만료 전이라도 즉시 무효화
        if (user?.deletedAt || user?.suspendedAt) {
          user = null;
        }
      }
    }
  } catch {
    // 커스텀 JWT가 아니면 아래의 세션 쿠키 인증으로 시도합니다.
  }

  if (!user) {
    try {
      const cookieUser = await sdk.authenticateRequest(opts.req);
      if (!cookieUser.deletedAt && !cookieUser.suspendedAt) {
        user = cookieUser;
      }
    } catch {
      // 토큰·쿠키가 없거나 유효하지 않은 경우 공개 API는 user=null로 처리
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
