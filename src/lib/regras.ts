export type PlanoId = 'gratuito' | 'premium';

export type StatusPedido =
  | 'Novo'
  | 'Orçamento Enviado'
  | 'Sem retorno'
  | 'Aprovado'
  | 'Em Produção'
  | 'Pronto'
  | 'Entregue'
  | 'Recusado'
  | 'Cancelado';

export type TipoContatoCliente = 'telefone' | 'email' | 'rede_social';

export type CorDestaque = '#D065D6' | '#94D665' | '#728168' | '#2D254E';

export const DIAS_VALIDADE_ORCAMENTO = 7;
export const LIMITE_PEDIDOS_FREE = 10;
export const PRECO_PREMIUM_MENSAL = 19;
export const MENSAGEM_TRANSICAO_BLOQUEADA = 'Esta mudança de status não é permitida';
export const MENSAGEM_LIMITE_PUBLICO = 'Este artesão não está recebendo novos pedidos no momento';
export const AVISO_CONTROLE_MANUAL = 'Controle manual • o sistema não envia mensagens';

export interface PlanoConfigItem {
  id: PlanoId;
  nome: string;
  subtitulo: string;
  limitePedidosMes: number | null;
  precoMensal: number;
  recursos: string[];
}

export const PLANOS: Record<PlanoId, PlanoConfigItem> = {
  gratuito: {
    id: 'gratuito',
    nome: 'Free',
    subtitulo: 'Para MEIs e artesãos iniciando encomendas sob medida',
    limitePedidosMes: LIMITE_PEDIDOS_FREE,
    precoMensal: 0,
    recursos: [
      'Até 10 pedidos por mês',
      'Página pública com portfólio e formulário LGPD',
      'Painel Kanban e calculadora de preço',
      'Zero comissão sobre vendas',
    ],
  },
  premium: {
    id: 'premium',
    nome: 'Premium',
    subtitulo: 'Para ateliês com volume contínuo e gestão avançada',
    limitePedidosMes: null,
    precoMensal: PRECO_PREMIUM_MENSAL,
    recursos: [
      'Pedidos ilimitados por mês',
      'Personalização da cor da página pública',
      'Calculadora avançada com modelos de materiais',
      'Relatórios de desempenho e taxa de aprovação',
      'Zero comissão sobre vendas',
    ],
  },
};

/**
 * Normaliza planos salvos anteriormente em documentos antigos de forma tolerante.
 */
export function normalizarPlano(plano?: string | null): PlanoId {
  if (!plano || plano === 'gratuito') {
    return 'gratuito';
  }
  return 'premium';
}

export function obterPlanoConfig(plano?: string | null): PlanoConfigItem {
  return PLANOS[normalizarPlano(plano)];
}

/**
 * Ordem oficial das 7 colunas do quadro Kanban principal.
 */
export const STATUS_KANBAN_PRINCIPAIS: StatusPedido[] = [
  'Novo',
  'Orçamento Enviado',
  'Sem retorno',
  'Aprovado',
  'Em Produção',
  'Pronto',
  'Entregue',
];

/**
 * Pedidos encerrados exibidos na seção Arquivados.
 */
export const STATUS_ARQUIVADOS: StatusPedido[] = ['Recusado', 'Cancelado'];

export const STATUS_TERMINAIS: StatusPedido[] = ['Entregue', 'Recusado', 'Cancelado'];

export const TODOS_STATUS: StatusPedido[] = [
  ...STATUS_KANBAN_PRINCIPAIS,
  ...STATUS_ARQUIVADOS,
];

/**
 * Converte eventuais status legados armazenados antes da padronização Encomendei.
 */
export function normalizarStatusLegado(status: string | undefined): StatusPedido {
  if (status === 'Em Orçamento') return 'Novo';
  if (status === 'Aguardando Aprovação') return 'Orçamento Enviado';
  if ((TODOS_STATUS as readonly string[]).includes(status || '')) {
    return status as StatusPedido;
  }
  return 'Novo';
}

/**
 * RN04 — Tabela oficial de transições permitidas entre estados.
 * Deve permanecer sincronizada com firestore.rules.
 */
export const TRANSICOES_RN04: Record<StatusPedido, StatusPedido[]> = {
  'Novo': ['Orçamento Enviado', 'Cancelado'],
  'Orçamento Enviado': ['Aprovado', 'Recusado', 'Sem retorno', 'Cancelado'],
  'Sem retorno': ['Orçamento Enviado', 'Aprovado', 'Recusado', 'Cancelado'],
  'Aprovado': ['Em Produção', 'Cancelado'],
  'Em Produção': ['Pronto', 'Cancelado'],
  'Pronto': ['Entregue', 'Cancelado'],
  'Entregue': [],
  'Recusado': [],
  'Cancelado': [],
};

/**
 * RN03 / RN04 / RN07 — Transições manuais disponíveis para o artesão no card/menu.
 * ("Sem retorno" entra automaticamente após 7 dias sem resposta.)
 */
export function obterTransicoesManuais(statusAtual: StatusPedido): StatusPedido[] {
  return (TRANSICOES_RN04[statusAtual] ?? []).filter((s) => s !== 'Sem retorno');
}

export function podeTransicionarStatus(atual: StatusPedido, proximo: StatusPedido): boolean {
  const permitidos = TRANSICOES_RN04[atual] ?? [];
  return permitidos.includes(proximo);
}

export function ehStatusTerminal(status: StatusPedido): boolean {
  return STATUS_TERMINAIS.includes(status);
}

/**
 * RN10 — O preço só pode ser alterado em Novo, Orçamento Enviado ou Sem retorno.
 */
export function podeEditarPreco(status: StatusPedido): boolean {
  return status === 'Novo' || status === 'Orçamento Enviado' || status === 'Sem retorno';
}

/**
 * Converte Timestamp do Firestore / Date / número para ms.
 */
export function extrairTimestampMs(valor: unknown): number | null {
  if (!valor) return null;
  if (typeof valor === 'number' && Number.isFinite(valor)) return valor;
  if (valor instanceof Date) return valor.getTime();
  if (typeof valor === 'object') {
    const obj = valor as { toMillis?: () => number; toDate?: () => Date; seconds?: number };
    if (typeof obj.toMillis === 'function') return obj.toMillis();
    if (typeof obj.toDate === 'function') return obj.toDate().getTime();
    if (typeof obj.seconds === 'number') return obj.seconds * 1000;
  }
  return null;
}

/**
 * RN07 — Verifica se orçamento enviado expirou após 7 dias.
 */
export function estaOrcamentoExpirado(
  status: StatusPedido,
  orcamentoEnviadoEm: unknown,
  agoraMs: number = Date.now()
): boolean {
  if (status !== 'Orçamento Enviado') return false;
  const enviadoMs = extrairTimestampMs(orcamentoEnviadoEm);
  if (!enviadoMs) return false;
  const seteDiasMs = DIAS_VALIDADE_ORCAMENTO * 24 * 60 * 60 * 1000;
  return agoraMs - enviadoMs >= seteDiasMs;
}

export function diasRestantesValidade(
  orcamentoEnviadoEm: unknown,
  agoraMs: number = Date.now()
): number | null {
  const enviadoMs = extrairTimestampMs(orcamentoEnviadoEm);
  if (!enviadoMs) return null;
  const seteDiasMs = DIAS_VALIDADE_ORCAMENTO * 24 * 60 * 60 * 1000;
  const restanteMs = enviadoMs + seteDiasMs - agoraMs;
  return Math.max(0, Math.ceil(restanteMs / (24 * 60 * 60 * 1000)));
}

/**
 * RN01 / Fuso America/Bahia: retorna 'AAAA-MM' sempre no fuso de Salvador/Bahia.
 */
export function obterMesReferenciaBahia(data: Date = new Date()): string {
  const formatador = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
  });
  const partes = formatador.formatToParts(data);
  const ano = partes.find((p) => p.type === 'year')?.value ?? String(data.getUTCFullYear());
  const mes =
    partes.find((p) => p.type === 'month')?.value ??
    String(data.getUTCMonth() + 1).padStart(2, '0');
  return `${ano}-${mes}`;
}

/**
 * RN01 — Conta todos os pedidos registrados no mês de referência (status "Novo" ou posterior),
 * incluindo Recusado, Sem retorno e Cancelado.
 */
export function contarPedidosRegistradosNoMes(
  pedidos: Array<{ status?: string; criadoEm?: unknown }>,
  mesReferencia: string = obterMesReferenciaBahia()
): number {
  return pedidos.filter((p) => {
    const ms = extrairTimestampMs(p.criadoEm);
    if (!ms) return false;
    const mesPedido = obterMesReferenciaBahia(new Date(ms));
    if (mesPedido !== mesReferencia) return false;
    const st = normalizarStatusLegado(p.status);
    return (TODOS_STATUS as readonly string[]).includes(st);
  }).length;
}

/**
 * RN01 & RN06 — Verifica se o artesão ainda possui cota mensal disponível.
 */
export function verificarLimitePlano(
  plano: string | null | undefined,
  usoAtual: number
): {
  permitido: boolean;
  limite: number | null;
  restante: number | null;
  atingiuLimite: boolean;
} {
  const config = obterPlanoConfig(plano);
  if (config.limitePedidosMes === null) {
    return {
      permitido: true,
      limite: null,
      restante: null,
      atingiuLimite: false,
    };
  }
  const restante = Math.max(0, config.limitePedidosMes - usoAtual);
  return {
    permitido: usoAtual < config.limitePedidosMes,
    limite: config.limitePedidosMes,
    restante,
    atingiuLimite: usoAtual >= config.limitePedidosMes,
  };
}

/**
 * RN01 & RN06 — Resolve a disponibilidade mensal no fuso America/Bahia,
 * ignorando travas residuais de aceitandoPedidos de meses anteriores na virada do mês
 * ou em contas Premium.
 */
export function resolverDisponibilidadeMensal(params: {
  plano?: string | null;
  usoNoMes?: number;
  aceitandoPedidos?: boolean;
  mesArmazenado?: string | null;
  mesAtual?: string;
}): {
  mesAtual: string;
  usoEfetivoMes: number;
  permitido: boolean;
  atingiuLimite: boolean;
  limite: number | null;
  restante: number | null;
  pausadoManualmente: boolean;
} {
  const mesAtual = params.mesAtual ?? obterMesReferenciaBahia();
  const planoNormalizado = normalizarPlano(params.plano);
  const mesmoMes = !params.mesArmazenado || params.mesArmazenado === mesAtual;
  const usoEfetivoMes = Math.max(0, Number(params.usoNoMes) || 0);
  const checagem = verificarLimitePlano(planoNormalizado, usoEfetivoMes);

  if (planoNormalizado === 'premium') {
    return {
      mesAtual,
      usoEfetivoMes,
      permitido: true,
      atingiuLimite: false,
      limite: null,
      restante: null,
      pausadoManualmente: false,
    };
  }

  // Se aceitandoPedidos ficou false em mês anterior, a virada do mês em America/Bahia zera a trava
  const bloqueioMesAtual = params.aceitandoPedidos === false && mesmoMes;
  const atingiuLimite = checagem.atingiuLimite || bloqueioMesAtual;

  return {
    mesAtual,
    usoEfetivoMes,
    permitido: !atingiuLimite,
    atingiuLimite,
    limite: checagem.limite,
    restante: atingiuLimite ? 0 : checagem.restante,
    pausadoManualmente: bloqueioMesAtual && !checagem.atingiuLimite,
  };
}

/**
 * Identifica pedidos recém-chegados em "Novo" em relação à última visualização do artesão.
 */
export function identificarPedidosNovosRecentes<
  T extends { id: string; status?: string; criadoEm?: unknown },
>(
  pedidos: T[],
  ultimoVistoMs: number | null,
  agoraMs: number = Date.now()
): T[] {
  const cortePadrao24h = agoraMs - 24 * 60 * 60 * 1000;
  const referenciaMs = ultimoVistoMs !== null && Number.isFinite(ultimoVistoMs)
    ? ultimoVistoMs
    : cortePadrao24h;

  return pedidos.filter((p) => {
    if (normalizarStatusLegado(p.status) !== 'Novo') return false;
    const criadoMs = extrairTimestampMs(p.criadoEm);
    if (!criadoMs) return false;
    return criadoMs > referenciaMs;
  });
}

/**
 * RT-SLUG — Validação e normalização de slug público (/a/:slug).
 */
export const SLUGS_RESERVADOS = [
  'login',
  'cadastro',
  'painel',
  'api',
  'admin',
  'recuperar-senha',
  'privacidade',
  'termos',
  'config',
  'a',
] as const;

export function normalizarSlug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function validarSlug(slug: string): { valido: boolean; erro?: string } {
  if (!slug || slug.length < 3) {
    return { valido: false, erro: 'O endereço precisa ter ao menos 3 caracteres.' };
  }
  if (slug.length > 40) {
    return { valido: false, erro: 'O endereço pode ter no máximo 40 caracteres.' };
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return {
      valido: false,
      erro: 'Use apenas letras minúsculas, números e hífens sem espaços.',
    };
  }
  if ((SLUGS_RESERVADOS as readonly string[]).includes(slug)) {
    return { valido: false, erro: 'Este endereço é reservado pelo sistema.' };
  }
  return { valido: true };
}

/**
 * Validação de contato único no formulário público (Telefone/WhatsApp, E-mail ou Rede social).
 */
export const TIPOS_CONTATO_CLIENTE: { id: TipoContatoCliente; label: string; placeholder: string }[] = [
  {
    id: 'telefone',
    label: 'Telefone / WhatsApp',
    placeholder: '(71) 99999-0000',
  },
  {
    id: 'email',
    label: 'E-mail',
    placeholder: 'nome@exemplo.com.br',
  },
  {
    id: 'rede_social',
    label: 'Rede social',
    placeholder: '@seuusuario ou https://instagram.com/seuusuario',
  },
];

export function formatarLabelTipoContato(tipo?: TipoContatoCliente | string): string {
  if (tipo === 'telefone') return 'Telefone / WhatsApp';
  if (tipo === 'email') return 'E-mail';
  if (tipo === 'rede_social') return 'Rede social';
  return 'Contato';
}

export function validarContatoCliente(
  tipo: unknown,
  valorBruto: unknown
): { valido: boolean; valorLimpo: string; erro?: string } {
  if (tipo !== 'telefone' && tipo !== 'email' && tipo !== 'rede_social') {
    return { valido: false, valorLimpo: '', erro: 'Selecione um tipo de contato válido.' };
  }
  const valor = typeof valorBruto === 'string' ? valorBruto.trim().slice(0, 120) : '';
  if (!valor) {
    return { valido: false, valorLimpo: '', erro: 'Informe o contato para resposta do ateliê.' };
  }

  if (tipo === 'email') {
    const emailLimpo = valor.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo) || emailLimpo.length > 120) {
      return { valido: false, valorLimpo: emailLimpo, erro: 'Informe um e-mail válido.' };
    }
    return { valido: true, valorLimpo: emailLimpo };
  }

  if (tipo === 'telefone') {
    const digitos = valor.replace(/\D/g, '');
    if (digitos.length < 10 || digitos.length > 11) {
      return {
        valido: false,
        valorLimpo: valor,
        erro: 'Informe um telefone com DDD (10 ou 11 dígitos).',
      };
    }
    return { valido: true, valorLimpo: valor };
  }

  // rede_social: @usuario ou link sem espaços
  const ehArroba = /^@[a-zA-Z0-9._-]{2,60}$/.test(valor);
  const ehLink = /^(https?:\/\/)?[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(\/\S*)?$/.test(valor);
  if ((!ehArroba && !ehLink) || /\s/.test(valor) || valor.length < 3 || valor.length > 120) {
    return {
      valido: false,
      valorLimpo: valor,
      erro: 'Informe um @usuario (ex.: @atelie) ou link válido sem espaços.',
    };
  }
  return { valido: true, valorLimpo: valor };
}

export function formatarContatoPedido(pedido: {
  contatoTipo?: TipoContatoCliente;
  contatoValor?: string;
  clienteEmail?: string;
  clienteWhatsApp?: string;
}): { rotulo: string; valor: string; secundario?: string } {
  if (pedido.contatoValor) {
    return {
      rotulo: formatarLabelTipoContato(pedido.contatoTipo),
      valor: pedido.contatoValor,
    };
  }
  if (pedido.clienteEmail) {
    return {
      rotulo: 'E-mail',
      valor: pedido.clienteEmail,
      secundario: pedido.clienteWhatsApp ? `Telefone / WhatsApp: ${pedido.clienteWhatsApp}` : undefined,
    };
  }
  if (pedido.clienteWhatsApp) {
    return {
      rotulo: 'Telefone / WhatsApp',
      valor: pedido.clienteWhatsApp,
    };
  }
  return { rotulo: 'Contato', valor: 'Não informado' };
}

/**
 * RT-LGPD — Consentimento LGPD explícito obrigatório.
 */
export function validarConsentimentoLgpd(consentimento: unknown): boolean {
  return consentimento === true;
}

/**
 * Cálculo de data estimada de entrega (AAAA-MM-DD no fuso America/Bahia).
 */
export function calcularDataEntregaEstimada(prazoDias: number, dataBase: Date = new Date()): string {
  const diasSeguros = Math.max(1, Math.min(365, Math.round(prazoDias)));
  const alvo = new Date(dataBase.getTime() + diasSeguros * 24 * 60 * 60 * 1000);
  const formatador = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bahia',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatador.format(alvo);
}

/**
 * Próxima versão sequencial de orçamento.
 */
export function proximaVersaoOrcamento(versoesExistentes: number[]): number {
  if (versoesExistentes.length === 0) return 1;
  return Math.max(...versoesExistentes) + 1;
}

/**
 * RN02 — Calculadora pura de precificação artesanal.
 * mão de obra = horas × valor da hora
 * materiais = soma de (quantidade × custo unitário)
 * custo base = mão de obra + materiais
 * preço calculado = custo base × (1 + margem / 100)
 * preço final = preço ajustado (se existir), senão preço calculado
 */
export interface ItemMaterialCalculadora {
  id: string;
  nome: string;
  quantidade: number;
  custoUnitario: number;
}

export interface CalculadoraInput {
  itensMateriais: ItemMaterialCalculadora[];
  horasTrabalho: number;
  valorHora: number;
  percentualMargem: number;
  precoAjustado?: number | null;
}

export interface CalculadoraResultado {
  custoMateriais: number;
  custoMaoDeObra: number;
  custoBase: number;
  precoCalculado: number;
  precoAjustado: number | null;
  precoFinal: number;
  valorTotal: number;
  lucroLiquidoEstimado: number;
  margemRealPercentual: number;
}

function arredondarBrl(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function calcularOrcamentoArtesanal(input: CalculadoraInput): CalculadoraResultado {
  const custoMateriais = arredondarBrl(
    input.itensMateriais.reduce((acc, item) => {
      const qtd = Math.max(0, Number(item.quantidade) || 0);
      const unit = Math.max(0, Number(item.custoUnitario) || 0);
      return acc + qtd * unit;
    }, 0)
  );

  const horas = Math.max(0, Number(input.horasTrabalho) || 0);
  const valorHora = Math.max(0, Number(input.valorHora) || 0);
  const custoMaoDeObra = arredondarBrl(horas * valorHora);

  const custoBase = arredondarBrl(custoMaoDeObra + custoMateriais);

  const percMargem = Math.max(0, Math.min(300, Number(input.percentualMargem) || 0));
  const precoCalculado = arredondarBrl(custoBase * (1 + percMargem / 100));

  const ajustadoBruto = input.precoAjustado;
  const precoAjustado =
    ajustadoBruto !== undefined &&
    ajustadoBruto !== null &&
    Number.isFinite(Number(ajustadoBruto)) &&
    Number(ajustadoBruto) >= 0
      ? arredondarBrl(Number(ajustadoBruto))
      : null;

  const precoFinal = precoAjustado !== null ? precoAjustado : precoCalculado;
  const lucroLiquidoEstimado = arredondarBrl(precoFinal - custoBase);
  const margemRealPercentual =
    precoFinal > 0 ? arredondarBrl((lucroLiquidoEstimado / precoFinal) * 100) : 0;

  return {
    custoMateriais,
    custoMaoDeObra,
    custoBase,
    precoCalculado,
    precoAjustado,
    precoFinal,
    valorTotal: precoFinal,
    lucroLiquidoEstimado,
    margemRealPercentual,
  };
}

/**
 * RT-IMAGENS — Validação de imagens (Opção B sem Storage: até 3 imagens JPG/PNG/WEBP, base64 comprimido <= 500 KB).
 */
export const TIPOS_IMAGEM_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGENS_POR_PEDIDO = 3;
export const MAX_TAMANHO_IMAGEM_BYTES = 500 * 1024; // 500 KB após compressão no navegador
export const MAX_TAMANHO_ARQUIVO_ORIGINAL_BYTES = 8 * 1024 * 1024; // 8 MB antes da compressão

export interface ImagemAnexadaPayload {
  nome: string;
  mimeType: string;
  tamanhoBytes: number;
  dataBase64: string;
}

export function estimarBytesBase64(dataUrlOrBase64: string): number {
  const base64 = dataUrlOrBase64.includes(',')
    ? dataUrlOrBase64.split(',')[1] ?? ''
    : dataUrlOrBase64;
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function validarListaImagensPedido(imagens: unknown): {
  valido: boolean;
  erro?: string;
  itens: ImagemAnexadaPayload[];
} {
  if (imagens === undefined || imagens === null) {
    return { valido: true, itens: [] };
  }
  if (!Array.isArray(imagens)) {
    return { valido: false, erro: 'Formato inválido de lista de imagens.', itens: [] };
  }
  if (imagens.length > MAX_IMAGENS_POR_PEDIDO) {
    return {
      valido: false,
      erro: `Máximo de ${MAX_IMAGENS_POR_PEDIDO} imagens por pedido.`,
      itens: [],
    };
  }

  const validados: ImagemAnexadaPayload[] = [];
  for (let i = 0; i < imagens.length; i++) {
    const item = imagens[i] as Partial<ImagemAnexadaPayload> | null;
    if (!item || typeof item !== 'object') {
      return { valido: false, erro: `Imagem ${i + 1} inválida.`, itens: [] };
    }
    const mimeType = typeof item.mimeType === 'string' ? item.mimeType : '';
    if (!(TIPOS_IMAGEM_PERMITIDOS as readonly string[]).includes(mimeType)) {
      return {
        valido: false,
        erro: `Imagem ${i + 1}: formato não permitido (use JPG, PNG ou WEBP).`,
        itens: [],
      };
    }
    const dataBase64 = typeof item.dataBase64 === 'string' ? item.dataBase64 : '';
    if (!dataBase64.startsWith(`data:${mimeType};base64,`)) {
      return {
        valido: false,
        erro: `Imagem ${i + 1}: codificação incompatível com o tipo declarado.`,
        itens: [],
      };
    }
    const bytesReais = estimarBytesBase64(dataBase64);
    if (bytesReais <= 0 || bytesReais > MAX_TAMANHO_IMAGEM_BYTES || dataBase64.length > 750000) {
      return {
        valido: false,
        erro: `Imagem ${i + 1} excede o limite de 500 KB após compressão.`,
        itens: [],
      };
    }
    const nome =
      typeof item.nome === 'string' && item.nome.trim().length > 0
        ? item.nome.trim().slice(0, 120)
        : `referencia-${i + 1}.jpg`;
    validados.push({
      nome,
      mimeType,
      tamanhoBytes: bytesReais,
      dataBase64,
    });
  }

  return { valido: true, itens: validados };
}

/**
 * RT-EXPURGO — Elegibilidade para expurgo LGPD (12 meses após encerramento).
 */
export function estaElegivelParaExpurgo(
  status: StatusPedido,
  encerradoEmMs: number | null | undefined,
  agoraMs: number = Date.now()
): boolean {
  if (!ehStatusTerminal(status) || !encerradoEmMs) return false;
  const dozeMesesMs = 365 * 24 * 60 * 60 * 1000;
  return agoraMs - encerradoEmMs >= dozeMesesMs;
}

export function formatarMoedaBrl(valor: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(valor);
}

export function formatarDataBr(isoOuDate: string | Date | number | null | undefined): string {
  if (!isoOuDate) return '—';
  const d =
    typeof isoOuDate === 'number'
      ? new Date(isoOuDate)
      : typeof isoOuDate === 'string'
        ? new Date(isoOuDate.length === 10 ? `${isoOuDate}T12:00:00-03:00` : isoOuDate)
        : isoOuDate;
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Bahia',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}
