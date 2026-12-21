import { Router, Request, Response } from 'express';
import { adminService } from '../lib/supabase';
import { AuthService } from '../lib/auth';
import { checkRateLimit, getClientIp } from '../lib/rate-limit';
import { getAdminFromRequest } from '../middleware/require-admin';
import type { Admin } from '../lib/types';

const router = Router();
const isProd = process.env.NODE_ENV === 'production';

/**
 * Opções do cookie de sessão.
 *
 * O original (Next.js, tudo no mesmo domínio) usava `sameSite: 'strict'`.
 * Isso NÃO funciona mais: frontend e backend agora são origens diferentes
 * (ex: app.seudominio.com e api.seudominio.com, ou localhost:3000 e
 * localhost:3333 em dev). Um cookie `Strict` nunca é enviado numa
 * requisição cross-site, então o login pareceria funcionar (o backend
 * seta o cookie) mas toda chamada seguinte voltaria 401 (o navegador
 * nunca reenvia o cookie). Em produção isso significa `SameSite=None` +
 * `Secure` (exigido pelo navegador sempre que SameSite=None); em
 * desenvolvimento local, portas diferentes ainda contam como "same-site"
 * (mesmo domínio-base `localhost`), então `Lax` já basta e evita exigir
 * HTTPS local.
 */
function cookieOptions() {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
  };
}

router.post('/auth/login', async (req: Request, res: Response) => {
  // 10 tentativas a cada 15 minutos por IP.
  const ip = getClientIp(req);
  const rateLimit = checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000);
  if (!rateLimit.allowed) {
    res.set('Retry-After', String(rateLimit.resetInSeconds));
    return res
      .status(429)
      .json(AuthService.createErrorResponse('Muitas tentativas de login. Tente novamente mais tarde.', 429));
  }

  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json(AuthService.createErrorResponse('Email e senha são obrigatórios'));
    }

    let admin: Admin | null;
    try {
      admin = await adminService.getByEmail(email);
    } catch (error) {
      console.error('Erro ao consultar admin durante o login:', error);
      return res.status(500).json(AuthService.createErrorResponse('Erro interno do servidor', 500));
    }

    if (!admin) {
      return res.status(401).json(AuthService.createErrorResponse('Credenciais inválidas'));
    }

    if (!admin.is_active) {
      return res.status(401).json(AuthService.createErrorResponse('Conta desativada'));
    }

    const isValidPassword = await AuthService.verifyPassword(password, admin.password_hash);
    if (!isValidPassword) {
      return res.status(401).json(AuthService.createErrorResponse('Credenciais inválidas'));
    }

    await adminService.updateLastLogin(admin.id);

    const token = AuthService.generateToken({
      userId: admin.id,
      email: admin.email,
      role: admin.role,
    });
    res.cookie('auth-token', token, {
      ...cookieOptions(),
      maxAge: AuthService.getTokenMaxAge(token),
    });
    return res.json(AuthService.createAuthResponse(admin));
  } catch (error) {
    return res.status(500).json(AuthService.createErrorResponse('Erro interno do servidor'));
  }
});

router.post('/auth/logout', (_req: Request, res: Response) => {
  res.cookie('auth-token', '', { ...cookieOptions(), maxAge: 0 });
  return res.json({ success: true, message: 'Logout realizado com sucesso' });
});

router.get('/auth/verify', (req: Request, res: Response) => {
  const token = req.cookies?.['auth-token'];
  if (!token) {
    return res.status(401).json({ authenticated: false, message: 'Token não encontrado' });
  }

  const payload = AuthService.verifyToken(token);
  if (!payload) {
    return res.status(401).json({ authenticated: false, message: 'Token inválido ou expirado' });
  }

  return res.json({ authenticated: true, user: payload });
});

// GET /api/admin/:id -> dados públicos de UM admin (usado pelo checkAuth do frontend)
router.get('/admin/:id', async (req: Request, res: Response) => {
  const requester = getAdminFromRequest(req);
  if (!requester) return res.status(401).json({ error: 'Não autenticado.' });

  try {
    const { id } = req.params;
    if (requester.userId !== id && requester.role !== 'super_admin') {
      return res.status(403).json({ error: 'Sem permissão.' });
    }

    const admin = await adminService.getById(id);
    const { password_hash: _omit, ...safeAdmin } = admin;
    return res.json(safeAdmin);
  } catch {
    return res.status(404).json({ error: 'Admin não encontrado.' });
  }
});

export default router;
