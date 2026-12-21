import { Router, Request, Response } from "express";
import {
  adminProductService,
  orderService,
  settingsService,
} from "../lib/supabase";
import {
  sendTemplateMessage,
  sendTextMessage,
  formatOrderMessage,
} from "../lib/whatsapp";
import { requireAuth, requireRole } from "../middleware/require-admin";
import { checkRateLimit, getClientIp } from "../lib/rate-limit";
import type { Order, OrderItem } from "../lib/types";

const router = Router();

interface SubmittedOrderItem {
  product_id: string | number;
  qty: number;
  notes?: string;
}

function isSubmittedOrderItems(items: unknown): items is SubmittedOrderItem[] {
  return (
    Array.isArray(items) &&
    items.length > 0 &&
    items.every(
      (item) =>
        !!item &&
        typeof item === "object" &&
        ((typeof item.product_id === "string" &&
          !!item.product_id.trim()) ||
          (typeof item.product_id === "number" &&
            Number.isSafeInteger(item.product_id) &&
            item.product_id > 0)) &&
        typeof item.qty === "number" &&
        Number.isSafeInteger(item.qty) &&
        item.qty > 0 &&
        (item.notes === undefined || typeof item.notes === "string"),
    )
  );
}

const STATUS_MESSAGES: Record<Order["status"], string | null> = {
  pendente: null,
  confirmado: null,
  preparo: null,
  saiu_entrega: "Seu pedido saiu para entrega 🛵",
  concluido: "Pedido entregue. Bom apetite! 🎉",
  cancelado: "Seu pedido foi cancelado.",
};

// POST /api/orders -> rota PÚBLICA (o cliente do site chama isso ao
// finalizar o carrinho). Salva o pedido e notifica o restaurante
// automaticamente via template da Cloud API.
router.post("/", async (req: Request, res: Response) => {
  // 5 pedidos a cada 10 minutos por IP — barra spam/flood na rota pública.
  const ip = getClientIp(req);
  const rateLimit = checkRateLimit(`orders:${ip}`, 5, 10 * 60 * 1000);
  if (!rateLimit.allowed) {
    res.set("Retry-After", String(rateLimit.resetInSeconds));
    return res.status(429).json({
      error:
        "Muitos pedidos em pouco tempo. Tente novamente em alguns minutos.",
    });
  }

  try {
    const { customer_name, customer_phone, items, delivery_type, address } =
      req.body ?? {};

    if (
      typeof customer_name !== "string" ||
      !customer_name.trim() ||
      typeof customer_phone !== "string" ||
      !customer_phone.trim() ||
      !isSubmittedOrderItems(items) ||
      (delivery_type !== "entrega" && delivery_type !== "retirada") ||
      (address !== undefined && typeof address !== "string") ||
      (delivery_type === "entrega" &&
        (typeof address !== "string" || !address.trim()))
    ) {
      return res.status(400).json({ error: "Dados do pedido incompletos." });
    }

    const products = await adminProductService.getByIds([
      ...new Set(items.map((item) => String(item.product_id).trim())),
    ]);
    const productsById = new Map(
      products.map((product) => [String(product.id), product]),
    );

    const orderItems: OrderItem[] = [];
    let subtotalCents = 0;
    for (const item of items) {
      const product = productsById.get(String(item.product_id).trim());
      const unitPrice = Number(product?.price);
      if (
        !product ||
        !product.available ||
        !Number.isFinite(unitPrice) ||
        unitPrice < 0
      ) {
        return res
          .status(400)
          .json({ error: "Um ou mais produtos não estão disponíveis." });
      }

      const unitPriceCents = Math.round(unitPrice * 100);
      subtotalCents += unitPriceCents * item.qty;
      if (
        !Number.isSafeInteger(subtotalCents) ||
        subtotalCents > 9_999_999_999
      ) {
        return res.status(400).json({ error: "O valor do pedido é inválido." });
      }

      orderItems.push({
        product_id: String(product.id),
        name: product.name,
        qty: item.qty,
        unit_price: unitPriceCents / 100,
        ...(typeof item.notes === "string" ? { notes: item.notes.trim() } : {}),
      });
    }

    const settings = await settingsService.get();
    const deliveryFeeCents =
      delivery_type === "entrega"
        ? Math.round(Number(settings.delivery_fee || 0) * 100)
        : 0;
    if (!Number.isSafeInteger(deliveryFeeCents) || deliveryFeeCents < 0) {
      throw new Error("Taxa de entrega inválida nas configurações.");
    }
    if (subtotalCents + deliveryFeeCents > 9_999_999_999) {
      return res.status(400).json({ error: "O valor do pedido é inválido." });
    }
    const delivery_fee = deliveryFeeCents / 100;
    const subtotal = subtotalCents / 100;
    const total = (subtotalCents + deliveryFeeCents) / 100;

    const order = await orderService.create({
      customer_name: customer_name.trim(),
      customer_phone: customer_phone.trim(),
      items: orderItems,
      subtotal,
      delivery_fee,
      total,
      delivery_type,
      address: delivery_type === "entrega" ? address.trim() : undefined,
    });

    try {
      const waResponse = await sendTemplateMessage(
        settings.whatsapp_number,
        "novo_pedido",
        "pt_BR",
        [
          {
            type: "body",
            parameters: [
              { type: "text", text: String(order.order_number) },
              { type: "text", text: customer_name },
              { type: "text", text: `R$ ${total.toFixed(2)}` },
            ],
          },
        ],
      );
      if (waResponse.messages?.[0]?.id) {
        await orderService.updateWhatsappMessageId(
          order.id,
          waResponse.messages[0].id,
        );
      }
    } catch (waError) {
      console.error(
        "Falha ao enviar notificação automática via WhatsApp:",
        waError,
      );
      // Não derruba o pedido — o link wa.me abaixo funciona como plano B.
    }

    const mensagemFormatada = formatOrderMessage(order);
    const whatsapp_link = `https://wa.me/${settings.whatsapp_number}?text=${encodeURIComponent(mensagemFormatada)}`;

    return res.status(201).json({ order, whatsapp_link });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Erro ao criar pedido." });
  }
});

// GET /api/orders -> lista pedidos, só pro painel admin
router.get("/", requireAuth, async (_req: Request, res: Response) => {
  try {
    const orders = await orderService.getAll();
    res.json(orders);
  } catch {
    res.status(500).json({ error: "Erro ao buscar pedidos." });
  }
});

// PATCH /api/orders/:id/status -> muda status e avisa o cliente
router.patch(
  "/:id/status",
  requireRole("super_admin", "editor"),
  async (req: Request, res: Response) => {
    try {
      const { status }: { status: Order["status"] } = req.body;
      const validStatuses: Order["status"][] = [
        "pendente",
        "confirmado",
        "preparo",
        "saiu_entrega",
        "concluido",
        "cancelado",
      ];
      if (!validStatuses.includes(status)) {
        return res.status(400).json({ error: "Status inválido." });
      }

      const order = await orderService.updateStatus(req.params.id, status);

      const message = STATUS_MESSAGES[status];
      if (status === "confirmado" || status === "preparo") {
        try {
          await sendTemplateMessage(
            order.customer_phone,
            status === "confirmado" ? "pedido_confirmado" : "pedido_em_preparo",
            "pt_BR",
            [
              {
                type: "body",
                parameters: [{ type: "text", text: String(order.order_number) }],
              },
            ],
          );
        } catch (waError) {
          console.error(
            "Falha ao enviar confirmação de pedido em preparo via WhatsApp:",
            waError,
          );
        }
      } else if (message) {
        try {
          await sendTextMessage(order.customer_phone, message);
        } catch {
          console.warn(
            "Cliente fora da janela de 24h — aviso de status não enviado automaticamente.",
          );
        }
      }

      return res.json(order);
    } catch {
      return res
        .status(500)
        .json({ error: "Erro ao atualizar status do pedido." });
    }
  },
);

export default router;
