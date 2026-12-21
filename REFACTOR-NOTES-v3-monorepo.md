# Notas da migração — monorepo físico (backend / frontend / database)

Este documento cobre só a mudança de arquitetura mais recente: sair de um
Next.js único (com rotas `/api/*` internas) para dois serviços separados.
Para o histórico das rodadas anteriores (correção de RLS, carrinho, rate
limit, assinatura de webhook), veja `REFACTOR-NOTES-v1-v2.md`.

## Por que isso é uma mudança de arquitetura, não só de pastas

Mover `src/app/api` pra uma pasta `backend/` dentro do mesmo projeto Next.js
não funcionaria — o App Router do Next.js exige que as rotas de API fiquem
dentro da própria estrutura `app/` para funcionarem como funções serverless.
A única forma de ter uma pasta `backend/` de verdade era tirar essas rotas
do Next.js e transformá-las num servidor Express separado, que roda como
outro processo/deploy. É isso que foi feito.

## O que mudou, tecnicamente

### Backend (novo projeto Express + TypeScript)
- Todas as rotas que viviam em `src/app/api/**/route.ts` viraram rotas
  Express em `backend/src/routes/*.ts`.
- `NextRequest`/`NextResponse` → `Request`/`Response` do Express.
- O middleware de auth (`getAdminFromRequest`, `requireRole`) foi reescrito
  como middleware Express de verdade (`backend/src/middleware/require-admin.ts`).
  Nessa reescrita, os dois viraram consistentes desde o início: 401 pra "não
  autenticado" e 403 pra "autenticado sem permissão" — no Next.js isso tinha
  sido corrigido depois que os testes acusaram os dois casos caindo em 403.
- `auth.ts` (JWT + bcrypt) saiu do frontend e agora só existe no backend —
  fazia sentido no Next.js porque as rotas de API rodavam no mesmo processo;
  agora que é um servidor separado, essa lógica não tem motivo nenhum pra
  existir no bundle do frontend.
- `getClientIp()` (usado pelo rate limiter) foi reescrito: a versão Next.js
  lia da Fetch API `Headers` (`request.headers.get(...)`); o Express expõe
  um objeto plano (`req.headers['x-forwarded-for']`), então a função mudou
  de assinatura.

### Cookie de autenticação — o ponto mais delicado da migração

A versão Next.js usava `sameSite: 'strict'` no cookie, porque frontend e
backend eram o mesmo domínio. Isso **quebraria silenciosamente** agora:
- Um cookie `SameSite=Strict` nunca é enviado numa requisição cross-site,
  nem em fetch/XHR nem em navegação. Login pareceria funcionar (o backend
  seta o cookie, a resposta chega OK), mas toda chamada seguinte (`/api/orders`,
  `/api/products`, etc.) voltaria 401, porque o navegador nunca reenvia o
  cookie pro backend.
- A correção: em produção, `sameSite: 'none'` + `secure: true` (obrigatório
  sempre que `SameSite=None`). Em desenvolvimento local, portas diferentes
  (`localhost:3000` e `localhost:3333`) ainda contam como "same-site" pela
  definição de site (mesmo domínio-base), então `sameSite: 'lax'` já
  funciona sem precisar de HTTPS local.
- Ver `backend/src/routes/auth.ts`, função `cookieOptions()`.

### CORS
- `backend/src/server.ts` usa `cors({ origin: FRONTEND_URL, credentials: true })`.
- `credentials: true` é obrigatório — sem isso, o navegador descarta a
  resposta antes do código do frontend conseguir lê-la, porque a requisição
  depende de credenciais cross-origin (o cookie).
- `origin` não pode ser `'*'` quando `credentials: true` — o navegador
  recusa essa combinação. Por isso `FRONTEND_URL` é uma env var explícita,
  não um wildcard.

### Frontend
- `src/lib/api-client.ts` (novo): todo `fetch('/api/...')` virou
  `apiFetch('/api/...')`, que monta a URL completa a partir de
  `NEXT_PUBLIC_API_URL` e já manda `credentials: 'include'` — sem isso o
  cookie nunca viajaria numa chamada cross-origin.
- Removidos do frontend: `src/lib/auth.ts`, `supabase-admin.ts`,
  `whatsapp.ts`, `rate-limit.ts`, `verify-webhook-signature.ts`,
  `require-admin.ts` — todos agora só existem no backend.
- `bcryptjs` e `jsonwebtoken` saíram do `package.json` do frontend (não são
  mais usados ali).

### Webhook — corpo bruto (raw body) através de um processo diferente
- No Next.js, `request.text()` dava acesso direto ao corpo bruto antes do
  parse. No Express, isso precisou de um passo a mais: `express.json({ verify })`
  em `server.ts` guarda o buffer bruto em `req.rawBody` antes do parse — é
  esse buffer que a verificação de assinatura HMAC usa. Sem esse passo, só
  teríamos o JSON já parseado e reserializado, que não reproduz os bytes
  exatos que a Meta assinou (a assinatura sempre falharia).

## Testes

Os testes de rota, que no Next.js usavam `NextRequest` diretamente, foram
reescritos com `supertest` contra o app Express (`createApp()` em
`server.ts` é exportado separado do `.listen()` exatamente para isso — os
testes nunca sobem um servidor de verdade, só fazem requisições in-process).

- `backend/src/routes/orders.test.ts` — 8 testes
- `backend/src/routes/webhook.test.ts` — 9 testes
- `backend/src/routes/admins.test.ts` — 15 testes
- `backend/src/lib/*.test.ts` — 32 testes (auth, rate-limit, verify-webhook-signature)
- **Total: 64 testes no backend**, todos passando, cobrindo os mesmos
  cenários que a suíte anterior no Next.js cobria.

Além dos testes automatizados, o backend foi validado com requisições HTTP
reais (`curl`) contra o servidor compilado rodando de verdade: `/health`,
verificação do webhook (token certo/errado), `/api/orders` sem cookie
(401), CORS preflight, e webhook sem assinatura (401) — todos se
comportaram como esperado.

## Deploy

Agora são **dois deploys separados**:

- **Backend**: qualquer serviço que rode um processo Node contínuo —
  Railway, Render, Fly.io. Não pode ser Vercel/Netlify no plano serverless
  puro sem ajustes, porque o rate limiter em memória (`rate-limit.ts`)
  depende de um processo de vida longa com estado — em functions
  serverless que reciclam a cada invocação, o rate limit não teria efeito
  nenhum. Configure as env vars de `backend/.env.example`, `npm run build`
  então `npm start`.
- **Frontend**: Vercel (o normal para Next.js). Configure
  `NEXT_PUBLIC_API_URL` apontando pra URL pública do backend already
  deployado, e `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- **Webhook da Meta**: a URL pública agora é a do **backend**
  (`https://sua-api.com/api/webhook`), não mais do frontend.

## O que NÃO mudou

Toda a lógica de negócio (RLS, carrinho, pedidos, notificação automática,
rate limit, verificação de assinatura) é a mesma da versão anterior —
só o "encanamento" em volta dela mudou de lugar. Se algo se comportava de
um jeito específico antes (ex: 5 pedidos/10min por IP), continua se
comportando exatamente igual agora.
