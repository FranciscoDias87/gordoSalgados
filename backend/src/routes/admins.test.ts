import request from 'supertest';
import { createApp } from '../server';
import { adminService } from '../lib/supabase';
import { AuthService } from '../lib/auth';

jest.mock('../lib/supabase', () => ({
  adminService: {
    getAll: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedAdminService = adminService as jest.Mocked<typeof adminService>;
const app = createApp();

function cookieFor(role: 'super_admin' | 'editor' | 'viewer', userId = 'u1') {
  const token = AuthService.generateToken({ userId, email: 'admin@teste.com', role });
  return `auth-token=${token}`;
}

describe('GET /api/admins', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAdminService.getAll.mockResolvedValue([]);
  });

  it('retorna 401 sem autenticação', async () => {
    const res = await request(app).get('/api/admins');
    expect(res.status).toBe(401);
  });

  it('permite qualquer role autenticada listar (editor)', async () => {
    const res = await request(app).get('/api/admins').set('Cookie', cookieFor('editor'));
    expect(res.status).toBe(200);
  });

  it('permite super_admin listar', async () => {
    const res = await request(app).get('/api/admins').set('Cookie', cookieFor('super_admin'));
    expect(res.status).toBe(200);
  });
});

describe('POST /api/admins (criação — restrita a super_admin)', () => {
  const newAdminBody = { email: 'novo@teste.com', name: 'Novo Admin', role: 'editor', password: 'senha-forte-123' };

  beforeEach(() => {
    jest.clearAllMocks();
    mockedAdminService.create.mockResolvedValue({
      id: 'a2',
      email: newAdminBody.email,
      name: newAdminBody.name,
      role: 'editor',
      is_active: true,
      password_hash: 'hash-qualquer',
    } as any);
  });

  it('retorna 401 sem autenticação', async () => {
    const res = await request(app).post('/api/admins').send(newAdminBody);
    expect(res.status).toBe(401);
    expect(mockedAdminService.create).not.toHaveBeenCalled();
  });

  it('retorna 403 quando quem chama é "editor"', async () => {
    const res = await request(app).post('/api/admins').set('Cookie', cookieFor('editor')).send(newAdminBody);
    expect(res.status).toBe(403);
    expect(mockedAdminService.create).not.toHaveBeenCalled();
  });

  it('retorna 403 quando quem chama é "viewer"', async () => {
    const res = await request(app).post('/api/admins').set('Cookie', cookieFor('viewer')).send(newAdminBody);
    expect(res.status).toBe(403);
    expect(mockedAdminService.create).not.toHaveBeenCalled();
  });

  it('permite quando quem chama é "super_admin", e nunca devolve o password_hash', async () => {
    const res = await request(app).post('/api/admins').set('Cookie', cookieFor('super_admin')).send(newAdminBody);

    expect(res.status).toBe(201);
    expect(mockedAdminService.create).toHaveBeenCalledTimes(1);
    expect(res.body.password_hash).toBeUndefined();
  });

  it('faz o hash da senha no servidor antes de persistir (nunca guarda texto puro)', async () => {
    await request(app).post('/api/admins').set('Cookie', cookieFor('super_admin')).send(newAdminBody);

    const createArg = mockedAdminService.create.mock.calls[0][0];
    expect(createArg.password_hash).toBeDefined();
    expect(createArg.password_hash).not.toBe(newAdminBody.password);
    expect((createArg as any).password).toBeUndefined();
  });
});

describe('DELETE /api/admins/:id', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAdminService.delete.mockResolvedValue(undefined);
  });

  it('retorna 401 sem autenticação', async () => {
    const res = await request(app).delete('/api/admins/target-id');
    expect(res.status).toBe(401);
  });

  it('retorna 403 quando quem chama não é super_admin', async () => {
    const res = await request(app).delete('/api/admins/target-id').set('Cookie', cookieFor('editor'));
    expect(res.status).toBe(403);
    expect(mockedAdminService.delete).not.toHaveBeenCalled();
  });

  it('impede um super_admin de excluir a própria conta', async () => {
    const res = await request(app)
      .delete('/api/admins/target-id')
      .set('Cookie', cookieFor('super_admin', 'target-id'));

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/própria conta/i);
    expect(mockedAdminService.delete).not.toHaveBeenCalled();
  });

  it('permite um super_admin excluir a conta de OUTRO admin', async () => {
    const res = await request(app)
      .delete('/api/admins/target-id')
      .set('Cookie', cookieFor('super_admin', 'outro-super-admin-id'));

    expect(res.status).toBe(200);
    expect(mockedAdminService.delete).toHaveBeenCalledWith('target-id');
  });
});

describe('PATCH /api/admins/:id', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedAdminService.update.mockResolvedValue({
      id: 'target-id',
      email: 'a@a.com',
      name: 'Atualizado',
      role: 'editor',
      is_active: true,
      password_hash: 'hash-antigo',
    } as any);
  });

  it('retorna 403 quando quem chama não é super_admin', async () => {
    const res = await request(app)
      .patch('/api/admins/target-id')
      .set('Cookie', cookieFor('editor'))
      .send({ name: 'Novo Nome' });

    expect(res.status).toBe(403);
    expect(mockedAdminService.update).not.toHaveBeenCalled();
  });

  it('transforma a senha em hash antes de salvar quando uma nova senha é enviada', async () => {
    await request(app)
      .patch('/api/admins/target-id')
      .set('Cookie', cookieFor('super_admin'))
      .send({ password: 'nova-senha-123' });

    const updateArg = mockedAdminService.update.mock.calls[0][1];
    expect((updateArg as any).password).toBeUndefined();
    expect(updateArg.password_hash).toBeDefined();
    expect(updateArg.password_hash).not.toBe('nova-senha-123');
  });

  it('nunca retorna o password_hash na resposta', async () => {
    const res = await request(app)
      .patch('/api/admins/target-id')
      .set('Cookie', cookieFor('super_admin'))
      .send({ name: 'Atualizado' });

    expect(res.body.password_hash).toBeUndefined();
  });
});
