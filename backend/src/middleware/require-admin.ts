import { Request, Response, NextFunction } from "express";
import { AuthService, JWTPayload } from "../lib/auth";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      admin?: JWTPayload;
    }
  }
}

export function getAdminFromRequest(req: Request): JWTPayload | null {
  const token = req.cookies?.["auth-token"];
  if (!token) return null;
  return AuthService.verifyToken(token);
}

/** Bloqueia a rota se não houver um cookie de admin válido. Anexa req.admin. */
export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const admin = getAdminFromRequest(req);
  if (!admin) return res.status(401).json({ error: "Não autenticado." });
  req.admin = admin;
  next();
}

/**
 * Bloqueia a rota se não houver admin autenticado (401) OU se a role
 * não estiver na lista permitida (403). Separar os dois status foi uma
 * correção feita depois que os testes de integração acusaram as duas
 * situações caindo em 403 na versão anterior (Next.js).
 */
export function requireRole(...roles: JWTPayload["role"][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const admin = getAdminFromRequest(req);
    if (!admin) return res.status(401).json({ error: "Não autenticado." });
    if (!roles.includes(admin.role)) {
      return res
        .status(403)
        .json({ error: "Você não tem permissão para esta ação." });
    }
    req.admin = admin;
    next();
  };
}
