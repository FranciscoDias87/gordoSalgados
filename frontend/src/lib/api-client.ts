/**
 * Todo o frontend fala com o backend através daqui — nunca com fetch()
 * direto pra caminhos relativos tipo '/api/...', porque agora o backend
 * é outro serviço, em outro domínio (ex: api.seudominio.com em produção,
 * localhost:3333 em desenvolvimento).
 *
 * `credentials: 'include'` é obrigatório em toda chamada: é isso que
 * faz o navegador mandar o cookie httpOnly de autenticação numa
 * requisição cross-origin. Sem isso, o login pareceria funcionar mas
 * toda rota protegida voltaria 401.
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3333';

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  return fetch(`${API_BASE_URL}${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });
}

/** Atalho que já faz o .json() e lança erro com a mensagem do backend em caso de falha. */
export async function apiJson<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, options);
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data &&
      typeof data === 'object' &&
      'error' in data &&
      typeof data.error === 'string'
        ? data.error
        : `Erro na requisição (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export { API_BASE_URL };
