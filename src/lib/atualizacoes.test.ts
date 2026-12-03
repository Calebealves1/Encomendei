import fs from 'fs';
import path from 'path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, expect, it } from 'vitest';
import criarPedidoHandler from '../../api/criar-pedido';
import cronExpurgoHandler from '../../api/cron/expurgo';
import excluirContaHandler from '../../api/excluir-conta';
import {
  AVISO_CONTROLE_MANUAL,
  PLANOS,
  PRECO_PREMIUM_MENSAL,
  SLUGS_RESERVADOS,
  STATUS_ARQUIVADOS,
  STATUS_KANBAN_PRINCIPAIS,
  calcularDataEntregaEstimada,
  calcularOrcamentoArtesanal,
  estaElegivelParaExpurgo,
  formatarContatoPedido,
  formatarDataBr,
  formatarLabelTipoContato,
  formatarMoedaBrl,
  normalizarPlano,
  normalizarSlug,
  normalizarStatusLegado,
  proximaVersaoOrcamento,
  validarConsentimentoLgpd,
  validarSlug,
} from './regras';

function lerArquivo(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function criarMockRes() {
  const resultado = {
    statusCode: 200,
    body: null as unknown,
  };
  const res = {
    status(code: number) {
      resultado.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      resultado.body = payload;
      return res;
    },
  } as unknown as VercelResponse;

  return { res, resultado };
}

describe('T1 — Rebranding integral para Encomendei e limpeza de integrações removidas', () => {
  it('atualiza metadados, HTML, pacote, .env.example e páginas para Encomendei', () => {
    const pkg = JSON.parse(lerArquivo('package.json')) as { name: string; scripts: Record<string, string> };
    const metadata = JSON.parse(lerArquivo('metadata.json')) as { name: string; description: string };
    const html = lerArquivo('index.html');
    const envEx = lerArquivo('.env.example');

    expect(pkg.name).toBe('encomendei');
    expect(pkg.scripts.test).toBe('vitest run');
    expect(metadata.name).toBe('Encomendei');
    expect(html).toContain('<title>Encomendei');
    expect(envEx).not.toContain('RESEND');
    expect(fs.existsSync(path.resolve(process.cwd(), 'api/notificar-pedido.ts'))).toBe(false);
  });

  it('não contém links de disparo automático ou nomes comerciais legados nas telas principais', () => {
    const arquivos = [
      'src/components/Navbar.tsx',
      'src/pages/LandingPage.tsx',
      'src/pages/AuthPage.tsx',
      'src/pages/PrivacidadePage.tsx',
      'src/pages/PaginaPublicaArtesao.tsx',
      'src/pages/PainelArtesao.tsx',
      'src/components/ModalDetalhePedido.tsx',
      'src/components/CalculadoraOrcamento.tsx',
    ];

    for (const arq of arquivos) {
      const conteudo = lerArquivo(arq);
      expect(conteudo).not.toMatch(/wa\.me|mailto:|Plano Pro|Link na Bio|Ofício|Oficio/);
    }
  });
});

describe('T2 & T3 — Contato único, retrocompatibilidade, planos e vitrine sem exposição de plano', () => {
  it('formata corretamente contato novo e pedidos legados com clienteEmail/clienteWhatsApp', () => {
    expect(formatarLabelTipoContato('telefone')).toBe('Telefone / WhatsApp');
    expect(formatarLabelTipoContato('email')).toBe('E-mail');
    expect(formatarLabelTipoContato('rede_social')).toBe('Rede social');

    expect(
      formatarContatoPedido({
        contatoTipo: 'rede_social',
        contatoValor: '@ceramica_vila',
      })
    ).toEqual({
      rotulo: 'Rede social',
      valor: '@ceramica_vila',
    });

    expect(
      formatarContatoPedido({
        clienteEmail: 'cliente@exemplo.com',
        clienteWhatsApp: '71999990000',
      })
    ).toEqual({
      rotulo: 'E-mail',
      valor: 'cliente@exemplo.com',
      secundario: 'Telefone / WhatsApp: 71999990000',
    });
  });

  it('vitrine pública não menciona Plano Free, Plano Premium ou cota mensal do artesão', () => {
    const paginaPublica = lerArquivo('src/pages/PaginaPublicaArtesao.tsx');
    expect(paginaPublica).not.toMatch(/Plano Free|Plano Premium|de 10 pedidos/);
    expect(paginaPublica).toContain('MENSAGEM_LIMITE_PUBLICO');
    expect(paginaPublica).toContain('MAX_IMAGENS_POR_PEDIDO');
  });

  it('mantém planos Free e Premium (R$ 19/mês) sem comissão e normaliza IDs legados', () => {
    expect(Object.keys(PLANOS)).toEqual(['gratuito', 'premium']);
    expect(PRECO_PREMIUM_MENSAL).toBe(19);
    expect(normalizarPlano('gratuito')).toBe('gratuito');
    expect(normalizarPlano('premium')).toBe('premium');
    expect(normalizarPlano('tier_antigo')).toBe('premium');
  });
});

describe('T4, T5, T6 & T7 — Utilitários de negócio, RT-*, Kanban e calculadora', () => {
  it('normaliza slugs e bloqueia rotas reservadas (RT-SLUG)', () => {
    expect(normalizarSlug('Ateliê da Maria & José!')).toBe('atelie-da-maria-jose');
    expect(validarSlug('atelie-da-maria').valido).toBe(true);
    expect(validarSlug('ab').valido).toBe(false);
    for (const reservado of SLUGS_RESERVADOS) {
      expect(validarSlug(reservado).valido).toBe(false);
    }
  });

  it('exige consentimento LGPD estritamente true e valida expurgo após 365 dias (RT-LGPD / RT-EXPURGO)', () => {
    expect(validarConsentimentoLgpd(true)).toBe(true);
    expect(validarConsentimentoLgpd(false)).toBe(false);
    expect(validarConsentimentoLgpd('true')).toBe(false);

    const agora = Date.UTC(2026, 11, 2);
    const ha400Dias = agora - 400 * 24 * 60 * 60 * 1000;
    const ha100Dias = agora - 100 * 24 * 60 * 60 * 1000;

    expect(estaElegivelParaExpurgo('Entregue', ha400Dias, agora)).toBe(true);
    expect(estaElegivelParaExpurgo('Cancelado', ha400Dias, agora)).toBe(true);
    expect(estaElegivelParaExpurgo('Recusado', ha100Dias, agora)).toBe(false);
    expect(estaElegivelParaExpurgo('Em Produção', ha400Dias, agora)).toBe(false);
  });

  it('normaliza status legados, versiona orçamentos, calcula entrega e formata BRL/data', () => {
    expect(normalizarStatusLegado('Em Orçamento')).toBe('Novo');
    expect(normalizarStatusLegado('Aguardando Aprovação')).toBe('Orçamento Enviado');
    expect(normalizarStatusLegado('Pronto')).toBe('Pronto');

    expect(proximaVersaoOrcamento([])).toBe(1);
    expect(proximaVersaoOrcamento([1, 2, 4])).toBe(5);

    const dataBase = new Date('2026-05-01T15:00:00Z');
    expect(calcularDataEntregaEstimada(10, dataBase)).toBe('2026-05-11');
    expect(formatarDataBr('2026-05-11')).toBe('11/05/2026');
    expect(formatarMoedaBrl(150)).toContain('150,00');
  });

  it('calculadora não contém taxas indiretas, taxa de plataforma ou desconto no cálculo', () => {
    const calcCode = lerArquivo('src/components/CalculadoraOrcamento.tsx');
    expect(calcCode).not.toMatch(/percentualIndireto|taxaPlataforma|descontoValor/);
    expect(calcCode).not.toContain('Sinal de entrada');
    expect(calcCode).toContain('modelosMateriais');

    const res = calcularOrcamentoArtesanal({
      horasTrabalho: 4,
      valorHora: 20,
      itensMateriais: [{ id: '1', nome: 'Insumos', quantidade: 1, custoUnitario: 40 }],
      percentualMargem: 25,
    });
    expect(res.precoCalculado).toBe(150);
    expect(res.precoFinal).toBe(150);
  });

  it('Painel e Modal aplicam 7 colunas, Arquivados, controle manual e recursos Premium', () => {
    const painel = lerArquivo('src/pages/PainelArtesao.tsx');
    const modal = lerArquivo('src/components/ModalDetalhePedido.tsx');

    expect(STATUS_KANBAN_PRINCIPAIS).toHaveLength(7);
    expect(STATUS_ARQUIVADOS).toEqual(['Recusado', 'Cancelado']);
    expect(AVISO_CONTROLE_MANUAL).toBe('Controle manual • o sistema não envia mensagens');

    expect(painel).toContain('Minha página');
    expect(painel).toContain('Arquivados');
    expect(painel).toContain('Relatórios');
    expect(painel).toContain('modelosMateriais');
    expect(painel).toContain('Migrar para o Premium');
    expect(modal).toContain('AVISO_CONTROLE_MANUAL');
    expect(modal).toContain('Criar novo pedido a partir deste');
  });
});

describe('T8 — Endpoints serverless e sincronia de regras/blueprint', () => {
  it('POST /api/criar-pedido rejeita método inválido, dados incompletos, contato inválido, >3 imagens e ausência de LGPD antes de acessar o banco', async () => {
    const rMethod = criarMockRes();
    await criarPedidoHandler({ method: 'GET' } as VercelRequest, rMethod.res);
    expect(rMethod.resultado.statusCode).toBe(405);

    const rBody = criarMockRes();
    await criarPedidoHandler(
      {
        method: 'POST',
        body: {
          slug: 'painel', // reservado
          clienteNome: 'A',
          contatoTipo: 'telefone',
          contatoValor: '123',
          categoria: '',
          titulo: 'Oi',
          descricao: 'Curta',
          consentimentoLgpd: false,
          imagens: [1, 2, 3, 4],
        },
      } as unknown as VercelRequest,
      rBody.res
    );
    expect(rBody.resultado.statusCode).toBe(400);
    const body = rBody.resultado.body as { ok: boolean; campos: Record<string, string> };
    expect(body.ok).toBe(false);
    expect(body.campos.slug).toBeDefined();
    expect(body.campos.clienteNome).toBeDefined();
    expect(body.campos.contatoValor).toBeDefined();
    expect(body.campos.consentimentoLgpd).toBeDefined();
    expect(body.campos.imagens).toContain('3');
  });

  it('POST /api/excluir-conta e GET /api/cron/expurgo exigem método e autenticação Bearer', async () => {
    const rExcl = criarMockRes();
    await excluirContaHandler({ method: 'POST', headers: {} } as unknown as VercelRequest, rExcl.res);
    expect(rExcl.resultado.statusCode).toBe(401);

    const rCron = criarMockRes();
    await cronExpurgoHandler({ method: 'GET', headers: {} } as unknown as VercelRequest, rCron.res);
    expect(rCron.resultado.statusCode).toBe(401);
  });

  it('firebase-blueprint.json, firestore.rules e security_spec.md estão sincronizados', () => {
    const blueprint = lerArquivo('firebase-blueprint.json');
    const rules = lerArquivo('firestore.rules');
    const spec = lerArquivo('security_spec.md');

    expect(blueprint).toContain('"contatoTipo"');
    expect(blueprint).toContain('"contatoValor"');
    expect(blueprint).toContain('"ModeloMaterial"');
    expect(blueprint).not.toContain('"atelie"');

    expect(rules).toContain('allow list: if isSignedIn() && request.auth.uid == uid;');
    expect(rules).toContain('allow list: if (isSignedIn() && request.auth.uid == uid) || resource.data.uid == uid;');
    expect(rules).toContain('data.totalImagens is number && data.totalImagens >= 0 && data.totalImagens <= 3');

    expect(spec).toContain('Encomendei');
    expect(spec).toContain('RT-EXPURGO');
  });

  it('implementa guia de tutoriais curtos no painel, botão de reabrir no onboarding, aviso visual no Kanban e destrave mensal', () => {
    const painel = lerArquivo('src/pages/PainelArtesao.tsx');
    const paginaPublica = lerArquivo('src/pages/PaginaPublicaArtesao.tsx');
    const guia = lerArquivo('src/components/GuiaTutoriaisCurtos.tsx');
    const rules = lerArquivo('firestore.rules');

    expect(guia).toContain('Recolher tutorial');
    expect(guia).toContain('Divulgue sua página pública');
    expect(guia).toContain('Calcule o preço sem chute');
    expect(guia).toContain('Negocie fora e mova o card');
    expect(guia).toContain('Feche ou crie novo pedido');

    expect(painel).toContain('GuiaTutoriaisCurtos');
    expect(painel).toContain('Reabrir tutorial');
    expect(painel).toContain('encomendei_tutorial_oculto_');
    expect(painel).toContain('encomendei_ultimo_visto_');
    expect(painel).toContain('aguardando triagem');
    expect(painel).toContain("Filtrar &apos;Novo&apos;");
    expect(painel).toContain('Marcar como vistos');
    expect(painel).toContain('Novo pedido');
    expect(painel).toContain('resolverDisponibilidadeMensal');
    expect(painel).not.toContain('animate-pulse');

    expect(paginaPublica).toContain('resolverDisponibilidadeMensal');
    expect(rules).toContain('existing().mesContagem != currentBahiaMes()');
  });

  it('oferece tela dedicada de portfólio no painel e edição pelo proprietário na página pública', () => {
    const formPortfolio = lerArquivo('src/components/FormItemPortfolio.tsx');
    const painel = lerArquivo('src/pages/PainelArtesao.tsx');
    const paginaPublica = lerArquivo('src/pages/PaginaPublicaArtesao.tsx');

    expect(formPortfolio).toContain('Adicionar peça ao portfólio');
    expect(formPortfolio).toContain('Editar peça do portfólio');
    expect(formPortfolio).toContain('comprimirImagemNoNavegador');
    expect(formPortfolio).toContain('Publicar no portfólio');

    expect(painel).toContain("aba === 'portfolio'");
    expect(painel).toContain('Portfólio de peças');
    expect(painel).toContain('Adicionar fotos ao portfólio');
    expect(painel).toContain('FormItemPortfolio');
    expect(painel).toContain('useSearchParams');

    expect(paginaPublica).toContain('FormItemPortfolio');
    expect(paginaPublica).toContain('Adicionar primeira peça ao portfólio');
    expect(paginaPublica).toContain('/painel?aba=portfolio');
    expect(paginaPublica).toContain(
      'Este ateliê ainda não publicou fotos no portfólio, mas você pode descrever sua ideia no formulário abaixo.'
    );
  });

  it('separa abas de logado (Portfólio, Quadro Kanban, Painel) e cliente não logado (Buscar portfólio, Formulário do pedido)', () => {
    const navbar = lerArquivo('src/components/Navbar.tsx');
    const landing = lerArquivo('src/pages/LandingPage.tsx');
    const painel = lerArquivo('src/pages/PainelArtesao.tsx');
    const app = lerArquivo('src/App.tsx');
    const buscar = lerArquivo('src/pages/BuscarPortfoliosPage.tsx');
    const pedido = lerArquivo('src/pages/FormularioPedidoPublicoPage.tsx');

    expect(navbar).not.toContain('Página de exemplo');
    expect(navbar).not.toContain('Acessar ateliê');
    expect(navbar).toContain('Portfólio');
    expect(navbar).toContain('Quadro Kanban');
    expect(navbar).toContain('Painel');
    expect(navbar).toContain('Página inicial');
    expect(navbar).toContain('Calculadora');
    expect(navbar).toContain('Planos');
    expect(navbar).toContain('Buscar portfólio');
    expect(navbar).toContain('Criar seu ateliê');

    expect(landing).not.toContain('Página de exemplo');
    expect(landing).not.toContain('Acessar ateliê');
    expect(landing).toContain('Navigate to="/painel"');
    expect(landing).toContain('Buscar portfólio');
    expect(landing).toContain('Criar seu ateliê');

    expect(painel).toContain('<Navbar />');
    expect(painel).toContain('Quadro Kanban');
    expect(painel).toContain("aba === 'painel'");
    expect(painel).toContain("visaoPedidos === 'kanban'");
    expect(painel).toContain("visaoPedidos === 'arquivados'");

    expect(app).toContain('/explorar');
    expect(app).toContain('/pedido');
    expect(app).toContain('/calculadora');
    expect(app).toContain('/planos');
    expect(app).toContain('/entrar');
    expect(navbar).toContain('to="/calculadora"');
    expect(navbar).toContain('to="/planos"');
    expect(navbar).toContain('to="/entrar?modo=login"');
    expect(navbar).toContain('to="/entrar?modo=cadastro"');
    expect(landing).toContain('to="/entrar?modo=login"');
    expect(buscar).toContain('Buscar portfólio de ateliês');
    expect(pedido).toContain('Formulário do pedido');
  });

  it('remove seção e menções de planos da aba de calculadora', () => {
    const calcPage = lerArquivo('src/pages/CalculadoraPublicaPage.tsx');
    const planosPage = lerArquivo('src/pages/PlanosPage.tsx');
    const calcCode = lerArquivo('src/components/CalculadoraOrcamento.tsx');

    expect(calcPage).not.toMatch(/Planos|PLANOS/);
    expect(planosPage).toContain('Plano {plano.nome}');
    expect(calcCode).not.toContain('Plano Premium');
  });

  it('exibe feedback visível próximo ao botão de envio do pedido e comprime fotos progressivamente', () => {
    const paginaPublica = lerArquivo('src/pages/PaginaPublicaArtesao.tsx');
    const imagens = lerArquivo('src/lib/imagens.ts');

    expect(paginaPublica).toContain('erroBotaoRef');
    expect(paginaPublica).toContain('rolarParaErro');
    expect(paginaPublica).toContain('data-campo-invalido');
    expect(paginaPublica).toContain('erroImagem');
    expect(imagens).toContain('inferirMimeImagem');
    expect(imagens).toContain('960, 720, 512');
  });
});



