import { Router, Request, Response } from 'express';
import { adminService } from '../lib/supabase';
import { AuthService } from '../lib/auth';
import { requireAuth, requireRole } from '../middleware/require-admin';

const router = Router();

// GET /api/admins -> lista admins (qualquer admin logado pode ver, pro dashboard)
router.get('/', requireAuth, async (_req: Request, res: Response) => {
  try {
    const admins = await adminService.getAll();
    res.json(admins);
  } catch {
    res.status(500).json({ error: 'Erro ao buscar admins.' });
  }
});

// POST /api/admins -> cria admin, só super_admin
router.post('/', requireRole('super_admin'), async (req: Request, res: Response) => {
  try {
    const password_hash = await AuthService.hashPassword(req.body.password);
    const newAdmin = await adminService.create({
      email: req.body.email,
      name: req.body.name,
      role: req.body.role || 'editor',
      is_active: req.body.is_active ?? true,
      password_hash,
    });
    const { password_hash: _omit, ...safeAdmin } = newAdmin;
    res.status(201).json(safeAdmin);
  } catch {
    res.status(500).json({ error: 'Erro ao criar admin.' });
  }
});

// PATCH /api/admins/:id -> edita admin, só super_admin
router.patch('/:id', requireRole('super_admin'), async (req: Request, res: Response) => {
  try {
    const updates: Record<string, unknown> = { ...req.body };
    if (req.body.password) {
      updates.password_hash = await AuthService.hashPassword(req.body.password);
      delete updates.password;
    }
    const updated = await adminService.update(req.params.id, updates);
    const { password_hash: _omit, ...safeAdmin } = updated;
    res.json(safeAdmin);
  } catch {
    res.status(500).json({ error: 'Erro ao atualizar admin.' });
  }
});

// DELETE /api/admins/:id -> exclui admin, só super_admin, exceto a si mesmo
router.delete('/:id', requireRole('super_admin'), async (req: Request, res: Response) => {
  try {
    if (req.admin?.userId === req.params.id) {
      return res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });
    }
    await adminService.delete(req.params.id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Erro ao excluir admin.' });
  }
});

export default router;
