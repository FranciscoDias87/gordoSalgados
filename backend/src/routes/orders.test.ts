import request from 'supertest';
import { createApp } from '../server';
import { adminProductService, orderService, settingsService } from '../lib/supabase';
import { sendTemplateMessage, sendTextMessage } from '../lib/whatsapp';
import { AuthService } from '../lib/auth';
import type { Order } from '../lib/types';

jest.mock('../lib/supabase', () => ({
  adminProductService: {
    getByIds: jest.fn(),
  },
  orderService: {
    create: jest.fn(),
    getAll: jest.fn(),
    updateStatus: jest.fn(),
    updateWhatsappMessageId: jest.fn(),
  },
  settingsService: {
    get: jest.fn(),
  },
}));

jest.mock('../lib/whatsapp', () => ({
  sendTemplateMessage: jest.fn(),
  sendTextMessage: jest.fn(),
  formatOrderMessage: jest.fn(() => 'mensagem formatada'),
}));

const mockedProductService = adminProductService as jest.Mocked<typeof adminProductService>;
const mockedOrderService = orderService as jest.Mocked<typeof orderService>;
const mockedSettingsService = settingsService as jest.Mocked<typeof settingsService>;
const mockedSendTemplateMessage = sendTemplateMessage as jest.Mock;
const mockedSendTextMessage = sendTextMessage as jest.Mock;

const app = createApp();

const VALID_BODY = {
  customer_name: 'Maria',
  customer_phone: '5511988887777',
  delivery_type: 'retirada' as const,
  items: [{ product_id: 'p1', name: 'Coxinha', qty: 2, unit_price: 8.5 }],
};

describe('POST /api/orders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedProductService.getByIds.mockResolvedValue([
      { id: 'p1', name: 'Coxinha', price: 8.5, available: true },
    ]);
    mockedSettingsService.get.mockResolvedValue({
      id: 's1',
      name: 'Gordo Salgados',
      whatsapp_phone_number_id: '123',
      whatsapp_number: '5586999999999',
      delivery_fee: 5,
      is_open: true,
    });
    mockedOrderService.create.mockResolvedValue({
      id: 'order-1',
      order_number: 42,
      customer_name: VALID_BODY.customer_name,
      customer_phone: VALID_BODY.customer_phone,
      items: VALID_BODY.items,
      subtotal: 17,
      delivery_fee: 0,
      total: 17,
      delivery_type: 'retirada',
      address: null,
      status: 'pendente',
      whatsapp_message_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    mockedSendTemplateMessage.mockResolvedValue({ messages: [{ id: 'wamid.123' }] });
  });

  it('retorna 400 quando faltam dados obrigatórios', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.10')
      .send({ customer_name: 'Só o nome' });

    expect(res.status).toBe(400);
    expect(mockedOrderService.create).not.toHaveBeenCalled();
  });

  it('cria o pedido, notifica via template e retorna o link do WhatsApp', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.11')
      .send(VALID_BODY);

    expect(res.status).toBe(201);
    expect(mockedOrderService.create).toHaveBeenCalledTimes(1);
    expect(mockedProductService.getByIds).toHaveBeenCalledWith(['p1']);
    expect(mockedOrderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ product_id: 'p1', name: 'Coxinha', qty: 2, unit_price: 8.5 }],
        subtotal: 17,
        total: 17,
      })
    );
    expect(mockedSendTemplateMessage).toHaveBeenCalledWith(
      '5586999999999',
      'novo_pedido',
      'pt_BR',
      expect.any(Array)
    );
    expect(res.body.order.order_number).toBe(42);
    expect(res.body.whatsapp_link).toContain('https://wa.me/5586999999999');
  });

  it('calcula os valores usando os preços do banco, não os enviados pelo cliente', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.16')
      .send({
        ...VALID_BODY,
        items: [{ product_id: 'p1', name: 'Preço adulterado', qty: 2, unit_price: 0.01 }],
      });

    expect(res.status).toBe(201);
    expect(mockedOrderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [{ product_id: 'p1', name: 'Coxinha', qty: 2, unit_price: 8.5 }],
        subtotal: 17,
        total: 17,
      })
    );
  });

  it('aceita IDs numéricos preservados por uma migração do schema V1', async () => {
    mockedProductService.getByIds.mockResolvedValue([
      { id: '17', name: 'Coxinha antiga', price: 8.5, available: true },
    ]);

    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.21')
      .send({
        ...VALID_BODY,
        items: [{ product_id: 17, name: 'Coxinha', qty: 2, unit_price: 8.5 }],
      });

    expect(res.status).toBe(201);
    expect(mockedProductService.getByIds).toHaveBeenCalledWith(['17']);
    expect(mockedOrderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [
          { product_id: '17', name: 'Coxinha antiga', qty: 2, unit_price: 8.5 },
        ],
      })
    );
  });

  it.each([
    [{ product_id: 'p1', qty: 0 }],
    [{ product_id: 'p1', qty: 1.5 }],
    [{ product_id: ' ', qty: 1 }],
  ])('rejeita itens com identificador ou quantidade inválidos', async (item) => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.17')
      .send({ ...VALID_BODY, items: [item] });

    expect(res.status).toBe(400);
    expect(mockedProductService.getByIds).not.toHaveBeenCalled();
    expect(mockedOrderService.create).not.toHaveBeenCalled();
  });

  it('rejeita produtos indisponíveis', async () => {
    mockedProductService.getByIds.mockResolvedValue([
      { id: 'p1', name: 'Coxinha', price: 8.5, available: false },
    ]);

    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.18')
      .send(VALID_BODY);

    expect(res.status).toBe(400);
    expect(mockedOrderService.create).not.toHaveBeenCalled();
  });

  it('rejeita entrega sem endereço', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.19')
      .send({ ...VALID_BODY, delivery_type: 'entrega' });

    expect(res.status).toBe(400);
    expect(mockedOrderService.create).not.toHaveBeenCalled();
  });

  it('calcula a taxa de entrega com as configurações do restaurante', async () => {
    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({
        ...VALID_BODY,
        delivery_type: 'entrega',
        address: 'Rua das Flores, 10',
        delivery_fee: 0,
      });

    expect(res.status).toBe(201);
    expect(mockedOrderService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        subtotal: 17,
        delivery_fee: 5,
        total: 22,
        address: 'Rua das Flores, 10',
      })
    );
  });

  it('ainda cria o pedido mesmo se o envio automático pelo WhatsApp falhar', async () => {
    mockedSendTemplateMessage.mockRejectedValue(new Error('template não aprovado'));

    const res = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.12')
      .send(VALID_BODY);

    expect(res.status).toBe(201);
    expect(res.body.order).toBeDefined();
    expect(res.body.whatsapp_link).toBeDefined();
  });

  it('bloqueia com 429 depois de exceder o limite de pedidos por IP', async () => {
    const ip = '203.0.113.99';
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await request(app).post('/api/orders').set('X-Forwarded-For', ip).send(VALID_BODY);
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
    expect(statuses[5]).toBe(429);
  });

  it('não conta o rate limit de um IP contra outro IP', async () => {
    const ip = '203.0.113.55';
    for (let i = 0; i < 5; i++) {
      await request(app).post('/api/orders').set('X-Forwarded-For', ip).send(VALID_BODY);
    }
    const blocked = await request(app).post('/api/orders').set('X-Forwarded-For', ip).send(VALID_BODY);
    expect(blocked.status).toBe(429);

    const otherIpRes = await request(app)
      .post('/api/orders')
      .set('X-Forwarded-For', '203.0.113.56')
      .send(VALID_BODY);
    expect(otherIpRes.status).toBe(201);
  });
});

describe('PATCH /api/orders/:id/status', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedOrderService.updateStatus.mockResolvedValue({
      id: 'order-1',
      order_number: 42,
      customer_name: 'Maria',
      customer_phone: '5511988887777',
      items: VALID_BODY.items,
      subtotal: 17,
      delivery_fee: 0,
      total: 17,
      delivery_type: 'retirada',
      address: null,
      status: 'preparo',
      whatsapp_message_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } satisfies Order);
    mockedSendTextMessage.mockResolvedValue({});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna 403 e não atualiza o pedido para viewer', async () => {
    const res = await request(app)
      .patch('/api/orders/order-1/status')
      .set('Cookie', `auth-token=${AuthService.generateToken({ userId: 'u1', email: 'viewer@teste.com', role: 'viewer' })}`)
      .send({ status: 'preparo' });

    expect(res.status).toBe(403);
    expect(mockedOrderService.updateStatus).not.toHaveBeenCalled();
    expect(mockedSendTextMessage).not.toHaveBeenCalled();
  });

  it.each(['editor', 'super_admin'] as const)(
    'permite que %s atualize o status do pedido',
    async (role) => {
      const token = AuthService.generateToken({ userId: 'u1', email: 'admin@teste.com', role });
      const res = await request(app)
        .patch('/api/orders/order-1/status')
        .set('Cookie', `auth-token=${token}`)
        .send({ status: 'preparo' });

      expect(res.status).toBe(200);
      expect(mockedOrderService.updateStatus).toHaveBeenCalledWith('order-1', 'preparo');
      expect(mockedSendTemplateMessage).toHaveBeenCalledWith(
        '5511988887777',
        'pedido_em_preparo',
        'pt_BR',
        [
          {
            type: 'body',
            parameters: [{ type: 'text', text: '42' }],
          },
        ]
      );
      expect(mockedSendTextMessage).not.toHaveBeenCalled();
    }
  );

  it('envia template para o cliente quando o pedido é confirmado', async () => {
    mockedOrderService.updateStatus.mockResolvedValue({
      id: 'order-1',
      order_number: 42,
      customer_name: 'Maria',
      customer_phone: '5511988887777',
      items: VALID_BODY.items,
      subtotal: 17,
      delivery_fee: 0,
      total: 17,
      delivery_type: 'retirada',
      address: null,
      status: 'confirmado',
      whatsapp_message_id: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    } satisfies Order);

    const token = AuthService.generateToken({ userId: 'u1', email: 'admin@teste.com', role: 'editor' });
    const res = await request(app)
      .patch('/api/orders/order-1/status')
      .set('Cookie', `auth-token=${token}`)
      .send({ status: 'confirmado' });

    expect(res.status).toBe(200);
    expect(mockedSendTemplateMessage).toHaveBeenCalledWith(
      '5511988887777',
      'pedido_confirmado',
      'pt_BR',
      [
        {
          type: 'body',
          parameters: [{ type: 'text', text: '42' }],
        },
      ]
    );
    expect(mockedSendTextMessage).not.toHaveBeenCalled();
  });

  it('mantém o status atualizado mesmo se a Meta rejeitar o template', async () => {
    mockedSendTemplateMessage.mockRejectedValue(new Error('template não aprovado'));
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    const token = AuthService.generateToken({ userId: 'u1', email: 'admin@teste.com', role: 'editor' });
    const res = await request(app)
      .patch('/api/orders/order-1/status')
      .set('Cookie', `auth-token=${token}`)
      .send({ status: 'preparo' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('preparo');
    expect(consoleError).toHaveBeenCalled();
  });
});

describe('GET /api/orders', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedOrderService.getAll.mockResolvedValue([]);
  });

  it('retorna 401 sem cookie de autenticação', async () => {
    const res = await request(app).get('/api/orders');
    expect(res.status).toBe(401);
    expect(mockedOrderService.getAll).not.toHaveBeenCalled();
  });

  it('retorna 401 com um token inválido', async () => {
    const res = await request(app).get('/api/orders').set('Cookie', 'auth-token=token-invalido');
    expect(res.status).toBe(401);
  });

  it('retorna a lista de pedidos para um admin autenticado', async () => {
    const token = AuthService.generateToken({ userId: 'u1', email: 'a@a.com', role: 'editor' });
    const res = await request(app).get('/api/orders').set('Cookie', `auth-token=${token}`);
    expect(res.status).toBe(200);
    expect(mockedOrderService.getAll).toHaveBeenCalledTimes(1);
  });
});
