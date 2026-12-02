import { describe, expect, it } from 'vitest';
import {
  AVISO_CONTROLE_MANUAL,
  LIMITE_PEDIDOS_FREE,
  MAX_IMAGENS_POR_PEDIDO,
  MENSAGEM_LIMITE_PUBLICO,
  MENSAGEM_TRANSICAO_BLOQUEADA,
  PLANOS,
  PRECO_PREMIUM_MENSAL,
  STATUS_ARQUIVADOS,
  STATUS_KANBAN_PRINCIPAIS,
  TRANSICOES_RN04,
  calcularOrcamentoArtesanal,
  contarPedidosRegistradosNoMes,
  diasRestantesValidade,
  ehStatusTerminal,
  estaOrcamentoExpirado,
  identificarPedidosNovosRecentes,
  normalizarPlano,
  obterMesReferenciaBahia,
  obterTransicoesManuais,
  podeEditarPreco,
  podeTransicionarStatus,
  resolverDisponibilidadeMensal,
  validarContatoCliente,
  validarListaImagensPedido,
  verificarLimitePlano,
  type StatusPedido,
} from './regras';

describe('RN01 e RN06 — Cota mensal Free/Premium e fuso America/Bahia', () => {
  it('define Free = 10 pedidos/mês, Premium = R$ 19/mês ilimitado e sem comissão', () => {
    expect(LIMITE_PEDIDOS_FREE).toBe(10);
    expect(PRECO_PREMIUM_MENSAL).toBe(19);
    expect(PLANOS.gratuito.limitePedidosMes).toBe(10);
    expect(PLANOS.premium.limitePedidosMes).toBeNull();
    expect(PLANOS.premium.precoMensal).toBe(19);
    expect(MENSAGEM_LIMITE_PUBLICO).toBe('Este artesão não está recebendo novos pedidos no momento');
  });

  it('normaliza plano gratuito, premium e eventuais ids legados sem quebrar contas antigas', () => {
    expect(normalizarPlano('gratuito')).toBe('gratuito');
    expect(normalizarPlano(undefined)).toBe('gratuito');
    expect(normalizarPlano('premium')).toBe('premium');
    expect(normalizarPlano('legado_pago')).toBe('premium');
  });

  it('conta todo pedido registrado no mês (inclusive Recusado, Sem retorno e Cancelado)', () => {
    const mes = '2026-05';
    const baseData = new Date('2026-05-10T15:00:00Z');
    const pedidos = [
      { status: 'Novo', criadoEm: baseData },
      { status: 'Orçamento Enviado', criadoEm: baseData },
      { status: 'Sem retorno', criadoEm: baseData },
      { status: 'Aprovado', criadoEm: baseData },
      { status: 'Em Produção', criadoEm: baseData },
      { status: 'Pronto', criadoEm: baseData },
      { status: 'Entregue', criadoEm: baseData },
      { status: 'Recusado', criadoEm: baseData },
      { status: 'Cancelado', criadoEm: baseData },
      // Pedido de mês anterior no fuso America/Bahia (02:30 UTC == 23:30 de 30/04 em Salvador)
      { status: 'Novo', criadoEm: new Date('2026-05-01T02:30:00Z') },
      // Pedido sem timestamp (não registrado)
      { status: 'Novo', criadoEm: null },
    ];

    expect(contarPedidosRegistradosNoMes(pedidos, mes)).toBe(9);
  });

  it('vira o mês exatamente à 00:00 de America/Bahia (UTC-3)', () => {
    expect(obterMesReferenciaBahia(new Date('2026-05-01T02:59:59Z'))).toBe('2026-04');
    expect(obterMesReferenciaBahia(new Date('2026-05-01T03:00:00Z'))).toBe('2026-05');
  });

  it('bloqueia no 10º pedido no plano Free e libera ilimitado no Premium', () => {
    expect(verificarLimitePlano('gratuito', 9)).toEqual({
      permitido: true,
      limite: 10,
      restante: 1,
      atingiuLimite: false,
    });
    expect(verificarLimitePlano('gratuito', 10)).toEqual({
      permitido: false,
      limite: 10,
      restante: 0,
      atingiuLimite: true,
    });
    expect(verificarLimitePlano('premium', 250)).toEqual({
      permitido: true,
      limite: null,
      restante: null,
      atingiuLimite: false,
    });
  });

  it('destrava aceitandoPedidos=false residual na virada do mês e libera Premium sem trava', () => {
    // Mês anterior travado com aceitandoPedidos: false deve destravar no novo mês com uso 0
    expect(
      resolverDisponibilidadeMensal({
        plano: 'gratuito',
        usoNoMes: 0,
        aceitandoPedidos: false,
        mesArmazenado: '2026-04',
        mesAtual: '2026-05',
      })
    ).toEqual({
      mesAtual: '2026-05',
      usoEfetivoMes: 0,
      permitido: true,
      atingiuLimite: false,
      limite: 10,
      restante: 10,
      pausadoManualmente: false,
    });

    // No mesmo mês, pausa ou trava em aceitandoPedidos=false continua bloqueando
    expect(
      resolverDisponibilidadeMensal({
        plano: 'gratuito',
        usoNoMes: 4,
        aceitandoPedidos: false,
        mesArmazenado: '2026-05',
        mesAtual: '2026-05',
      })
    ).toMatchObject({
      permitido: false,
      atingiuLimite: true,
      pausadoManualmente: true,
      restante: 0,
    });

    // 10 pedidos no mês atual bloqueiam independentemente da flag
    expect(
      resolverDisponibilidadeMensal({
        plano: 'gratuito',
        usoNoMes: 10,
        aceitandoPedidos: true,
        mesArmazenado: '2026-05',
        mesAtual: '2026-05',
      })
    ).toMatchObject({
      permitido: false,
      atingiuLimite: true,
      restante: 0,
    });

    // Premium nunca trava, mesmo com aceitandoPedidos=false legado
    expect(
      resolverDisponibilidadeMensal({
        plano: 'premium',
        usoNoMes: 45,
        aceitandoPedidos: false,
        mesArmazenado: '2026-04',
        mesAtual: '2026-05',
      })
    ).toEqual({
      mesAtual: '2026-05',
      usoEfetivoMes: 45,
      permitido: true,
      atingiuLimite: false,
      limite: null,
      restante: null,
      pausadoManualmente: false,
    });
  });

  it('identifica pedidos recentes em Novo pela janela de 24h ou pelo último visto', () => {
    const agora = Date.UTC(2026, 4, 15, 18, 0, 0);
    const pedidos = [
      { id: 'p1', status: 'Novo', criadoEm: agora - 2 * 60 * 60 * 1000 }, // 2h atrás
      { id: 'p2', status: 'Novo', criadoEm: agora - 30 * 60 * 60 * 1000 }, // 30h atrás
      { id: 'p3', status: 'Orçamento Enviado', criadoEm: agora - 1 * 60 * 60 * 1000 }, // já triado
    ];

    // Sem último visto registrado, considera últimas 24h apenas em "Novo"
    expect(identificarPedidosNovosRecentes(pedidos, null, agora).map((p) => p.id)).toEqual(['p1']);

    // Com último visto antes de p1 e depois de p2
    const vistoAntesP1 = agora - 5 * 60 * 60 * 1000;
    expect(identificarPedidosNovosRecentes(pedidos, vistoAntesP1, agora).map((p) => p.id)).toEqual([
      'p1',
    ]);

    // Após marcar como vistos, zera os avisos
    expect(identificarPedidosNovosRecentes(pedidos, agora, agora)).toEqual([]);
  });
});

describe('RN02 — Calculadora pura de precificação artesanal', () => {
  it('calcula exatamente o caso oficial: 4h × R$ 20 + R$ 40 materiais + margem 25% = R$ 150,00', () => {
    const resultado = calcularOrcamentoArtesanal({
      horasTrabalho: 4,
      valorHora: 20,
      itensMateriais: [
        { id: '1', nome: 'Linha', quantidade: 2, custoUnitario: 12 },
        { id: '2', nome: 'Tecido', quantidade: 1, custoUnitario: 16 },
      ],
      percentualMargem: 25,
    });

    expect(resultado.custoMaoDeObra).toBe(80);
    expect(resultado.custoMateriais).toBe(40);
    expect(resultado.custoBase).toBe(120);
    expect(resultado.precoCalculado).toBe(150);
    expect(resultado.precoAjustado).toBeNull();
    expect(resultado.precoFinal).toBe(150);
    expect(resultado.valorTotal).toBe(150);
  });

  it('preserva precoCalculado e usa precoAjustado como precoFinal quando informado', () => {
    const resultado = calcularOrcamentoArtesanal({
      horasTrabalho: 4,
      valorHora: 20,
      itensMateriais: [{ id: '1', nome: 'Kit', quantidade: 1, custoUnitario: 40 }],
      percentualMargem: 25,
      precoAjustado: 135,
    });

    expect(resultado.precoCalculado).toBe(150);
    expect(resultado.precoAjustado).toBe(135);
    expect(resultado.precoFinal).toBe(135);
    expect(resultado.lucroLiquidoEstimado).toBe(15);
  });
});

describe('RN03 / RN04 — Máquina de estados Kanban e Arquivados', () => {
  it('mantém exatamente 7 colunas operacionais no Kanban e 2 status em Arquivados', () => {
    expect(STATUS_KANBAN_PRINCIPAIS).toEqual([
      'Novo',
      'Orçamento Enviado',
      'Sem retorno',
      'Aprovado',
      'Em Produção',
      'Pronto',
      'Entregue',
    ]);
    expect(STATUS_ARQUIVADOS).toEqual(['Recusado', 'Cancelado']);
    expect(AVISO_CONTROLE_MANUAL).toBe('Controle manual • o sistema não envia mensagens');
    expect(MENSAGEM_TRANSICAO_BLOQUEADA).toBe('Esta mudança de status não é permitida');
  });

  it('permite somente as transições oficiais da RN04', () => {
    expect(TRANSICOES_RN04['Novo']).toEqual(['Orçamento Enviado', 'Cancelado']);
    expect(TRANSICOES_RN04['Orçamento Enviado']).toEqual([
      'Aprovado',
      'Recusado',
      'Sem retorno',
      'Cancelado',
    ]);
    expect(TRANSICOES_RN04['Sem retorno']).toEqual([
      'Orçamento Enviado',
      'Aprovado',
      'Recusado',
      'Cancelado',
    ]);
    expect(TRANSICOES_RN04['Aprovado']).toEqual(['Em Produção', 'Cancelado']);
    expect(TRANSICOES_RN04['Em Produção']).toEqual(['Pronto', 'Cancelado']);
    expect(TRANSICOES_RN04['Pronto']).toEqual(['Entregue', 'Cancelado']);

    expect(podeTransicionarStatus('Novo', 'Orçamento Enviado')).toBe(true);
    expect(podeTransicionarStatus('Novo', 'Aprovado')).toBe(false);
    expect(podeTransicionarStatus('Novo', 'Entregue')).toBe(false);
    expect(podeTransicionarStatus('Aprovado', 'Orçamento Enviado')).toBe(false);
    expect(podeTransicionarStatus('Orçamento Enviado', 'Sem retorno')).toBe(true);

    // Sem retorno é transição automática, portanto fora das transições manuais do menu
    expect(obterTransicoesManuais('Orçamento Enviado')).toEqual([
      'Aprovado',
      'Recusado',
      'Cancelado',
    ]);
  });

  it('bloqueia qualquer saída dos estados finais Entregue, Recusado e Cancelado', () => {
    const finais: StatusPedido[] = ['Entregue', 'Recusado', 'Cancelado'];
    for (const statusFinal of finais) {
      expect(ehStatusTerminal(statusFinal)).toBe(true);
      expect(TRANSICOES_RN04[statusFinal]).toEqual([]);
      expect(podeTransicionarStatus(statusFinal, 'Novo')).toBe(false);
      expect(podeTransicionarStatus(statusFinal, 'Orçamento Enviado')).toBe(false);
    }
  });
});

describe('RN07 — Validade de 7 dias em Orçamento Enviado', () => {
  it('expira após exatos 7 dias a partir do envio', () => {
    const envio = Date.UTC(2026, 4, 1, 12, 0, 0);
    const seisDiasDepois = envio + 6 * 24 * 60 * 60 * 1000;
    const seteDiasDepois = envio + 7 * 24 * 60 * 60 * 1000;

    expect(estaOrcamentoExpirado('Orçamento Enviado', envio, seisDiasDepois)).toBe(false);
    expect(diasRestantesValidade(envio, seisDiasDepois)).toBe(1);
    expect(estaOrcamentoExpirado('Orçamento Enviado', envio, seteDiasDepois)).toBe(true);
    expect(diasRestantesValidade(envio, seteDiasDepois)).toBe(0);
    expect(estaOrcamentoExpirado('Aprovado', envio, seteDiasDepois)).toBe(false);
  });
});

describe('RN10 e RN11 — Edição de preço e replicação de encerrado', () => {
  it('permite alterar preço apenas em Novo, Orçamento Enviado e Sem retorno', () => {
    expect(podeEditarPreco('Novo')).toBe(true);
    expect(podeEditarPreco('Orçamento Enviado')).toBe(true);
    expect(podeEditarPreco('Sem retorno')).toBe(true);

    expect(podeEditarPreco('Aprovado')).toBe(false);
    expect(podeEditarPreco('Em Produção')).toBe(false);
    expect(podeEditarPreco('Pronto')).toBe(false);
    expect(podeEditarPreco('Entregue')).toBe(false);
    expect(podeEditarPreco('Recusado')).toBe(false);
    expect(podeEditarPreco('Cancelado')).toBe(false);
  });

  it('um pedido clonado a partir de encerrado nasce em Novo e entra na contagem do mês (RN11 + RN01)', () => {
    const encerrado = { status: 'Entregue', criadoEm: new Date('2026-05-02T12:00:00Z') };
    const clone = { status: 'Novo', criadoEm: new Date('2026-05-15T12:00:00Z') };
    expect(contarPedidosRegistradosNoMes([encerrado, clone], '2026-05')).toBe(2);
  });
});

describe('Contato único e limite de 3 imagens', () => {
  it('valida contato por telefone, e-mail e rede social', () => {
    expect(validarContatoCliente('telefone', '(71) 99999-8888').valido).toBe(true);
    expect(validarContatoCliente('telefone', '12345').valido).toBe(false);

    expect(validarContatoCliente('email', 'Cliente@Atelie.com.br')).toEqual({
      valido: true,
      valorLimpo: 'cliente@atelie.com.br',
    });
    expect(validarContatoCliente('email', 'invalido').valido).toBe(false);

    expect(validarContatoCliente('rede_social', '@atelie_artesanal').valido).toBe(true);
    expect(validarContatoCliente('rede_social', 'https://instagram.com/atelie').valido).toBe(true);
    expect(validarContatoCliente('rede_social', 'com espaco').valido).toBe(false);
  });

  it('limita anexos de referência a no máximo 3 imagens válidas', () => {
    expect(MAX_IMAGENS_POR_PEDIDO).toBe(3);
    const imgValida = {
      nome: 'ref.jpg',
      mimeType: 'image/jpeg',
      tamanhoBytes: 4,
      dataBase64: 'data:image/jpeg;base64,AQIDBA==',
    };
    expect(validarListaImagensPedido([imgValida, imgValida, imgValida]).valido).toBe(true);
    const quatroImgs = validarListaImagensPedido([imgValida, imgValida, imgValida, imgValida]);
    expect(quatroImgs.valido).toBe(false);
    expect(quatroImgs.erro).toContain('3');
  });
});
