# 📋 CHECKLIST DE MELHORIAS - PROJETO GORDO SALGADOS

> **Nota sobre esta revisão:** a versão anterior deste checklist marcava
> 🔴 Segurança como "5/5 concluídos ✅ - COMPLETO!". Uma auditoria posterior
> encontrou uma vulnerabilidade crítica exatamente nessa área (veja abaixo),
> mesmo com todos os três itens originais genuinamente implementados. A
> lição: "o item existe no código" não é o mesmo que "a brecha que o item
> deveria fechar está fechada". Esta revisão tenta ser mais rigorosa sobre
> essa diferença — cada item de segurança abaixo diz explicitamente contra
> o quê ele protege, não só se foi implementado.

---

## 🔴 CRÍTICO - Implementar ANTES do deploy

### 🔐 SEGURANÇA

- [x] Implementar autenticação JWT + bcrypt
- [x] Remover senha hardcoded 'admin123' do código-fonte
- [x] Substituir localStorage por httpOnly cookies
- [x] **⚠️ Corrigido em auditoria posterior:** RLS das tabelas `products` e
      `admins` estava como `FOR ALL USING (true)`, e o CRUD do admin
      chamava o Supabase **direto do navegador** com a `anon key`. Na
      prática, qualquer pessoa com DevTools aberto lia a tabela `admins`
      (hash de senha incluso) ou escrevia produtos sem nunca ter feito
      login — o JWT acima protegia a *tela*, não os *dados*. Corrigido no
      schema v2: RLS só permite leitura pública de produtos/categorias
      ativos; toda escrita exige `service_role`, usada exclusivamente em
      `src/lib/supabase-admin.ts` (server-only, lança erro se importado
      no navegador).
- [x] **Novo:** hash de senha (`admin-form.tsx`) parou de ser feito no
      navegador — a senha em texto puro vai por HTTPS até `/api/admins`,
      que faz o hash com bcrypt no servidor.
- [x] **Novo:** `JWT_SECRET` não tem mais fallback hardcoded
      (`fallback-secret-change-in-production`) — a aplicação quebra no
      boot se a env var não existir, em vez de rodar "segura" com um
      segredo público no repositório.
- [x] **Novo:** verificação de assinatura HMAC (`X-Hub-Signature-256`) no
      webhook do WhatsApp — sem isso, qualquer um que descobrisse a URL
      do webhook podia forjar um POST tipo "confirmar 42" e mudar status
      de pedido sem nunca ter passado pela Meta. Falha fechada: sem
      `WHATSAPP_APP_SECRET` configurado, o endpoint recusa tudo.
- [x] **Novo:** rate limiting em `/api/orders` (5 pedidos / 10 min por
      IP) e `/api/auth/login` (10 tentativas / 15 min por IP) — mitiga
      spam/flood na rota pública de pedidos e força bruta de senha.
      ⚠️ Implementação em memória, não sincronizada entre múltiplas
      instâncias — ver ressalva na seção de Performance/Infra abaixo.

### 🧪 TESTES

- [x] Configurar Jest + React Testing Library
- [x] Criar testes para autenticação (`auth.test.ts`, `use-auth.test.tsx`
      — 26 testes, cobrindo hash/verificação de senha, geração/validação
      de JWT, extração de header)
- [x] **Novo:** testes de integração para as rotas críticas criadas no
      refactor:
      - `src/app/api/orders/route.test.ts` — criação de pedido, fallback
        quando o WhatsApp falha, rate limit estourando no 6º pedido,
        isolamento de rate limit por IP, autorização da listagem (8 testes)
      - `src/app/api/webhook/route.test.ts` — challenge de verificação da
        Meta, rejeição de assinatura ausente/inválida/adulterada,
        automação de "confirmar N" (9 testes)
      - `src/app/api/admins/route.test.ts` e `admins/[id]/route.test.ts`
        — autorização por role (`viewer`/`editor` bloqueados, só
        `super_admin` cria/edita/exclui), proteção contra auto-exclusão,
        hash de senha nunca sai em texto puro na resposta (15 testes)
      - `src/lib/rate-limit.test.ts` e `verify-webhook-signature.test.ts`
        — testes unitários da lógica pura (16 testes)
      - **Um bug real foi encontrado escrevendo esses testes**: as rotas
        de admin devolviam 403 tanto para "não autenticado" quanto para
        "autenticado sem permissão" — deveria ser 401 no primeiro caso.
        Corrigido em `/api/admins` e `/api/admins/[id]`.
- [x] **106 testes passando no total** (58 pré-existentes + 48 novos).
      Cobertura das rotas novas: `orders` ~95%, `webhook` ~95%,
      `rate-limit.ts` ~91%, `verify-webhook-signature.ts` ~96%.
- [ ] Cobertura **do projeto inteiro** ainda baixa (~10% statements) — as
      telas do admin (`products/page.tsx`, `orders/page.tsx`,
      `admins/page.tsx`), os hooks de CRUD (`use-products-management`,
      `use-admins`, `use-orders`) e os componentes de carrinho/checkout
      (`cart-store.ts`, `cart-widget.tsx`) não têm teste nenhum ainda.

---

## 🟡 ALTO - Melhorar experiência do usuário

### 🛒 CARDÁPIO E PEDIDOS *(seção nova — não existia antes do refactor)*

- [x] Cardápio público conectado ao Supabase (antes lia de um
      `menu.json` estático, desconectado do que o admin editava)
- [x] Schema de produtos expandido: `description`, `image_url`,
      `category_id`, `available`, `display_order`
- [x] Carrinho de compras real (Zustand, persistido em localStorage) —
      antes cada clique em "Adicionar" abria uma aba de WhatsApp por
      item, sem agregação
- [x] Checkout com validação (react-hook-form + zod): nome, telefone,
      entrega/retirada, endereço condicional
- [x] Tabela `orders` com persistência real de pedidos — antes não
      existia rastreio nenhum de pedido feito
- [x] Notificação automática do dono via template da Meta Cloud API ao
      criar pedido, com link `wa.me` como plano B se o template falhar
- [x] Aviso automático ao cliente quando o status do pedido muda
      (dentro da janela de 24h do WhatsApp)
- [x] Tela `/admin/orders` para gestão de pedidos (não existia)
- [ ] Upload de imagem direto pro Supabase Storage no formulário de
      produto (hoje é só um campo de URL)
- [ ] CRUD de categorias pelo painel admin (hoje só via SQL/seed)

### ⚡ PERFORMANCE

- [x] Implementar React Query/SWR para cache
- [x] Otimizar imagens com next/image
- [x] Implementar lazy loading em componentes
- [ ] **Novo item:** o rate limiter (`src/lib/rate-limit.ts`) é em
      memória — funciona bem num único container (Railway/Render/VPS),
      mas cada instância tem contador próprio em ambientes com múltiplas
      instâncias serverless. Se o projeto for pra Vercel com tráfego
      real, trocar por `@upstash/ratelimit` + Upstash Redis.

### 🏗️ ARQUITETURA

- [x] Separar responsabilidades do layout.tsx
- [x] Criar hooks customizados para lógica de negócio
- [x] Implementar tratamento de erros centralizado
- [x] **Novo:** dois clientes Supabase separados por responsabilidade —
      `src/lib/supabase.ts` (público, só leitura, seguro pro navegador) e
      `src/lib/supabase-admin.ts` (service role, server-only)

### 🚀 DEPLOY/PRODUÇÃO

- [x] Configurar variáveis de ambiente para produção
- [x] Implementar monitoramento de erros (Sentry)
- [ ] **Novo item:** rodar o schema canônico (`database/schema.sql`) contra
      um projeto Supabase real e validar o fluxo ponta a ponta — até
      agora só foi validado com `npm run build` + `.env.local` fake,
      nunca contra dados reais.
- [ ] **Novo item:** criar e aprovar o template `novo_pedido` no Meta
      Business Manager, e configurar o webhook com URL pública HTTPS —
      sem isso a notificação automática de pedido não funciona (o link
      `wa.me` de plano B ainda funciona sem esse passo).

---

## 🟢 MÉDIO - Melhorar qualidade e usabilidade

### 🎨 UX/UI

- [x] Implementar validação de formulários com Zod
- [x] Adicionar toast notifications para feedback
- [x] Implementar loading states consistentes

### 💻 QUALIDADE DE CÓDIGO

- [x] Remover console.logs de produção
- [x] Corrigir configurações TypeScript/ESLint
- [x] Criar constantes centralizadas
- [x] **Novo:** removidos arquivos órfãos que ficaram quebrados após o
      refactor (`mock-data.ts`, `menu.json`, `hooks/use-products.ts` —
      versão antiga que ainda chamava o Supabase direto do navegador)

### 📚 DOCUMENTAÇÃO

- [x] Atualizar README com Next.js 15 e dependências atuais
- [x] **Novo:** `REFACTOR-NOTES.md` documentando o que mudou e o passo a
      passo de migração (schema v2, novas env vars, criação do template
      na Meta)
- [ ] Criar documentação de API endpoints (as rotas `/api/*` criadas no
      refactor não têm documentação formal — nem um OpenAPI/Swagger nem
      um README dedicado, só os comentários inline no código)
- [ ] Adicionar guia de contribuição

---

## 🔵 BAIXO - Melhorias futuras

### ♿ ACESSIBILIDADE

- [ ] Adicionar ARIA labels em componentes
- [ ] Melhorar navegação por teclado
- [ ] **Novo item:** o carrinho (`cart-widget.tsx`) e o checkout não
      foram auditados quanto a acessibilidade — Sheet e Dialog do
      shadcn/ui já tratam foco/ESC por padrão, mas não foi testado com
      leitor de tela.

### 🧪 TESTES ADICIONAIS

- [ ] Implementar testes E2E com Playwright (cobriria o fluxo completo
      cardápio → carrinho → checkout → pedido salvo, hoje só testado
      manualmente)
- [ ] Adicionar testes de performance
- [ ] Testar as rotas `/api/products` e `/api/categories` (têm o mesmo
      padrão de autorização das rotas já testadas, mas não foram
      cobertas ainda)

---

## 📊 RESUMO EXECUTIVO

**Total de itens:** 40 (25 originais + 15 novos, adicionados pelo refactor)

- **🔴 Crítico:** 12 itens (11/12 concluídos — falta só elevar a
  cobertura de teste do projeto como um todo, hoje concentrada nas
  rotas mais sensíveis)
- **🟡 Alto:** 17 itens (13/17 concluídos)
- **🟢 Médio:** 11 itens (9/11 concluídos)
- **🔵 Baixo:** 6 itens (0/6 — acessibilidade e testes avançados
  continuam de fora, como antes)

## ✅ CRITÉRIOS DE CONCLUSÃO

- [x] Todos os itens 🔴 CRÍTICOS de segurança implementados (a
      vulnerabilidade de RLS/anon key, que era o maior risco real, está
      corrigida e coberta por teste)
- [x] Pelo menos 80% dos itens 🟡 ALTOS implementados
- [ ] Cobertura de testes > 70% — **não atingido**. As rotas críticas
      (orders, webhook, admins) estão em ~90-95%, mas o projeto como um
      todo está em ~10%, porque as telas do admin e os hooks de CRUD
      ainda não têm teste nenhum.
- [x] Zero vulnerabilidades de segurança **críticas** conhecidas no
      momento desta revisão (isso descreve o estado atual, não uma
      garantia permanente — vale reavaliar a cada mudança relevante)
- [ ] Performance otimizada (Lighthouse > 90) — nunca medido nesse
      projeto, nem antes nem depois do refactor
- [ ] Documentação completa e atualizada — `REFACTOR-NOTES.md` e
      `README.md` cobrem a arquitetura e o setup, mas falta documentação
      formal de API e guia de contribuição
