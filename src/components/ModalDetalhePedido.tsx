import { useEffect, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  X,
  Calendar,
  Lock,
  FileText,
  Image as ImageIcon,
  Calculator,
  CopyPlus,
  Ban,
  Clock,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AVISO_CONTROLE_MANUAL,
  DIAS_VALIDADE_ORCAMENTO,
  MENSAGEM_TRANSICAO_BLOQUEADA,
  calcularDataEntregaEstimada,
  diasRestantesValidade,
  ehStatusTerminal,
  formatarContatoPedido,
  formatarDataBr,
  formatarMoedaBrl,
  normalizarPlano,
  normalizarStatusLegado,
  obterTransicoesManuais,
  podeEditarPreco,
  podeTransicionarStatus,
  proximaVersaoOrcamento,
  type ItemMaterialCalculadora,
  type StatusPedido,
} from '../lib/regras';
import type {
  ArtesaoDoc,
  HistoricoEventoDoc,
  ImagemPedidoDoc,
  ModeloMaterialDoc,
  OrcamentoVersaoDoc,
  PedidoDoc,
} from '../lib/tipos';
import { CalculadoraOrcamento, type DadosOrcamentoGerado } from './CalculadoraOrcamento';

interface ModalDetalhePedidoProps {
  uid: string;
  artesao: ArtesaoDoc;
  pedido: PedidoDoc;
  abaInicial?: 'resumo' | 'orcamento' | 'historico';
  clonandoPedido?: boolean;
  erroClonagem?: string | null;
  aoClonarPedido?: (pedido: PedidoDoc) => void | Promise<void>;
  modelosMateriais?: ModeloMaterialDoc[];
  onSalvarModeloMaterial?: (nome: string, itens: ItemMaterialCalculadora[]) => Promise<void>;
  onExcluirModeloMaterial?: (modeloId: string) => Promise<void>;
  onFechar: () => void;
}

export function ModalDetalhePedido({
  uid,
  artesao,
  pedido,
  abaInicial = 'resumo',
  clonandoPedido = false,
  erroClonagem = null,
  aoClonarPedido,
  modelosMateriais = [],
  onSalvarModeloMaterial,
  onExcluirModeloMaterial,
  onFechar,
}: ModalDetalhePedidoProps) {
  const [aba, setAba] = useState<'resumo' | 'orcamento' | 'historico'>(abaInicial);
  const [imagens, setImagens] = useState<ImagemPedidoDoc[]>([]);
  const [orcamentos, setOrcamentos] = useState<OrcamentoVersaoDoc[]>([]);
  const [historico, setHistorico] = useState<HistoricoEventoDoc[]>([]);
  const [notasInternas, setNotasInternas] = useState<string>(pedido.notasInternas || '');
  const [prazoDesejadoTexto, setPrazoDesejadoTexto] = useState<string>(
    pedido.prazoDesejadoTexto || ''
  );
  const [dataEntregaPrevista, setDataEntregaPrevista] = useState<string>(
    pedido.dataEntregaPrevista || ''
  );
  const [salvandoStatus, setSalvandoStatus] = useState(false);
  const [salvandoEdicao, setSalvandoEdicao] = useState(false);
  const [salvandoOrcamento, setSalvandoOrcamento] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erroModal, setErroModal] = useState<string | null>(null);
  const [imagemAmpliada, setImagemAmpliada] = useState<ImagemPedidoDoc | null>(null);

  // Cancelamento manual com motivo obrigatório (RN08)
  const [exibirFormCancelamento, setExibirFormCancelamento] = useState(false);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');

  useEffect(() => {
    setNotasInternas(pedido.notasInternas || '');
    setPrazoDesejadoTexto(pedido.prazoDesejadoTexto || '');
    setDataEntregaPrevista(pedido.dataEntregaPrevista || '');
    setExibirFormCancelamento(false);
    setMotivoCancelamento('');
    setErroModal(null);
  }, [pedido.id, pedido.notasInternas, pedido.prazoDesejadoTexto, pedido.dataEntregaPrevista]);

  useEffect(() => {
    setAba(abaInicial);
  }, [abaInicial, pedido.id]);

  useEffect(() => {
    const basePedido = `artesaos/${uid}/pedidos/${pedido.id}`;

    const unsubImgs = onSnapshot(
      collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'imagens'),
      (snap) => {
        setImagens(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ImagemPedidoDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePedido}/imagens`)
    );

    const unsubOrcs = onSnapshot(
      query(
        collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'orcamentos'),
        orderBy('versao', 'desc')
      ),
      (snap) => {
        setOrcamentos(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<OrcamentoVersaoDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePedido}/orcamentos`)
    );

    const unsubHist = onSnapshot(
      query(
        collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'historico'),
        orderBy('criadoEm', 'desc')
      ),
      (snap) => {
        setHistorico(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HistoricoEventoDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `${basePedido}/historico`)
    );

    return () => {
      unsubImgs();
      unsubOrcs();
      unsubHist();
    };
  }, [uid, pedido.id]);

  const statusAtual = normalizarStatusLegado(pedido.status);
  const ehTerminal = ehStatusTerminal(statusAtual);
  const podeAlterarPreco = podeEditarPreco(statusAtual);
  const proximosStatusManuais = obterTransicoesManuais(statusAtual);
  const diasValidade =
    statusAtual === 'Orçamento Enviado'
      ? diasRestantesValidade(pedido.orcamentoEnviadoEm)
      : null;

  const ultimaVersaoOrc = orcamentos[0] ?? null;
  const contatoFormatado = formatarContatoPedido(pedido);
  const ehPremium = normalizarPlano(artesao.plano) === 'premium';

  const alterarStatus = async (novoStatus: StatusPedido, motivoCanc?: string) => {
    setErroModal(null);
    setAviso(null);

    if (!podeTransicionarStatus(statusAtual, novoStatus)) {
      setErroModal(MENSAGEM_TRANSICAO_BLOQUEADA);
      return;
    }

    if (novoStatus === 'Cancelado') {
      const motivoLimpo = (motivoCanc ?? '').trim();
      if (motivoLimpo.length < 3) {
        setExibirFormCancelamento(true);
        setErroModal('Informe o motivo obrigatório para cancelar o pedido.');
        return;
      }
    }

    setSalvandoStatus(true);
    const pathPedido = `artesaos/${uid}/pedidos/${pedido.id}`;
    try {
      const batch = writeBatch(db);
      const pedidoRef = doc(db, 'artesaos', uid, 'pedidos', pedido.id);
      const payloadUpdate: Record<string, unknown> = {
        status: novoStatus,
        atualizadoEm: serverTimestamp(),
      };

      if (novoStatus === 'Cancelado') {
        payloadUpdate.motivoCancelamento = (motivoCanc ?? '').trim().slice(0, 500);
        payloadUpdate.encerradoEm = serverTimestamp();
      } else if (ehStatusTerminal(novoStatus)) {
        payloadUpdate.encerradoEm = serverTimestamp();
      } else if (novoStatus === 'Orçamento Enviado') {
        payloadUpdate.orcamentoEnviadoEm = serverTimestamp();
      }

      batch.update(pedidoRef, payloadUpdate);

      const histRef = doc(collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'historico'));
      const descHist =
        novoStatus === 'Cancelado'
          ? `Pedido cancelado (de "${statusAtual}" para "Cancelado"). Motivo: ${(motivoCanc ?? '').trim().slice(0, 200)}`
          : `Status alterado de "${statusAtual}" para "${novoStatus}".`;

      batch.set(histRef, {
        tipo: 'status',
        descricao: descHist.slice(0, 300),
        autor: 'artesao',
        criadoEm: serverTimestamp(),
      });

      await batch.commit();
      setExibirFormCancelamento(false);
      setMotivoCancelamento('');
      setAviso(`Status atualizado para "${novoStatus}".`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, pathPedido);
    } finally {
      setSalvandoStatus(false);
    }
  };

  const salvarObservacoesEPrazo = async () => {
    if (ehTerminal) return;
    setSalvandoEdicao(true);
    setAviso(null);
    setErroModal(null);
    const pathPedido = `artesaos/${uid}/pedidos/${pedido.id}`;
    try {
      const batch = writeBatch(db);
      const pedidoRef = doc(db, 'artesaos', uid, 'pedidos', pedido.id);
      batch.update(pedidoRef, {
        notasInternas: notasInternas.trim().slice(0, 1000),
        prazoDesejadoTexto: prazoDesejadoTexto.trim().slice(0, 80),
        dataEntregaPrevista: dataEntregaPrevista.trim() ? dataEntregaPrevista.trim().slice(0, 20) : null,
        atualizadoEm: serverTimestamp(),
      });

      const histRef = doc(collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'historico'));
      batch.set(histRef, {
        tipo: 'nota',
        descricao: 'Observações internas e/ou prazo atualizados pelo artesão.',
        autor: 'artesao',
        criadoEm: serverTimestamp(),
      });

      await batch.commit();
      setAviso('Observações e prazo salvos no pedido.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, pathPedido);
    } finally {
      setSalvandoEdicao(false);
    }
  };

  const salvarNovaVersaoOrcamento = async (dados: DadosOrcamentoGerado) => {
    if (!podeAlterarPreco) {
      setErroModal('O preço não pode mais ser alterado após a aprovação ou encerramento do pedido.');
      return;
    }

    setSalvandoOrcamento(true);
    setAviso(null);
    setErroModal(null);
    const pathPedido = `artesaos/${uid}/pedidos/${pedido.id}`;

    try {
      const novaVersao = Math.max(
        1,
        Math.min(100, proximaVersaoOrcamento(orcamentos.map((o) => o.versao)))
      );
      const prazoSeg = Math.max(1, Math.min(365, Math.round(Number(dados.prazoEstimadoDias) || 14)));
      const validadeSeg = DIAS_VALIDADE_ORCAMENTO;
      const precoCalcSeg = Math.max(0, Math.min(1000000, Number(dados.resultado.precoCalculado) || 0));
      const precoAjustSeg =
        dados.resultado.precoAjustado !== null
          ? Math.max(0, Math.min(1000000, Number(dados.resultado.precoAjustado) || 0))
          : null;
      const precoFinalSeg = Math.max(0, Math.min(1000000, Number(dados.resultado.precoFinal) || 0));
      const sinalSeg = Math.max(0, Math.min(1000000, Number(dados.sinalEntrada) || 0));
      const dataEntrega = calcularDataEntregaEstimada(prazoSeg);

      const batch = writeBatch(db);
      const orcRef = doc(collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'orcamentos'));
      batch.set(orcRef, {
        versao: novaVersao,
        custoMateriais: Math.max(0, Math.min(1000000, Number(dados.resultado.custoMateriais) || 0)),
        horasTrabalho: Math.max(0, Math.min(10000, Number(dados.horasTrabalho) || 0)),
        valorHora: Math.max(0, Math.min(10000, Number(dados.valorHora) || 0)),
        custoMaoDeObra: Math.max(0, Math.min(1000000, Number(dados.resultado.custoMaoDeObra) || 0)),
        custoBase: Math.max(0, Math.min(1000000, Number(dados.resultado.custoBase) || 0)),
        percentualMargem: Math.max(0, Math.min(300, Number(dados.percentualMargem) || 0)),
        precoCalculado: precoCalcSeg,
        precoAjustado: precoAjustSeg,
        justificativaAjuste: dados.justificativaAjuste.trim().slice(0, 500),
        precoFinal: precoFinalSeg,
        valorTotal: precoFinalSeg,
        sinalEntrada: sinalSeg,
        lucroLiquidoEstimado: Math.max(
          -100000,
          Math.min(1000000, Number(dados.resultado.lucroLiquidoEstimado) || 0)
        ),
        prazoEstimadoDias: prazoSeg,
        validadeDias: validadeSeg,
        observacoes: dados.observacoes.trim().slice(0, 1000),
        itensMateriais: dados.itensMateriais.slice(0, 30),
        criadoEm: serverTimestamp(),
      });

      const pedidoRef = doc(db, 'artesaos', uid, 'pedidos', pedido.id);
      const resumoAtual: Record<string, unknown> = {
        versao: novaVersao,
        custoMaoDeObra: Math.max(0, Math.min(1000000, Number(dados.resultado.custoMaoDeObra) || 0)),
        custoMateriais: Math.max(0, Math.min(1000000, Number(dados.resultado.custoMateriais) || 0)),
        custoBase: Math.max(0, Math.min(1000000, Number(dados.resultado.custoBase) || 0)),
        margemPercentual: Math.max(0, Math.min(300, Number(dados.percentualMargem) || 0)),
        precoCalculado: precoCalcSeg,
        precoAjustado: precoAjustSeg,
        justificativaAjuste: dados.justificativaAjuste.trim().slice(0, 500),
        precoFinal: precoFinalSeg,
        valorTotal: precoFinalSeg,
        sinalEntrada: sinalSeg,
        validadeDias: validadeSeg,
        observacoes: dados.observacoes.trim().slice(0, 1000),
        criadoEm: serverTimestamp(),
      };

      const updatePedido: Record<string, unknown> = {
        orcamentoAtual: resumoAtual,
        prazoEstimadoDias: prazoSeg,
        dataEntregaPrevista: dataEntrega,
        atualizadoEm: serverTimestamp(),
      };

      // RN10: se estiver em "Orçamento Enviado", reinicia a validade de 7 dias ao salvar nova versão
      if (statusAtual === 'Orçamento Enviado') {
        updatePedido.orcamentoEnviadoEm = serverTimestamp();
      }

      batch.update(pedidoRef, updatePedido);

      const histRef = doc(collection(db, 'artesaos', uid, 'pedidos', pedido.id, 'historico'));
      batch.set(histRef, {
        tipo: 'orcamento',
        descricao: `Preço v${novaVersao} salvo: ${formatarMoedaBrl(precoFinalSeg)} (calculado ${formatarMoedaBrl(precoCalcSeg)}${precoAjustSeg !== null ? `, ajustado para ${formatarMoedaBrl(precoAjustSeg)}` : ''}).`.slice(
          0,
          300
        ),
        autor: 'artesao',
        criadoEm: serverTimestamp(),
      });

      await batch.commit();
      setDataEntregaPrevista(dataEntrega);
      setAviso(
        statusAtual === 'Orçamento Enviado'
          ? `Preço v${novaVersao} salvo e validade de 7 dias reiniciada.`
          : `Preço v${novaVersao} salvo. Mova o card para "Orçamento Enviado" após enviar ao cliente externamente.`
      );
      setAba('resumo');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathPedido);
    } finally {
      setSalvandoOrcamento(false);
    }
  };

  const precoAtualExibicao =
    pedido.orcamentoAtual?.precoFinal ?? pedido.orcamentoAtual?.valorTotal ?? null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2D254E]/50 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-modal-pedido"
    >
      <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="bg-white border-b border-[#E4DFEC] px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168] mb-1">
              <span className="font-mono font-semibold text-[#2D254E]">{pedido.codigo}</span>
              <span aria-hidden="true">·</span>
              <span>{pedido.categoria}</span>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#2D254E]">Status: {statusAtual}</span>
              {pedido.pedidoOrigemCodigo && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#728168]">
                    Originado de {pedido.pedidoOrigemCodigo}
                  </span>
                </>
              )}
            </div>
            <h2
              id="titulo-modal-pedido"
              className="font-display text-xl font-semibold text-[#2D254E] truncate"
            >
              {pedido.titulo}
            </h2>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-block text-[11px] font-medium text-[#728168] bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg px-2.5 py-1">
              {AVISO_CONTROLE_MANUAL}
            </span>
            <button
              type="button"
              onClick={onFechar}
              aria-label="Fechar detalhes do pedido"
              className="p-2 rounded-lg text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navegação de abas */}
        <div className="bg-white border-b border-[#E4DFEC] px-6 flex items-center gap-1 py-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setAba('resumo')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              aba === 'resumo'
                ? 'bg-[#2D254E] text-white'
                : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
            }`}
          >
            Detalhes do pedido
          </button>
          <button
            type="button"
            onClick={() => setAba('orcamento')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              aba === 'orcamento'
                ? 'bg-[#2D254E] text-white'
                : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
            }`}
          >
            Calculadora e versões ({orcamentos.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('historico')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              aba === 'historico'
                ? 'bg-[#2D254E] text-white'
                : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
            }`}
          >
            Linha do tempo ({historico.length})
          </button>
        </div>

        {/* Conteúdo */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          <p className="sm:hidden text-[11px] font-medium text-[#728168] bg-white border border-[#E4DFEC] rounded-lg px-3 py-2">
            {AVISO_CONTROLE_MANUAL}
          </p>

          {aviso && (
            <div className="bg-[#94D665]/20 border border-[#94D665] text-[#2D254E] text-sm px-4 py-3 rounded-xl">
              {aviso}
            </div>
          )}

          {(erroModal || erroClonagem) && (
            <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
              {erroModal || erroClonagem}
            </div>
          )}

          {ehTerminal && (
            <div className="bg-[#F4F2F7] border border-[#E4DFEC] text-[#2D254E] text-sm px-4 py-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#728168] shrink-0 mt-0.5" />
                <div>
                  <p>
                    Este pedido está em estado final ({statusAtual}) e não pode ser reaberto.
                  </p>
                  {statusAtual === 'Cancelado' && pedido.motivoCancelamento && (
                    <p className="text-xs text-[#728168] mt-1">
                      Motivo do cancelamento: <strong className="text-[#2D254E]">{pedido.motivoCancelamento}</strong>
                    </p>
                  )}
                </div>
              </div>

              {aoClonarPedido && (
                <button
                  type="button"
                  disabled={clonandoPedido}
                  onClick={() => aoClonarPedido(pedido)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  {clonandoPedido ? 'Criando...' : 'Criar novo pedido a partir deste'}
                </button>
              )}
            </div>
          )}

          {diasValidade !== null && (
            <div className="bg-white border border-[#E4DFEC] text-[#2D254E] text-xs px-4 py-3 rounded-xl flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D065D6] shrink-0" />
              <span>
                Validade do orçamento (7 dias): restam{' '}
                <strong className="font-mono">{diasValidade}</strong> dia(s). Após esse prazo sem retorno, o card vai automaticamente para &ldquo;Sem retorno&rdquo;.
              </span>
            </div>
          )}

          {aba === 'resumo' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 space-y-5">
                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#2D254E]">
                    Solicitação do cliente
                  </h3>
                  <p className="text-sm text-[#2D254E]/90 whitespace-pre-line leading-relaxed">
                    {pedido.descricao}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E4DFEC] text-xs">
                    <div>
                      <span className="block text-[#728168]">Cor</span>
                      <span className="font-medium text-[#2D254E]">
                        {pedido.cor || 'Não informado'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#728168]">Tamanho / medidas</span>
                      <span className="font-medium text-[#2D254E]">
                        {pedido.tamanho || pedido.medidas || 'Não informado'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#728168]">Prazo solicitado</span>
                      <span className="font-medium text-[#2D254E]">
                        {pedido.prazoDesejadoTexto || 'Flexível'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[#728168]">Consentimento LGPD</span>
                      <span className="font-medium text-[#2D254E]">
                        Confirmado (v{pedido.consentimentoVersao})
                      </span>
                    </div>
                  </div>
                </div>

                {/* Galeria de referências */}
                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-display text-base font-semibold text-[#2D254E] flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-[#728168]" />
                      Galeria de referências ({imagens.length})
                    </h3>
                  </div>
                  {imagens.length === 0 ? (
                    <p className="text-xs text-[#728168]">
                      Nenhuma imagem de referência anexada neste pedido.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {imagens.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => setImagemAmpliada(img)}
                          className="group relative aspect-4/3 rounded-lg overflow-hidden border border-[#E4DFEC] bg-[#F4F2F7] text-left cursor-pointer"
                        >
                          <img
                            src={img.dataBase64}
                            alt={img.nome}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Edição apenas de observações e prazo */}
                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#2D254E]">
                    Observações e prazo
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="block">
                      <span className="block text-xs font-medium text-[#728168] mb-1">
                        Prazo combinado / referência
                      </span>
                      <input
                        type="text"
                        maxLength={80}
                        disabled={ehTerminal}
                        value={prazoDesejadoTexto}
                        onChange={(e) => setPrazoDesejadoTexto(e.target.value)}
                        placeholder="Ex.: 20/12/2026 ou 15 dias úteis"
                        className="w-full px-3 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                      />
                    </label>
                    <label className="block">
                      <span className="block text-xs font-medium text-[#728168] mb-1">
                        Data prevista de entrega
                      </span>
                      <input
                        type="date"
                        disabled={ehTerminal}
                        value={dataEntregaPrevista}
                        onChange={(e) => setDataEntregaPrevista(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                      />
                    </label>
                  </div>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Observações internas
                    </span>
                    <textarea
                      rows={3}
                      maxLength={1000}
                      disabled={ehTerminal}
                      value={notasInternas}
                      onChange={(e) => setNotasInternas(e.target.value)}
                      placeholder="Anotações de produção, fornecedores ou combinados..."
                      className="w-full px-3 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                    />
                  </label>
                  {!ehTerminal && (
                    <button
                      type="button"
                      disabled={salvandoEdicao}
                      onClick={salvarObservacoesEPrazo}
                      className="px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-medium hover:bg-[#2D254E]/90 transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {salvandoEdicao ? 'Salvando...' : 'Salvar observações e prazo'}
                    </button>
                  )}
                </div>
              </div>

              {/* Coluna direita: dados do cliente (somente texto), status, preço */}
              <div className="lg:col-span-5 space-y-5">
                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-2.5">
                  <h3 className="font-display text-base font-semibold text-[#2D254E]">
                    Dados do cliente
                  </h3>
                  <div className="space-y-1 text-sm">
                    <p className="font-medium text-[#2D254E]">{pedido.clienteNome}</p>
                    <p className="text-xs text-[#728168]">{contatoFormatado.rotulo}</p>
                    <p className="font-mono text-xs text-[#2D254E] break-all">
                      {contatoFormatado.valor}
                    </p>
                    {contatoFormatado.secundario && (
                      <p className="font-mono text-xs text-[#728168] break-all">
                        {contatoFormatado.secundario}
                      </p>
                    )}
                  </div>
                  <p className="text-[11px] text-[#728168] pt-1">
                    {AVISO_CONTROLE_MANUAL}. Negocie externamente pelo contato informado e atualize o status abaixo.
                  </p>
                </div>

                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-3">
                  <h3 className="font-display text-base font-semibold text-[#2D254E]">
                    Mover status
                  </h3>
                  <p className="text-xs text-[#728168]">
                    Atual: <strong className="text-[#2D254E]">{statusAtual}</strong>
                  </p>

                  {proximosStatusManuais.length === 0 ? (
                    <p className="text-xs text-[#728168]">
                      Não há novas transições disponíveis para este pedido.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {proximosStatusManuais
                        .filter((st) => st !== 'Cancelado')
                        .map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={salvandoStatus}
                            onClick={() => alterarStatus(st)}
                            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                              st === 'Recusado'
                                ? 'border border-[#E4DFEC] text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
                                : 'bg-[#2D254E] text-white hover:bg-[#2D254E]/90'
                            }`}
                          >
                            Mover para {st}
                          </button>
                        ))}
                    </div>
                  )}

                  {!ehTerminal && (
                    <div className="pt-2 border-t border-[#E4DFEC]">
                      {!exibirFormCancelamento ? (
                        <button
                          type="button"
                          disabled={salvandoStatus}
                          onClick={() => setExibirFormCancelamento(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cancelar pedido
                        </button>
                      ) : (
                        <div className="space-y-2.5 bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg p-3">
                          <label className="block">
                            <span className="block text-xs font-medium text-[#2D254E] mb-1">
                              Motivo do cancelamento (obrigatório)
                            </span>
                            <textarea
                              rows={2}
                              maxLength={500}
                              value={motivoCancelamento}
                              onChange={(e) => setMotivoCancelamento(e.target.value)}
                              placeholder="Descreva o motivo do cancelamento..."
                              className="w-full px-3 py-2 text-xs bg-white border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
                            />
                          </label>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={salvandoStatus}
                              onClick={() => alterarStatus('Cancelado', motivoCancelamento)}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {salvandoStatus ? 'Cancelando...' : 'Confirmar cancelamento'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExibirFormCancelamento(false);
                                setMotivoCancelamento('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs text-[#728168] hover:text-[#2D254E] cursor-pointer"
                            >
                              Voltar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Versões de preço */}
                <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-[#2D254E]">
                      Preço vigente
                    </h3>
                    {podeAlterarPreco ? (
                      <button
                        type="button"
                        onClick={() => setAba('orcamento')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#94D665] text-[#2D254E] text-xs font-semibold hover:bg-[#94D665]/90 cursor-pointer"
                      >
                        <Calculator className="w-3.5 h-3.5" />
                        Abrir calculadora
                      </button>
                    ) : (
                      <span className="text-[11px] text-[#728168] flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Bloqueado (RN10)
                      </span>
                    )}
                  </div>

                  {pedido.orcamentoAtual && precoAtualExibicao !== null ? (
                    <div className="space-y-2 text-sm">
                      <div className="flex justify-between">
                        <span className="text-[#728168]">Versão</span>
                        <span className="font-mono font-medium">v{pedido.orcamentoAtual.versao}</span>
                      </div>
                      {pedido.orcamentoAtual.precoCalculado !== undefined && (
                        <div className="flex justify-between">
                          <span className="text-[#728168]">Calculado</span>
                          <span className="font-mono tabular-nums">
                            {formatarMoedaBrl(pedido.orcamentoAtual.precoCalculado)}
                          </span>
                        </div>
                      )}
                      {pedido.orcamentoAtual.precoAjustado !== undefined &&
                        pedido.orcamentoAtual.precoAjustado !== null && (
                          <>
                            <div className="flex justify-between">
                              <span className="text-[#728168]">Ajustado</span>
                              <span className="font-mono tabular-nums">
                                {formatarMoedaBrl(pedido.orcamentoAtual.precoAjustado)}
                              </span>
                            </div>
                            {pedido.orcamentoAtual.justificativaAjuste && (
                              <p className="text-xs text-[#728168] bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg px-2.5 py-2">
                                Justificativa: {pedido.orcamentoAtual.justificativaAjuste}
                              </p>
                            )}
                          </>
                        )}
                      {typeof pedido.orcamentoAtual.sinalEntrada === 'number' &&
                        pedido.orcamentoAtual.sinalEntrada > 0 && (
                          <div className="flex justify-between text-xs">
                            <span className="text-[#728168]">Sinal (informativo)</span>
                            <span className="font-mono tabular-nums">
                              {formatarMoedaBrl(pedido.orcamentoAtual.sinalEntrada)}
                            </span>
                          </div>
                        )}
                      <div className="flex justify-between pt-2 border-t border-[#E4DFEC]">
                        <span className="font-medium text-[#2D254E]">Preço final</span>
                        <span className="font-mono tabular-nums font-semibold text-[#2D254E]">
                          {formatarMoedaBrl(precoAtualExibicao)}
                        </span>
                      </div>
                      {pedido.dataEntregaPrevista && (
                        <div className="flex justify-between items-center pt-2 border-t border-[#E4DFEC] text-xs">
                          <span className="text-[#728168] flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" />
                            Entrega prevista
                          </span>
                          <span className="font-mono tabular-nums font-medium">
                            {formatarDataBr(pedido.dataEntregaPrevista)}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[#728168]">
                      Nenhum preço calculado ainda. Use a calculadora para registrar a primeira versão.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {aba === 'orcamento' && (
            <div className="space-y-6">
              <CalculadoraOrcamento
                valorHoraInicial={ultimaVersaoOrc?.valorHora ?? artesao.valorHoraPadrao ?? 20}
                margemInicial={ultimaVersaoOrc?.percentualMargem ?? artesao.margemPadrao ?? 25}
                horasIniciais={ultimaVersaoOrc?.horasTrabalho ?? 4}
                itensIniciais={ultimaVersaoOrc?.itensMateriais}
                precoAjustadoInicial={ultimaVersaoOrc?.precoAjustado ?? null}
                justificativaInicial={ultimaVersaoOrc?.justificativaAjuste ?? ''}
                sinalEntradaInicial={ultimaVersaoOrc?.sinalEntrada ?? 0}
                prazoInicialDias={ultimaVersaoOrc?.prazoEstimadoDias ?? pedido.prazoEstimadoDias ?? 14}
                observacoesIniciais={ultimaVersaoOrc?.observacoes ?? ''}
                bloqueado={!podeAlterarPreco}
                mensagemBloqueio="Alteração de preço bloqueada (RN10): depois de aprovado ou encerrado, o preço não pode mais ser modificado."
                salvando={salvandoOrcamento}
                textoBotaoSalvar="Salvar preço"
                onSalvarOrcamento={salvarNovaVersaoOrcamento}
                mostrarModelosMateriais
                ehPremium={ehPremium}
                modelosMateriais={modelosMateriais}
                onSalvarModeloMaterial={onSalvarModeloMaterial}
                onExcluirModeloMaterial={onExcluirModeloMaterial}
              />

              <div className="bg-white border border-[#E4DFEC] rounded-xl p-5">
                <h3 className="font-display text-base font-semibold text-[#2D254E] mb-4 flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#728168]" />
                  Versões de preço salvas (RN10)
                </h3>
                {orcamentos.length === 0 ? (
                  <p className="text-sm text-[#728168]">Nenhuma versão registrada ainda.</p>
                ) : (
                  <div className="divide-y divide-[#E4DFEC]">
                    {orcamentos.map((orc) => {
                      const finalOrc = orc.precoFinal ?? orc.valorTotal;
                      const calcOrc = orc.precoCalculado ?? orc.valorTotal;
                      return (
                        <div
                          key={orc.id}
                          className="py-3.5 flex flex-wrap items-start justify-between gap-4"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#2D254E]">
                              <span className="font-mono">Versão {orc.versao}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums text-[#2D254E]">
                                Final: {formatarMoedaBrl(finalOrc)}
                              </span>
                            </div>
                            <p className="text-xs text-[#728168]">
                              Mão de obra: {orc.horasTrabalho}h × {formatarMoedaBrl(orc.valorHora)} · Materiais:{' '}
                              {formatarMoedaBrl(orc.custoMateriais)} · Calculado:{' '}
                              {formatarMoedaBrl(calcOrc)}
                              {orc.precoAjustado !== undefined && orc.precoAjustado !== null
                                ? ` · Ajustado: ${formatarMoedaBrl(orc.precoAjustado)}`
                                : ''}
                              {typeof orc.sinalEntrada === 'number' && orc.sinalEntrada > 0
                                ? ` · Sinal anotado: ${formatarMoedaBrl(orc.sinalEntrada)}`
                                : ''}
                            </p>
                            {orc.justificativaAjuste && (
                              <p className="text-xs text-[#2D254E]/80">
                                Justificativa: {orc.justificativaAjuste}
                              </p>
                            )}
                            {orc.observacoes && (
                              <p className="text-xs text-[#728168]">{orc.observacoes}</p>
                            )}
                          </div>
                          <span className="text-xs font-mono text-[#728168]">
                            Prazo {orc.prazoEstimadoDias}d
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {aba === 'historico' && (
            <div className="bg-white border border-[#E4DFEC] rounded-xl p-5">
              <h3 className="font-display text-base font-semibold text-[#2D254E] mb-4">
                Histórico de status e alterações
              </h3>
              {historico.length === 0 ? (
                <p className="text-sm text-[#728168]">Nenhum evento registrado.</p>
              ) : (
                <ol className="relative border-l border-[#E4DFEC] ml-2 space-y-5 pl-5">
                  {historico.map((ev) => (
                    <li key={ev.id} className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[25px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#2D254E] border-2 border-white"
                      />
                      <p className="text-sm text-[#2D254E]">{ev.descricao}</p>
                      <p className="text-xs text-[#728168] mt-0.5">
                        Autor: {ev.autor} · Tipo: {ev.tipo}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox simples de imagem */}
      {imagemAmpliada && (
        <div
          className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setImagemAmpliada(null)}
        >
          <div className="relative max-w-3xl max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setImagemAmpliada(null)}
              aria-label="Fechar imagem"
              className="absolute -top-10 right-0 text-white hover:text-[#94D665] cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>
            <img
              src={imagemAmpliada.dataBase64}
              alt={imagemAmpliada.nome}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
