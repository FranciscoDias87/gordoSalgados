# Gordo Salgados — Cardápio Digital + WhatsApp

Monorepo com três partes bem separadas:

```
.
├── backend/    # API Node/Express — TypeScript, Supabase (service role), Meta Cloud API
├── frontend/   # Next.js 15 — site público + painel admin, consome a API do backend
└── database/   # schema.sql — schema do Supabase (rodar no SQL Editor)
```

Isso é uma separação **física**: backend e frontend são dois processos/deploys
diferentes, que conversam por HTTP. Não é só uma reorganização de pastas —
veja `REFACTOR-NOTES-v3-monorepo.md` pra entender as implicações reais disso
(principalmente cookie de autenticação cross-origin e CORS).

## Como rodar localmente

Precisa dos dois serviços rodando ao mesmo tempo, em dois terminais:

```bash
# Terminal 1 — backend (porta 3333)
cd backend
cp .env.example .env   # preencha com suas credenciais (veja abaixo)
npm install
npm run dev

# Terminal 2 — frontend (porta 3000)
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Abra `http://localhost:3000`.

## Configuração mínima

1. **Banco**: crie um projeto em [supabase.com](https://supabase.com), rode
   `database/schema.sql` no SQL Editor. O script preserva os produtos
   existentes e migra os campos de categoria/status do schema V1.
2. **Backend** (`backend/.env`): `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `JWT_SECRET` (qualquer string aleatória longa), `FRONTEND_URL` (pro CORS).
   Os campos `WHATSAPP_*` podem ficar com qualquer valor por enquanto — só
   afetam a notificação automática de pedido, não o resto do fluxo.
3. **Frontend** (`frontend/.env.local`): `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` (a mesma do projeto), `NEXT_PUBLIC_API_URL`
   apontando pro backend (`http://localhost:3333` em dev).

Login padrão do seed: `admin@gordosalgados.com` / `admin123` — troque assim
que entrar.

## Testes

```bash
cd backend && npm test    # 64 testes (Jest + supertest)
cd frontend && npm test   # 43 testes (Jest + React Testing Library)
```

## Documentação adicional

- `REFACTOR-NOTES-v3-monorepo.md` — o que mudou nesta divisão física
  (backend/frontend/database), incluindo o motivo por trás de cada decisão
  (cookie `SameSite`, CORS, raw body do webhook) e o guia de deploy.
- `REFACTOR-NOTES-v1-v2.md` — histórico das duas rodadas de refactor
  anteriores (correção de RLS, carrinho/pedidos, rate limit, assinatura de
  webhook), de quando o projeto ainda era um Next.js único.
- `CHECKLIST-MELHORIAS.md` — checklist de qualidade/segurança do projeto,
  atualizado a cada rodada de mudanças.
- `frontend-original-README.md` — README original do template Next.js antes
  de qualquer refactor (mantido só como referência histórica).
