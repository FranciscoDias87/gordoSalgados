import crypto from 'crypto';
import request from 'supertest';
import { createApp } from '../server';
import { orderService } from '../lib/supabase';

jest.mock('../lib/supabase', () => ({
  orderService: {
    findByOrderNumber: jest.fn(),
    updateStatus: jest.fn(),
  },
}));

const mockedOrderService = orderService as jest.Mocked<typeof orderService>;
const app = createApp();

const APP_SECRET = 'test-webhook-app-secret';
const VERIFY_TOKEN = 'test-verify-token';

function sign(rawBody: string) {
  return 'sha256=' + crypto.createHmac('sha256', APP_SECRET).update(rawBody, 'utf8').digest('hex');
}

function payload(text?: string) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { display_phone_number: '5586999999999' },
              messages: text ? [{ from: '5511988887777', text: { body: text } }] : undefined,
            },
          },
        ],
      },
    ],
  };
}

describe('GET /api/webhook (verificação da Meta)', () => {
  const original = process.env.WHATSAPP_VERIFY_TOKEN;
  beforeAll(() => {
    process.env.WHATSAPP_VERIFY_TOKEN = VERIFY_TOKEN;
  });
  afterAll(() => {
    process.env.WHATSAPP_VERIFY_TOKEN = original;
  });

  it('responde com o challenge quando o modo e o token são corretos', async () => {
    const res = await request(app)
      .get('/api/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': VERIFY_TOKEN, 'hub.challenge': 'abc123' });

    expect(res.status).toBe(200);
    expect(res.text).toBe('abc123');
  });

  it('recusa com 403 quando o verify_token está errado', async () => {
    const res = await request(app)
      .get('/api/webhook')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'errado', 'hub.challenge': 'abc123' });

    expect(res.status).toBe(403);
  });
});

describe('POST /api/webhook (recebimento de mensagens)', () => {
  const original = process.env.WHATSAPP_APP_SECRET;
  beforeAll(() => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
  });
  afterAll(() => {
    process.env.WHATSAPP_APP_SECRET = original;
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejeita com 401 quando não há assinatura', async () => {
    const res = await request(app).post('/api/webhook').send(payload('confirmar 42'));
    expect(res.status).toBe(401);
    expect(mockedOrderService.findByOrderNumber).not.toHaveBeenCalled();
  });

  it('rejeita com 401 quando a assinatura é inválida', async () => {
    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', 'sha256=' + '0'.repeat(64))
      .send(payload('confirmar 42'));

    expect(res.status).toBe(401);
    expect(mockedOrderService.findByOrderNumber).not.toHaveBeenCalled();
  });

  it('aceita e ignora eventos sem mensagem (ex: status de entrega/leitura)', async () => {
    const body = payload();
    const rawBody = JSON.stringify(body);

    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', sign(rawBody))
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(mockedOrderService.findByOrderNumber).not.toHaveBeenCalled();
  });

  it('confirma o pedido automaticamente ao receber "confirmar <número>"', async () => {
    mockedOrderService.findByOrderNumber.mockResolvedValue({ id: 'order-42' } as any);
    mockedOrderService.updateStatus.mockResolvedValue({} as any);

    const body = payload('Confirmar 42');
    const rawBody = JSON.stringify(body);

    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', sign(rawBody))
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(mockedOrderService.findByOrderNumber).toHaveBeenCalledWith(42);
    expect(mockedOrderService.updateStatus).toHaveBeenCalledWith('order-42', 'confirmado');
  });

  it('não confirma nada quando o texto não bate com o padrão esperado', async () => {
    const body = payload('oi, vocês estão abertos?');
    const rawBody = JSON.stringify(body);

    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', sign(rawBody))
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(mockedOrderService.findByOrderNumber).not.toHaveBeenCalled();
  });

  it('não quebra quando o pedido mencionado não existe', async () => {
    mockedOrderService.findByOrderNumber.mockRejectedValue(new Error('not found'));

    const body = payload('confirmar 9999');
    const rawBody = JSON.stringify(body);

    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', sign(rawBody))
      .set('Content-Type', 'application/json')
      .send(rawBody);

    expect(res.status).toBe(200);
    expect(mockedOrderService.updateStatus).not.toHaveBeenCalled();
  });

  it('rejeita com 401 se o corpo for adulterado depois de assinado', async () => {
    const rawBody = JSON.stringify(payload('confirmar 42'));
    const signature = sign(rawBody);
    const tamperedRawBody = JSON.stringify(payload('confirmar 99999'));

    const res = await request(app)
      .post('/api/webhook')
      .set('X-Hub-Signature-256', signature)
      .set('Content-Type', 'application/json')
      .send(tamperedRawBody);

    expect(res.status).toBe(401);
    expect(mockedOrderService.findByOrderNumber).not.toHaveBeenCalled();
  });
});
