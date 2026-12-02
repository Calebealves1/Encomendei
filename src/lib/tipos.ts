import type { CorDestaque, PlanoId, StatusPedido, TipoContatoCliente } from './regras';

export interface ArtesaoDoc {
  uid: string;
  nomeAtelie: string;
  nomeResponsavel: string;
  email: string;
  telefone?: string;
  cidadeUf?: string;
  especialidade?: string;
  bio?: string;
  slug?: string;
  valorHoraPadrao?: number;
  margemPadrao?: number;
  plano: PlanoId;
  aceitandoPedidos: boolean;
  uso: number;
  mesReferencia: string;
  criadoEm: unknown;
  atualizadoEm: unknown;
}

export interface ModeloMaterialDoc {
  id: string;
  uid: string;
  nome: string;
  itens: {
    id: string;
    nome: string;
    quantidade: number;
    custoUnitario: number;
  }[];
  criadoEm: unknown;
  atualizadoEm: unknown;
}

export interface PerfilPublicoDoc {
  uid: string;
  slug: string;
  nomeAtelie: string;
  especialidade: string;
  cidadeUf?: string;
  bio?: string;
  fotoBase64?: string;
  prazoMedioDias: number;
  aceitandoPedidos: boolean;
  ativo: boolean;
  plano?: PlanoId;
  mesContagem?: string;
  pedidosNoMes?: number;
  corDestaque: CorDestaque;
  categorias: string[];
  criadoEm: unknown;
  atualizadoEm: unknown;
}

export interface ItemPortfolioDoc {
  id: string;
  uid: string;
  titulo: string;
  categoria: string;
  descricao?: string;
  tempoProducaoDias: number;
  precoReferencia: number;
  imagemBase64: string;
  ordem: number;
  criadoEm: unknown;
  atualizadoEm: unknown;
}

export interface OrcamentoAtualResumo {
  versao: number;
  custoMaoDeObra?: number;
  custoMateriais?: number;
  custoBase?: number;
  margemPercentual?: number;
  precoCalculado?: number;
  precoAjustado?: number | null;
  justificativaAjuste?: string;
  precoFinal?: number;
  valorTotal: number;
  /** Anotação informativa que não altera o preço (RN02). */
  sinalEntrada?: number;
  validadeDias: number;
  observacoes?: string;
  criadoEm: unknown;
}

export interface PedidoDoc {
  id: string;
  uidArtesao: string;
  codigo: string;
  clienteNome: string;
  contatoTipo?: TipoContatoCliente;
  contatoValor?: string;
  /** Campos legados mantidos como opcionais para leitura tolerante de pedidos antigos. */
  clienteEmail?: string;
  clienteWhatsApp?: string;
  categoria: string;
  titulo: string;
  descricao: string;
  cor?: string;
  tamanho?: string;
  medidas?: string;
  orcamentoClienteDesejado?: number | null;
  prazoDesejadoTexto?: string;
  status: StatusPedido;
  consentimentoLgpd: boolean;
  consentimentoEm: unknown;
  consentimentoVersao: string;
  prazoEstimadoDias?: number | null;
  dataEntregaPrevista?: string | null;
  orcamentoEnviadoEm?: unknown;
  motivoCancelamento?: string;
  pedidoOrigemId?: string;
  pedidoOrigemCodigo?: string;
  notasInternas?: string;
  orcamentoAtual?: OrcamentoAtualResumo | null;
  totalImagens: number;
  criadoEm: unknown;
  atualizadoEm: unknown;
  encerradoEm?: unknown;
}

export interface ImagemPedidoDoc {
  id: string;
  nome: string;
  mimeType: string;
  tamanhoBytes: number;
  dataBase64: string;
  criadoEm: unknown;
}

export interface OrcamentoVersaoDoc {
  id: string;
  versao: number;
  custoMateriais: number;
  horasTrabalho: number;
  valorHora: number;
  custoMaoDeObra?: number;
  custoBase?: number;
  percentualMargem?: number;
  precoCalculado?: number;
  precoAjustado?: number | null;
  justificativaAjuste?: string;
  precoFinal?: number;
  valorTotal: number;
  /** Anotação informativa que não altera o preço (RN02). */
  sinalEntrada?: number;
  lucroLiquidoEstimado?: number;
  prazoEstimadoDias: number;
  validadeDias: number;
  observacoes?: string;
  itensMateriais: {
    id: string;
    nome: string;
    quantidade: number;
    custoUnitario: number;
  }[];
  criadoEm: unknown;
}

export interface HistoricoEventoDoc {
  id: string;
  tipo: 'criacao' | 'status' | 'orcamento' | 'nota';
  descricao: string;
  autor: 'cliente' | 'artesao' | 'sistema';
  criadoEm: unknown;
}

export interface UsoMensalDoc {
  mes: string;
  quantidade: number;
  limite: number | null;
  atualizadoEm: unknown;
}
