
import crypto from 'crypto';
import { verifyMetaWebhookSignature } from './verify-webhook-signature';

const APP_SECRET = 'test-app-secret';
const RAW_BODY = JSON.stringify({ entry: [{ changes: [{ value: { messages: [] } }] }] });

function sign(body: string, secret: string) {
  return 'sha256=' + crypto.createHmac('sha256', secret).update(body, 'utf8').digest('hex');
}

describe('verifyMetaWebhookSignature', () => {
  const originalSecret = process.env.WHATSAPP_APP_SECRET;

  beforeEach(() => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
  });

  afterAll(() => {
    process.env.WHATSAPP_APP_SECRET = originalSecret;
  });

  it('aceita uma assinatura válida', () => {
    const signature = sign(RAW_BODY, APP_SECRET);
    expect(verifyMetaWebhookSignature(RAW_BODY, signature)).toBe(true);
  });

  it('rejeita uma assinatura forjada', () => {
    const fakeSignature = 'sha256=' + '0'.repeat(64);
    expect(verifyMetaWebhookSignature(RAW_BODY, fakeSignature)).toBe(false);
  });

  it('rejeita quando o header de assinatura está ausente', () => {
    expect(verifyMetaWebhookSignature(RAW_BODY, null)).toBe(false);
  });

  it('rejeita quando o header não tem o prefixo sha256=', () => {
    const rawHex = crypto.createHmac('sha256', APP_SECRET).update(RAW_BODY, 'utf8').digest('hex');
    expect(verifyMetaWebhookSignature(RAW_BODY, rawHex)).toBe(false);
  });

  it('rejeita quando o corpo foi alterado depois de assinado', () => {
    const signature = sign(RAW_BODY, APP_SECRET);
    expect(verifyMetaWebhookSignature(RAW_BODY + 'adulterado', signature)).toBe(false);
  });

  it('rejeita quando a assinatura foi feita com outro segredo', () => {
    const signature = sign(RAW_BODY, 'outro-secret-qualquer');
    expect(verifyMetaWebhookSignature(RAW_BODY, signature)).toBe(false);
  });

  it('falha fechada (nega) quando WHATSAPP_APP_SECRET não está configurado', () => {
    delete process.env.WHATSAPP_APP_SECRET;
    const signature = sign(RAW_BODY, APP_SECRET);
    expect(verifyMetaWebhookSignature(RAW_BODY, signature)).toBe(false);
  });

  it('não lança exceção quando a assinatura recebida tem tamanho diferente do esperado', () => {
    expect(() => verifyMetaWebhookSignature(RAW_BODY, 'sha256=abcd')).not.toThrow();
    expect(verifyMetaWebhookSignature(RAW_BODY, 'sha256=abcd')).toBe(false);
  });
});
