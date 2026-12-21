import jwt, { type SignOptions } from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { Admin } from './types';

// Sem fallback hardcoded de propósito: um segredo público no repositório
// permite forjar tokens de admin válidos. Se a env var não existir, a
// aplicação quebra no boot em vez de rodar "segura" com um segredo conhecido.
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET não configurado no .env — defina uma string aleatória longa antes de iniciar a aplicação.');
}

export interface JWTPayload {
  userId: string;
  email: string;
  role: 'super_admin' | 'editor' | 'viewer';
}

export class AuthService {
  /**
   * Hash uma senha usando bcrypt
   */
  static async hashPassword(password: string): Promise<string> {
    const saltRounds = 12;
    return bcrypt.hash(password, saltRounds);
  }

  /**
   * Verificar se uma senha corresponde ao hash
   */
  static async verifyPassword(password: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(password, hashedPassword);
  }

  /**
   * Gerar token JWT
   */
  static generateToken(payload: JWTPayload): string {
    if (!JWT_SECRET) {
      throw new Error('JWT_SECRET não configurado');
    }
    return jwt.sign(payload, JWT_SECRET, {
      expiresIn: JWT_EXPIRES_IN as SignOptions['expiresIn'],
      issuer: 'gordo-salgados-admin',
      audience: 'gordo-salgados-users'
    });
  }

  /**
   * Verificar e decodificar token JWT
   */
  static verifyToken(token: string): JWTPayload | null {
    if (!JWT_SECRET) {
      console.error('JWT_SECRET não configurado');
      return null;
    }
    try {
      const decoded = jwt.verify(token, JWT_SECRET, {
        issuer: 'gordo-salgados-admin',
        audience: 'gordo-salgados-users'
      }) as JWTPayload;

      return decoded;
    } catch (error) {
      console.error('Token verification failed:', error);
      return null;
    }
  }

  static getTokenMaxAge(token: string): number {
    const decoded = jwt.decode(token);
    if (!decoded || typeof decoded === 'string' || typeof decoded.exp !== 'number') {
      throw new Error('Token JWT sem data de expiração válida.');
    }
    return Math.max(0, decoded.exp * 1000 - Date.now());
  }

  /**
   * Extrair token do header Authorization
   */
  static extractTokenFromHeader(authHeader: string | null): string | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }

    return authHeader.substring(7); // Remove 'Bearer ' prefix
  }

  /** Cria a resposta pública de login; o token é enviado apenas em cookie. */
  static createAuthResponse(admin: Admin) {
    return {
      success: true,
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role
      }
    };
  }

  /**
   * Criar resposta de erro
   */
  static createErrorResponse(message: string, statusCode = 401) {
    return {
      success: false,
      error: message,
      statusCode
    };
  }
}