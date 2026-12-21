import 'dotenv/config';
import express, { Express, Request } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';

import authRouter from './routes/auth';
import adminsRouter from './routes/admins';
import productsRouter from './routes/products';
import categoriesRouter from './routes/categories';
import ordersRouter from './routes/orders';
import webhookRouter from './routes/webhook';

export function createApp(): Express {
  const app = express();

  // CORS com credentials: true é obrigatório — sem isso o navegador
  // descarta a resposta antes mesmo dela chegar no código do frontend,
  // porque o cookie de autenticação depende de credenciais cross-origin.
  // Origin não pode ser '*' quando credentials é true (o navegador recusa
  // essa combinação), por isso lemos de FRONTEND_URL explicitamente.
  app.use(
    cors({
      origin: process.env.FRONTEND_URL || 'http://localhost:3000',
      credentials: true,
    })
  );

  app.use(cookieParser());

  // O `verify` aqui guarda o corpo bruto da requisição em req.rawBody
  // ANTES do parse — é isso que a verificação de assinatura do webhook
  // usa. Sem isso, só teríamos o JSON já parseado, e um parse+stringify
  // não reproduz os bytes exatos que a Meta assinou.
  app.use(
    express.json({
      verify: (req: Request, _res, buf) => {
        (req as unknown as { rawBody: Buffer }).rawBody = buf;
      },
    })
  );

  app.use('/api', authRouter); // /api/auth/*, /api/admin/:id
  app.use('/api/admins', adminsRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/categories', categoriesRouter);
  app.use('/api/orders', ordersRouter);
  app.use('/api/webhook', webhookRouter);

  app.get('/health', (_req, res) => res.json({ 
    mensagem: 'backend rodando',
    versao: process.env.npm_package_version || 'desconhecida',
    env: process.env.NODE_ENV || 'desconhecido',
  
  }));

  return app;
}

// Só sobe o servidor de verdade quando este arquivo é executado
// diretamente (node dist/server.js) — não quando é importado pelos
// testes, que usam supertest direto sobre o app do createApp().
if (require.main === module) {
  const app = createApp();
  const PORT = process.env.PORT || 3333;
  app.listen(PORT, () => console.log(`Backend rodando na porta ${PORT}`));
}
