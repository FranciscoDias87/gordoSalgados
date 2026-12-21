import request from 'supertest';
import { createApp } from '../server';
import { adminService } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({
  adminService: {
    getByEmail: jest.fn(),
    updateLastLogin: jest.fn(),
  },
}));

const mockedAdminService = adminService as jest.Mocked<typeof adminService>;
const app = createApp();

describe('POST /api/auth/login', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna 401 quando o email não corresponde a um admin', async () => {
    mockedAdminService.getByEmail.mockResolvedValue(null);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ausente@example.com', password: 'senha' });

    expect(response.status).toBe(401);
    expect(response.body.error).toBe('Credenciais inválidas');
  });

  it('retorna 500 quando a consulta do admin falha', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockedAdminService.getByEmail.mockRejectedValue(new Error('database unavailable'));

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'senha' });

    expect(response.status).toBe(500);
    expect(response.body.error).toBe('Erro interno do servidor');
    expect(consoleError).toHaveBeenCalled();
  });
});
