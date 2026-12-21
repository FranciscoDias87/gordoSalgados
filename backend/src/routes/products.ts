import { Router, Request, Response } from "express";
import { adminProductService } from "../lib/supabase";
import { requireAuth, requireRole } from "../middleware/require-admin";

const router = Router();

router.get("/", requireAuth, async (_req: Request, res: Response) => {
  try {
    const products = await adminProductService.getAll();
    res.json(products);
  } catch {
    res.status(500).json({ error: "Erro ao buscar produtos." });
  }
});

router.get("/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const product = await adminProductService.getById(req.params.id);
    if (!product) return res.status(404).json({ error: "Produto não encontrado." });
    return res.json(product);
  } catch {
    return res.status(500).json({ error: "Erro ao buscar produto." });
  }
});

router.post(
  "/",
  requireRole("super_admin", "editor"),
  async (req: Request, res: Response) => {
    try {
      const product = await adminProductService.create(req.body);
      res.status(201).json(product);
    } catch {
      res.status(500).json({ error: "Erro ao criar produto." });
    }
  },
);

router.patch(
  "/:id",
  requireRole("super_admin", "editor"),
  async (req: Request, res: Response) => {
    try {
      const product = await adminProductService.update(req.params.id, req.body);
      res.json(product);
    } catch {
      res.status(500).json({ error: "Erro ao atualizar produto." });
    }
  },
);

router.delete(
  "/:id",
  requireRole("super_admin", "editor"),
  async (req: Request, res: Response) => {
    try {
      await adminProductService.delete(req.params.id);
      res.json({ success: true });
    } catch {
      res.status(500).json({ error: "Erro ao excluir produto." });
    }
  },
);

export default router;
