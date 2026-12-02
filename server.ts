import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import criarPedidoHandler from './api/criar-pedido.ts';
import paginaSlugHandler from './api/pagina/[slug].ts';
import excluirContaHandler from './api/excluir-conta.ts';
import cronExpurgoHandler from './api/cron/expurgo.ts';

function adaptarVercelHandler(
  handler: (req: VercelRequest, res: VercelResponse) => Promise<unknown> | unknown
) {
  return async (req: Request, res: Response) => {
    const reqAdaptado = req as unknown as VercelRequest;
    reqAdaptado.query = { ...req.query, ...req.params } as VercelRequest['query'];
    const resAdaptado = res as unknown as VercelResponse;
    await handler(reqAdaptado, resAdaptado);
  };
}

async function iniciarServidor() {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  // Rotas /api idênticas às Vercel Serverless Functions
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.post('/api/criar-pedido', adaptarVercelHandler(criarPedidoHandler));
  app.get('/api/pagina/:slug', adaptarVercelHandler(paginaSlugHandler));
  app.post('/api/excluir-conta', adaptarVercelHandler(excluirContaHandler));
  app.get('/api/cron/expurgo', adaptarVercelHandler(cronExpurgoHandler));

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build não encontrado.');
      }
    });
  }

  const port = resolverPortaServidor(isProd);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Servidor ativo em http://localhost:${port}`);
  });
}

function resolverPortaServidor(isProd: boolean): number {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--port' && args[i + 1]) {
      const p = Number(args[i + 1]);
      if (Number.isFinite(p) && p > 0) return p;
    } else if (arg.startsWith('--port=')) {
      const p = Number(arg.slice('--port='.length));
      if (Number.isFinite(p) && p > 0) return p;
    }
  }

  if (!isProd) {
    const envPort = Number(process.env.PORT);
    const nginxPort = Number(process.env.NGINX_PORT);
    if (Number.isFinite(envPort) && envPort > 0 && envPort !== nginxPort && envPort !== 8080) {
      return envPort;
    }
    const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
    return Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
  }

  const prodPort = Number(process.env.PORT);
  return Number.isFinite(prodPort) && prodPort > 0 ? prodPort : 3000;
}

void iniciarServidor();
