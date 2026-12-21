'use client';

import { useState, useEffect, createContext, useContext, ReactNode } from 'react';
import { Admin } from '@/lib/supabase';
import { apiFetch } from '@/lib/api-client';

interface AuthContextType {
  admin: Admin | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isAuthenticated = !!admin;

  const checkAuth = async () => {
    try {
      setIsLoading(true);

      // Verificar se há token no cookie fazendo requisição para o backend.
      // apiFetch já manda credentials: 'include', essencial pro cookie
      // httpOnly viajar numa requisição cross-origin (frontend e backend
      // agora são domínios/portas diferentes).
      const response = await apiFetch('/api/auth/verify', { method: 'GET' });
      const data = await response.json();

      if (data.authenticated && data.user) {
        const adminResponse = await apiFetch(`/api/admin/${data.user.userId}`);
        if (adminResponse.ok) {
          const adminData = await adminResponse.json();
          setAdmin(adminData);
        } else {
          // Fallback: cria um admin básico a partir do token, caso a
          // rota de detalhe falhe por algum motivo.
          setAdmin({
            id: data.user.userId,
            email: data.user.email,
            name: 'Admin',
            password_hash: '',
            role: data.user.role,
            is_active: true,
          });
        }
      } else {
        setAdmin(null);
      }
    } catch (error) {
      console.error('Erro ao verificar autenticação:', error);
      setAdmin(null);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (email: string, password: string) => {
    try {
      setIsLoading(true);

      const response = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (data.success) {
        setAdmin(data.admin);
        return { success: true };
      } else {
        return { success: false, error: data.error || 'Erro no login' };
      }
    } catch (error) {
      console.error('Erro no login:', error);
      return { success: false, error: 'Erro interno do servidor' };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('Erro no logout:', error);
    } finally {
      setAdmin(null);
      setIsLoading(false);
    }
  };

  useEffect(() => {
    checkAuth();
  }, []);

  const value: AuthContextType = {
    admin,
    isLoading,
    isAuthenticated,
    login,
    logout,
    checkAuth,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
