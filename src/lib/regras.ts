export type PlanoId = 'gratuito' | 'premium' | 'atelie' | 'mestre';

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

export type CorDestaque = '#D065D6' | '#94D665' | '#728168' | '#2D254E';

export const DIAS_VALIDADE_ORCAMENTO = 7;
export const LIMITE_PEDIDOS_FREE = 10;
export const MENSAGEM_TRANSICAO_BLOQUEADA = 'Esta mudança de status não é permitida';
export const MENSAGEM_LIMITE_PUBLICO = 'Este artesão não está recebendo novos pedidos no momento';

export interface PlanoConfigItem {
  id: 'gratuito' | 'premium';
  nome: string;
  subtitulo: string;
  limitePedidosMes: number | null;
  precoMensal: number;
  recursos: string[];
}

export const PLANOS: Record<'gratuito' | 'premium', PlanoConfigItem> = {
  gratuito: {
    id: 'gratuito',
    nome: 'Free',
    subtitulo: 'Para MEIs e artesãos iniciando pedidos sob medida',
    limitePedidosMes: LIMITE_PEDIDOS_FREE,
    precoMensal: 0,
    recursos: [
      'Até 10 pedidos registrados por mês',
      'Zero comissão sobre vendas',
      'Página pública com portfólio e formulário LGPD',
      'Painel Kanban completo e calculadora de preço',
    ],
  },
  premium: {
    id: 'premium',
    nome: 'Premium',
    subtitulo: 'Para ateliês com volume contínuo de encomendas',
    limitePedidosMes: null,
    precoMensal: 49,
    recursos: [
      'Pedidos mensais ilimitados',
      'Zero comissão sobre vendas (apenas assinatura)',
      'Versionamento de preço e validade automática de 7 dias',
      'Expurgo automatizado LGPD e histórico completo',
    ],
  },
};

export function obterPlanoConfig(plano: PlanoId | string | undefined): PlanoConfigItem {
  if (plano === 'premium' || plano === 'atelie' || plano === 'mestre') {
    return PLANOS.premium;
  }
  return PLANOS.gratuito;
}

export const STATUS_KANBAN_ATIVOS: StatusPedido[] = [
  'Novo',
  'Orçamento Enviado',
  'Sem retorno',
  'Aprovado',
  'Em Produção',
  'Pronto',
];

export const STATUS_TERMINAIS: StatusPedido[] = [
  'Entregue',
  'Recusado',
  'Cancelado',
];

export const TODOS_STATUS: StatusPedido[] = [
  ...STATUS_KANBAN_ATIVOS,
  ...STATUS_TERMINAIS,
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
 * Tabela oficial de transições permitidas entre estados.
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
 * Transições manuais disponíveis para o artesão mover no card/menu.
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
  const mes = partes.find((p) => p.type === 'month')?.value ?? String(data.getUTCMonth() + 1).padStart(2, '0');
  return `${ano}-${mes}`;
}

/**
 * RN01 & RN06 — Verifica se o artesão ainda possui cota mensal disponível.
 */
export function verificarLimitePlano(
  plano: PlanoId | string | undefined,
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
 * RN02 — Validação e normalização de slug público.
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
 * Consentimento LGPD explícito.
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
 * RN09 — Validação de imagens (Opção B sem Storage: base64 comprimido <= 500KB).
 */
export const TIPOS_IMAGEM_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGENS_POR_PEDIDO = 5;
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
    const nome = typeof item.nome === 'string' && item.nome.trim().length > 0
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
 * RN10 — Elegibilidade para expurgo LGPD (12 meses após encerramento).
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
