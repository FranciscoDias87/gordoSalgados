import { Router, Request, Response } from 'express';
import { orderService } from '../lib/supabase';
import { verifyMetaWebhookSignature } from '../lib/verify-webhook-signature';

const router = Router();

// GET /api/webhook -> a Meta chama isso UMA VEZ para validar a URL do webhook
router.get('/', (req: Request, res: Response) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(challenge);
  }
  return res.sendStatus(403);
});

// POST /api/webhook -> eventos de mensagens recebidas
router.post('/', async (req: Request, res: Response) => {
  // req.rawBody é preenchido pelo `verify` do express.json() em server.ts —
  // a assinatura é calculada sobre os bytes EXATOS que a Meta enviou, então
  // usar req.body (já parseado/reserializado) quebraria a comparação.
  const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
  const signature = req.header('x-hub-signature-256') || null;

  if (!rawBody || !verifyMetaWebhookSignature(rawBody.toString('utf8'), signature)) {
    console.warn('Webhook recebido com assinatura inválida ou ausente — descartado.');
    return res.status(401).json({ error: 'Assinatura inválida.' });
  }

  try {
    const body = req.body;
    const entry = body.entry?.[0];
    const change = entry?.changes?.[0]?.value;
    const message = change?.messages?.[0];

    if (!message) return res.json({ ok: true }); // evento de status, ignorado

    const text = (message.text?.body || '').trim().toLowerCase();

    const match = text.match(/^confirmar\s+(\d+)/);
    if (match) {
      const orderNumber = Number(match[1]);
      try {
        const order = await orderService.findByOrderNumber(orderNumber);
        await orderService.updateStatus(order.id, 'confirmado');
      } catch {
        // pedido não encontrado — ignora silenciosamente
      }
    }

    return res.json({ ok: true });
  } catch (err) {
    console.error('Erro processando webhook:', err);
    return res.json({ ok: true }); // sempre 200 pra Meta não reenviar
  }
});

export default router;
