import { Router, Request, Response } from 'express';
import { adminCategoryService } from '../lib/supabase';
import { requireAuth } from '../middleware/require-admin';

const router = Router();

router.get('/', requireAuth, async (_req: Request, res: Response) => {
  try {
    const categories = await adminCategoryService.getAll();
    res.json(categories);
  } catch {
    res.status(500).json({ error: 'Erro ao buscar categorias.' });
  }
});

export default router;
