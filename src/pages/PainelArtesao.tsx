import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { deleteUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertCircle,
  Ban,
  Calculator,
  Clock,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderKanban,
  ImagePlus,
  LayoutGrid,
  LogOut,
  Search,
  Settings,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { auth, db, handleFirestoreError, registrarErroFirestore, OperationType } from '../lib/firebase';
import { useAuth } from '../hooks/useAuth';
import { comprimirImagemNoNavegador } from '../lib/imagens';
import {
  MENSAGEM_TRANSICAO_BLOQUEADA,
  TODOS_STATUS,
  diasRestantesValidade,
  ehStatusTerminal,
  estaElegivelParaExpurgo,
  estaOrcamentoExpirado,
  extrairTimestampMs,
  formatarDataBr,
  formatarMoedaBrl,
  normalizarSlug,
  normalizarStatusLegado,
  obterMesReferenciaBahia,
  obterPlanoConfig,
  podeTransicionarStatus,
  validarSlug,
  verificarLimitePlano,
  type CorDestaque,
  type StatusPedido,
} from '../lib/regras';
import type { ItemPortfolioDoc, PedidoDoc, UsoMensalDoc } from '../lib/tipos';
import { CalculadoraOrcamento } from '../components/CalculadoraOrcamento';
import { ModalDetalhePedido } from '../components/ModalDetalhePedido';

type AbaPainel = 'pedidos' | 'semRetornoCancelados' | 'portfolio' | 'calculadora' | 'configuracoes';

const CORES_PALETA: { hex: CorDestaque; nome: string }[] = [
  { hex: '#2D254E', nome: 'Ameixa Profunda' },
  { hex: '#D065D6', nome: 'Orquídea' },
  { hex: '#728168', nome: 'Sálvia Oliva' },
  { hex: '#94D665', nome: 'Folha Clara' },
];

export function PainelArtesao() {
  const { user, emailVerificado, authPronto, carregandoDados, artesao, perfilPublico, sair } = useAuth();

  const [aba, setAba] = useState<AbaPainel>('pedidos');
  const [pedidos, setPedidos] = useState<PedidoDoc[]>([]);
  const [portfolio, setPortfolio] = useState<ItemPortfolioDoc[]>([]);
  const [historicoUso, setHistoricoUso] = useState<UsoMensalDoc[]>([]);
  const [buscaPedido, setBuscaPedido] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusPedido>('todos');
  const [filtroPrazo, setFiltroPrazo] = useState<'todos' | 'comPrazo' | 'atrasados' | 'semPrazo'>('todos');
  const [pedidoSelecionadoId, setPedidoSelecionadoId] = useState<string | null>(null);
  const [avisoCopiaSlug, setAvisoCopiaSlug] = useState(false);

  // Interações Kanban (drag & drop, bloqueio de transição, cancelamento, clonagem, Premium)
  const [pedidoArrastadoId, setPedidoArrastadoId] = useState<string | null>(null);
  const [avisoKanban, setAvisoKanban] = useState<{ tipo: 'erro' | 'info'; texto: string } | null>(null);
  const [cancelamentoPendente, setCancelamentoPendente] = useState<PedidoDoc | null>(null);
  const [motivoCancelamentoModal, setMotivoCancelamentoModal] = useState('');
  const [salvandoCancelamento, setSalvandoCancelamento] = useState(false);
  const [clonandoId, setClonandoId] = useState<string | null>(null);
  const [erroClonagem, setErroClonagem] = useState<string | null>(null);
  const [modalPremiumAberto, setModalPremiumAberto] = useState(false);
  const expiradosProcessadosRef = useRef<Set<string>>(new Set());

  // Onboarding
  const [onbNomeAtelie, setOnbNomeAtelie] = useState('');
  const [onbEspecialidade, setOnbEspecialidade] = useState('Cerâmica & objetos autorais');
  const [onbSlug, setOnbSlug] = useState('');
  const [onbCidade, setOnbCidade] = useState('');
  const [onbValorHora, setOnbValorHora] = useState(55);
  const [onbErro, setOnbErro] = useState<string | null>(null);
  const [onbSalvando, setOnbSalvando] = useState(false);

  // Edição de Perfil Público & Portfólio
  const [pubNome, setPubNome] = useState('');
  const [pubEspecialidade, setPubEspecialidade] = useState('');
  const [pubCidade, setPubCidade] = useState('');
  const [pubBio, setPubBio] = useState('');
  const [pubFotoBase64, setPubFotoBase64] = useState('');
  const [pubPrazo, setPubPrazo] = useState(14);
  const [pubAtivo, setPubAtivo] = useState(true);
  const [pubCor, setPubCor] = useState<CorDestaque>('#2D254E');
  const [pubCategoriasTexto, setPubCategoriasTexto] = useState('');
  const [pubSlug, setPubSlug] = useState('');
  const [pubSalvando, setPubSalvando] = useState(false);
  const [pubMensagem, setPubMensagem] = useState<string | null>(null);

  // Novo item de portfólio
  const [novoTitulo, setNovoTitulo] = useState('');
  const [novaCategoria, setNovaCategoria] = useState('');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novoPrazo, setNovoPrazo] = useState(14);
  const [novoPreco, setNovoPreco] = useState(250);
  const [novaImagemBase64, setNovaImagemBase64] = useState('');
  const [salvandoItem, setSalvandoItem] = useState(false);

  // Configurações privadas & LGPD
  const [cfgTelefone, setCfgTelefone] = useState('');
  const [cfgValorHora, setCfgValorHora] = useState(55);
  const [cfgMargem, setCfgMargem] = useState(35);
  const [cfgTaxa, setCfgTaxa] = useState(4.99);
  const [cfgIndireto, setCfgIndireto] = useState(12);
  const [cfgSalvando, setCfgSalvando] = useState(false);
  const [cfgMsg, setCfgMsg] = useState<string | null>(null);
  const [expurgoMsg, setExpurgoMsg] = useState<string | null>(null);
  const [executandoExpurgo, setExecutandoExpurgo] = useState(false);
  const [confirmacaoExclusao, setConfirmacaoExclusao] = useState('');
  const [excluindoConta, setExcluindoConta] = useState(false);

  // Sincronizar formulários com documentos carregados
  useEffect(() => {
    if (perfilPublico) {
      setPubNome(perfilPublico.nomeAtelie);
      setPubEspecialidade(perfilPublico.especialidade);
      setPubCidade(perfilPublico.cidadeUf || '');
      setPubBio(perfilPublico.bio || '');
      setPubFotoBase64(perfilPublico.fotoBase64 || '');
      setPubPrazo(perfilPublico.prazoMedioDias);
      setPubAtivo(perfilPublico.ativo);
      setPubCor(perfilPublico.corDestaque);
      setPubCategoriasTexto((perfilPublico.categorias || []).join(', '));
      setPubSlug(perfilPublico.slug);
    }
  }, [perfilPublico]);

  useEffect(() => {
    if (artesao) {
      setCfgTelefone(artesao.telefone || '');
      setCfgValorHora(artesao.valorHoraPadrao ?? 55);
      setCfgMargem(artesao.margemPadrao ?? 35);
      setCfgTaxa(artesao.taxaPlataformaPadrao ?? 4.99);
      setCfgIndireto(artesao.percentualIndiretoPadrao ?? 12);
    }
  }, [artesao]);

  // Listeners de pedidos, portfólio e uso mensal
  useEffect(() => {
    if (!authPronto || !user || !emailVerificado || !artesao) return;

    const pathPedidos = `artesaos/${user.uid}/pedidos`;
    const unsubPedidos = onSnapshot(
      query(collection(db, 'artesaos', user.uid, 'pedidos'), orderBy('criadoEm', 'desc')),
      (snap) => {
        setPedidos(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PedidoDoc, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, pathPedidos)
    );

    const pathPortfolio = `perfisPublicos/${user.uid}/portfolio`;
    const unsubPortfolio = onSnapshot(
      query(collection(db, 'perfisPublicos', user.uid, 'portfolio'), where('uid', '==', user.uid)),
      (snap) => {
        setPortfolio(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ItemPortfolioDoc, 'id'>) }))
            .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, pathPortfolio)
    );

    const pathUso = `artesaos/${user.uid}/uso`;
    const unsubUso = onSnapshot(
      collection(db, 'artesaos', user.uid, 'uso'),
      (snap) => {
        setHistoricoUso(
          snap.docs
            .map((d) => d.data() as UsoMensalDoc)
            .sort((a, b) => b.mes.localeCompare(a.mes))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, pathUso)
    );

    return () => {
      unsubPedidos();
      unsubPortfolio();
      unsubUso();
    };
  }, [authPronto, user, emailVerificado, artesao]);

  // RN07: expiração automática de orçamentos após 7 dias em "Orçamento Enviado" -> "Sem retorno"
  useEffect(() => {
    if (!authPronto || !user || !emailVerificado || !artesao || pedidos.length === 0) return;

    const agoraMs = Date.now();
    const candidatos = pedidos.filter((p) => {
      const st = normalizarStatusLegado(p.status);
      return (
        !expiradosProcessadosRef.current.has(p.id) &&
        estaOrcamentoExpirado(st, p.orcamentoEnviadoEm, agoraMs)
      );
    });

    if (candidatos.length === 0) return;

    const expirar = async () => {
      for (const ped of candidatos) {
        expiradosProcessadosRef.current.add(ped.id);
        const pathPedido = `artesaos/${user.uid}/pedidos/${ped.id}`;
        try {
          const batch = writeBatch(db);
          batch.update(doc(db, 'artesaos', user.uid, 'pedidos', ped.id), {
            status: 'Sem retorno',
            atualizadoEm: serverTimestamp(),
          });
          batch.set(
            doc(collection(db, 'artesaos', user.uid, 'pedidos', ped.id, 'historico')),
            {
              tipo: 'status',
              descricao: 'Orçamento expirou após 7 dias sem resposta do cliente (RN07).',
              autor: 'sistema',
              criadoEm: serverTimestamp(),
            }
          );
          await batch.commit();
        } catch (err) {
          expiradosProcessadosRef.current.delete(ped.id);
          registrarErroFirestore(err, OperationType.UPDATE, pathPedido);
        }
      }
    };

    void expirar();
  }, [authPronto, user, emailVerificado, artesao, pedidos]);

  const pedidoSelecionado = useMemo(
    () => pedidos.find((p) => p.id === pedidoSelecionadoId) || null,
    [pedidos, pedidoSelecionadoId]
  );

  const hojeIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const pedidosFiltrados = useMemo(() => {
    const termo = buscaPedido.trim().toLowerCase();
    return pedidos.filter((p) => {
      const st = normalizarStatusLegado(p.status);
      if (filtroStatus !== 'todos' && st !== filtroStatus) return false;

      const prazoRef = p.dataEntregaPrevista || p.prazoDesejadoTexto || '';
      if (filtroPrazo === 'comPrazo' && !prazoRef) return false;
      if (filtroPrazo === 'semPrazo' && prazoRef) return false;
      if (filtroPrazo === 'atrasados') {
        if (!prazoRef || ehStatusTerminal(st)) return false;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(prazoRef) || prazoRef >= hojeIso) return false;
      }

      if (!termo) return true;
      return (
        p.codigo.toLowerCase().includes(termo) ||
        p.titulo.toLowerCase().includes(termo) ||
        p.clienteNome.toLowerCase().includes(termo) ||
        p.categoria.toLowerCase().includes(termo)
      );
    });
  }, [pedidos, buscaPedido, filtroStatus, filtroPrazo, hojeIso]);

  if (!authPronto) {
    return (
      <div className="min-h-screen bg-[#FAF9FC] flex items-center justify-center text-sm text-[#728168]">
        Carregando sessão...
      </div>
    );
  }

  if (!user || !emailVerificado) {
    return <Navigate to="/entrar" replace />;
  }

  if (carregandoDados) {
    return (
      <div className="min-h-screen bg-[#FAF9FC] flex items-center justify-center text-sm text-[#728168]">
        Carregando dados do ateliê...
      </div>
    );
  }

  // Fluxo de onboarding inicial caso ainda não exista perfil do artesão
  const handleConcluirOnboarding = async (e: FormEvent) => {
    e.preventDefault();
    setOnbErro(null);

    const nomeAtelieLimpo = onbNomeAtelie.trim().slice(0, 80);
    const especialidadeLimpa = onbEspecialidade.trim().slice(0, 60);
    if (nomeAtelieLimpo.length < 2) {
      setOnbErro('Informe o nome do ateliê com pelo menos 2 caracteres.');
      return;
    }
    if (especialidadeLimpa.length < 2) {
      setOnbErro('Informe a especialidade com pelo menos 2 caracteres.');
      return;
    }

    const emailLimpo = (user.email || '').trim().slice(0, 120);
    if (emailLimpo.length < 3) {
      setOnbErro('Sua conta não possui um e-mail válido associado. Entre novamente com outra conta.');
      return;
    }

    const slugLimpo = normalizarSlug(onbSlug);
    const checkSlug = validarSlug(slugLimpo);
    if (!checkSlug.valido) {
      setOnbErro(checkSlug.erro || 'Endereço inválido.');
      return;
    }

    const nomeRespBruto = (user.displayName || '').trim();
    const nomeResponsavelLimpo = (
      nomeRespBruto.length >= 2 ? nomeRespBruto : nomeAtelieLimpo
    ).slice(0, 80);

    setOnbSalvando(true);
    try {
      if (auth.currentUser) {
        await auth.currentUser.getIdToken(true);
      }

      const slugRef = doc(db, 'slugs', slugLimpo);
      const slugExistente = await getDoc(slugRef);
      if (slugExistente.exists() && slugExistente.data()?.uid !== user.uid) {
        setOnbErro('Este endereço (/a/...) já está em uso por outro ateliê. Escolha outro.');
        setOnbSalvando(false);
        return;
      }

      const mesAtual = obterMesReferenciaBahia();
      const batch = writeBatch(db);

      if (!slugExistente.exists()) {
        batch.set(slugRef, {
          uid: user.uid,
          criadoEm: serverTimestamp(),
        });
      }

      batch.set(doc(db, 'artesaos', user.uid), {
        uid: user.uid,
        nomeAtelie: nomeAtelieLimpo,
        nomeResponsavel: nomeResponsavelLimpo,
        email: emailLimpo,
        telefone: '',
        cidadeUf: onbCidade.trim().slice(0, 60),
        especialidade: especialidadeLimpa,
        bio: '',
        slug: slugLimpo,
        valorHoraPadrao: Math.max(0, Math.min(10000, Number(onbValorHora) || 55)),
        margemPadrao: 35,
        taxaPlataformaPadrao: 4.99,
        percentualIndiretoPadrao: 12,
        plano: 'gratuito',
        aceitandoPedidos: true,
        uso: 0,
        mesReferencia: mesAtual,
        criadoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
      });

      batch.set(doc(db, 'perfisPublicos', user.uid), {
        uid: user.uid,
        slug: slugLimpo,
        nomeAtelie: nomeAtelieLimpo,
        especialidade: especialidadeLimpa,
        cidadeUf: onbCidade.trim().slice(0, 60),
        bio: '',
        fotoBase64: '',
        prazoMedioDias: 15,
        aceitandoPedidos: true,
        ativo: true,
        plano: 'gratuito',
        mesContagem: mesAtual,
        pedidosNoMes: 0,
        corDestaque: '#2D254E',
        categorias: [especialidadeLimpa.slice(0, 40)],
        criadoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
      });

      await batch.commit();
    } catch (err) {
      const info = registrarErroFirestore(err, OperationType.WRITE, `artesaos/${user.uid}`);
      if (info.error.includes('permission-denied') || info.error.includes('Missing or insufficient permissions')) {
        setOnbErro(
          'Permissão negada ao gravar no banco. Confirme se seu e-mail foi verificado e se as regras do Firestore estão atualizadas.'
        );
      } else if (info.error.includes('offline') || info.error.includes('unavailable')) {
        setOnbErro('Sem conexão com o banco de dados no momento. Tente novamente em instantes.');
      } else {
        setOnbErro('Não foi possível criar o espaço do ateliê. Revise os campos e tente novamente.');
      }
    } finally {
      setOnbSalvando(false);
    }
  };

  if (!artesao || !perfilPublico) {
    return (
      <div className="min-h-screen bg-[#FAF9FC] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-[#E4DFEC] rounded-2xl p-8">
          <p className="text-xs font-medium text-[#728168] mb-1">Configuração inicial</p>
          <h1 className="font-display text-2xl font-semibold text-[#2D254E] mb-2">
            Configure a página do seu ateliê
          </h1>
          <p className="text-sm text-[#728168] mb-6">
            Escolha o nome e o endereço público onde seus clientes farão encomendas.
          </p>

          {onbErro && (
            <div className="mb-4 text-xs bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg">
              {onbErro}
            </div>
          )}

          <form onSubmit={handleConcluirOnboarding} className="space-y-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Nome do ateliê *
              </span>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={onbNomeAtelie}
                onChange={(e) => {
                  setOnbNomeAtelie(e.target.value);
                  if (!onbSlug) setOnbSlug(normalizarSlug(e.target.value));
                }}
                placeholder="Ex.: Cerâmica da Vila"
                className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
              />
            </label>

            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Endereço público (/a/slug) *
              </span>
              <div className="flex items-center border border-[#E4DFEC] rounded-lg bg-[#FAF9FC] overflow-hidden focus-within:border-[#D065D6]">
                <span className="px-3 text-xs font-mono text-[#728168] border-r border-[#E4DFEC]">
                  /a/
                </span>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  value={onbSlug}
                  onChange={(e) => setOnbSlug(normalizarSlug(e.target.value))}
                  placeholder="ceramica-da-vila"
                  className="flex-1 px-3 py-2.5 text-sm font-mono bg-transparent focus:outline-none"
                />
              </div>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#728168] mb-1">
                  Especialidade *
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={onbEspecialidade}
                  onChange={(e) => setOnbEspecialidade(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
                />
              </label>
              <label className="block">
                <span className="block text-xs font-medium text-[#728168] mb-1">
                  Cidade / UF
                </span>
                <input
                  type="text"
                  maxLength={60}
                  value={onbCidade}
                  onChange={(e) => setOnbCidade(e.target.value)}
                  placeholder="Salvador, BA"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
                />
              </label>
            </div>

            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Valor padrão da sua hora (R$)
              </span>
              <input
                type="number"
                min={0}
                value={onbValorHora}
                onChange={(e) => setOnbValorHora(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
              />
            </label>

            <button
              type="submit"
              disabled={onbSalvando}
              className="w-full py-3 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {onbSalvando ? 'Criando espaço...' : 'Criar página pública e entrar no painel'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const mesAtualBahia = obterMesReferenciaBahia();
  const usoArmazenado = artesao.mesReferencia === mesAtualBahia ? artesao.uso : 0;
  const usoPerfilMes =
    perfilPublico.mesContagem === mesAtualBahia && typeof perfilPublico.pedidosNoMes === 'number'
      ? perfilPublico.pedidosNoMes
      : 0;
  const pedidosMesAtualCount = pedidos.filter((p) => {
    const ms = extrairTimestampMs(p.criadoEm);
    return ms ? obterMesReferenciaBahia(new Date(ms)) === mesAtualBahia : false;
  }).length;
  const usoExibido = Math.max(usoArmazenado, usoPerfilMes, pedidosMesAtualCount);
  const checagemPlano = verificarLimitePlano(artesao.plano, usoExibido);
  const planoInfo = obterPlanoConfig(artesao.plano);
  const atingiuLimitePlano = !artesao.aceitandoPedidos || checagemPlano.atingiuLimite;

  const executarMudancaStatus = async (
    ped: PedidoDoc,
    novoStatus: StatusPedido,
    motivoCanc?: string
  ) => {
    setAvisoKanban(null);
    const statusAtual = normalizarStatusLegado(ped.status);
    if (statusAtual === novoStatus) return;

    if (!podeTransicionarStatus(statusAtual, novoStatus)) {
      setAvisoKanban({ tipo: 'erro', texto: MENSAGEM_TRANSICAO_BLOQUEADA });
      return;
    }

    if (novoStatus === 'Cancelado') {
      const motivoLimpo = (motivoCanc ?? '').trim();
      if (motivoLimpo.length < 3) {
        setCancelamentoPendente(ped);
        setMotivoCancelamentoModal('');
        return;
      }
    }

    const pathPedido = `artesaos/${user.uid}/pedidos/${ped.id}`;
    try {
      const batch = writeBatch(db);
      const pedidoRef = doc(db, 'artesaos', user.uid, 'pedidos', ped.id);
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

      const descHist =
        novoStatus === 'Cancelado'
          ? `Pedido cancelado (de "${statusAtual}" para "Cancelado"). Motivo: ${(motivoCanc ?? '').trim().slice(0, 200)}`
          : `Status alterado de "${statusAtual}" para "${novoStatus}".`;

      batch.set(doc(collection(db, 'artesaos', user.uid, 'pedidos', ped.id, 'historico')), {
        tipo: 'status',
        descricao: descHist.slice(0, 300),
        autor: 'artesao',
        criadoEm: serverTimestamp(),
      });

      await batch.commit();
      setCancelamentoPendente(null);
      setMotivoCancelamentoModal('');
      setAvisoKanban({
        tipo: 'info',
        texto: `Pedido ${ped.codigo} movido para "${novoStatus}".`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, pathPedido);
    }
  };

  const handleClonarPedido = async (origem: PedidoDoc) => {
    setErroClonagem(null);
    setAvisoKanban(null);

    if (!checagemPlano.permitido) {
      const msgLimite =
        'Limite mensal de 10 pedidos atingido no plano Free. Migre para o Premium para criar novos pedidos neste mês.';
      setErroClonagem(msgLimite);
      setAvisoKanban({ tipo: 'erro', texto: msgLimite });
      return;
    }

    setClonandoId(origem.id);
    try {
      const mesRef = mesAtualBahia.replace('-', '');
      const sufixoCodigo = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
      const novoCodigo = `PED-${mesRef}-${sufixoCodigo}`;

      const novoPedidoRef = doc(collection(db, 'artesaos', user.uid, 'pedidos'));
      const historicoRef = doc(
        collection(db, 'artesaos', user.uid, 'pedidos', novoPedidoRef.id, 'historico')
      );
      const batch = writeBatch(db);

      batch.set(novoPedidoRef, {
        uidArtesao: user.uid,
        codigo: novoCodigo,
        clienteNome: origem.clienteNome,
        clienteEmail: origem.clienteEmail,
        clienteWhatsApp: origem.clienteWhatsApp || '',
        categoria: origem.categoria,
        titulo: origem.titulo,
        descricao: origem.descricao,
        cor: origem.cor || '',
        tamanho: origem.tamanho || origem.medidas || '',
        medidas: origem.medidas || origem.tamanho || '',
        orcamentoClienteDesejado: null,
        prazoDesejadoTexto: origem.prazoDesejadoTexto || '',
        status: 'Novo',
        consentimentoLgpd: true,
        consentimentoEm: serverTimestamp(),
        consentimentoVersao: origem.consentimentoVersao || '1.0',
        prazoEstimadoDias: null,
        dataEntregaPrevista: null,
        orcamentoEnviadoEm: null,
        pedidoOrigemId: origem.id,
        pedidoOrigemCodigo: origem.codigo,
        notasInternas: origem.notasInternas || '',
        orcamentoAtual: null,
        totalImagens: 0,
        criadoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
        encerradoEm: null,
      });

      batch.set(historicoRef, {
        tipo: 'criacao',
        descricao: `Novo pedido criado a partir de ${origem.codigo} (RN11).`,
        autor: 'artesao',
        criadoEm: serverTimestamp(),
      });

      batch.update(doc(db, 'perfisPublicos', user.uid), {
        mesContagem: mesAtualBahia,
        pedidosNoMes: usoPerfilMes + 1,
        ultimoPedidoId: novoPedidoRef.id,
        atualizadoEm: serverTimestamp(),
      });

      await batch.commit();
      setPedidoSelecionadoId(novoPedidoRef.id);
      setAba('pedidos');
      setAvisoKanban({
        tipo: 'info',
        texto: `Novo pedido ${novoCodigo} criado em "Novo" a partir de ${origem.codigo}.`,
      });
    } catch (err) {
      const info = registrarErroFirestore(err, OperationType.CREATE, `artesaos/${user.uid}/pedidos`);
      const msgErro =
        info.error.includes('permission-denied') || info.error.includes('Missing or insufficient permissions')
          ? 'Não foi possível criar o novo pedido: verifique se a cota mensal do plano Free ainda está disponível.'
          : 'Não foi possível criar o novo pedido agora.';
      setErroClonagem(msgErro);
      setAvisoKanban({ tipo: 'erro', texto: msgErro });
    } finally {
      setClonandoId(null);
    }
  };

  const handleFotoPerfil = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const comp = await comprimirImagemNoNavegador(file, 640, 0.75);
      setPubFotoBase64(comp.dataBase64);
    } catch (err) {
      setPubMensagem(err instanceof Error ? err.message : 'Erro ao processar foto.');
    }
  };

  const handleSalvarPerfilPublico = async (e: FormEvent) => {
    e.preventDefault();
    setPubMensagem(null);
    const slugLimpo = normalizarSlug(pubSlug);
    const check = validarSlug(slugLimpo);
    if (!check.valido) {
      setPubMensagem(check.erro || 'Slug inválido.');
      return;
    }

    setPubSalvando(true);
    try {
      const slugAntigo = perfilPublico.slug;
      let novoSlugJaExisteParaUsuario = false;
      if (slugLimpo !== slugAntigo) {
        const novoSlugSnap = await getDoc(doc(db, 'slugs', slugLimpo));
        if (novoSlugSnap.exists()) {
          if (novoSlugSnap.data()?.uid !== user.uid) {
            setPubMensagem('Este endereço já pertence a outro ateliê.');
            setPubSalvando(false);
            return;
          }
          novoSlugJaExisteParaUsuario = true;
        }
      }

      const categoriasLista = pubCategoriasTexto
        .split(',')
        .map((c) => c.trim().slice(0, 40))
        .filter(Boolean)
        .slice(0, 10);

      const batch = writeBatch(db);
      if (slugLimpo !== slugAntigo && !novoSlugJaExisteParaUsuario) {
        batch.set(doc(db, 'slugs', slugLimpo), {
          uid: user.uid,
          criadoEm: serverTimestamp(),
        });
      }

      const nomeLimpo = pubNome.trim().slice(0, 80);
      const espLimpa = pubEspecialidade.trim().slice(0, 60);
      if (nomeLimpo.length < 2 || espLimpa.length < 2) {
        setPubMensagem('Nome do ateliê e especialidade precisam de pelo menos 2 caracteres.');
        setPubSalvando(false);
        return;
      }

      batch.update(doc(db, 'perfisPublicos', user.uid), {
        slug: slugLimpo,
        nomeAtelie: nomeLimpo,
        especialidade: espLimpa,
        cidadeUf: pubCidade.trim().slice(0, 60),
        bio: pubBio.trim().slice(0, 600),
        fotoBase64: pubFotoBase64,
        prazoMedioDias: Math.max(1, Math.min(365, Math.round(Number(pubPrazo) || 14))),
        ativo: pubAtivo,
        corDestaque: pubCor,
        categorias: categoriasLista,
        atualizadoEm: serverTimestamp(),
      });

      if (slugLimpo !== slugAntigo) {
        batch.update(doc(db, 'artesaos', user.uid), {
          slug: slugLimpo,
          atualizadoEm: serverTimestamp(),
        });
      }

      await batch.commit();

      if (slugLimpo !== slugAntigo && slugAntigo) {
        await deleteDoc(doc(db, 'slugs', slugAntigo));
      }

      setPubMensagem('Página pública atualizada com sucesso.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `perfisPublicos/${user.uid}`);
    } finally {
      setPubSalvando(false);
    }
  };

  const handleImagemPortfolio = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const comp = await comprimirImagemNoNavegador(file, 1280, 0.7);
      setNovaImagemBase64(comp.dataBase64);
    } catch (err) {
      setPubMensagem(err instanceof Error ? err.message : 'Erro ao comprimir imagem.');
    }
  };

  const handleAdicionarItemPortfolio = async (e: FormEvent) => {
    e.preventDefault();
    if (!novaImagemBase64) {
      setPubMensagem('Selecione uma imagem para o item do portfólio.');
      return;
    }
    const tituloLimpo = novoTitulo.trim().slice(0, 80);
    const catLimpa = (novaCategoria.trim() || pubEspecialidade || 'Autoral').slice(0, 40);
    if (tituloLimpo.length < 2 || catLimpa.length < 2) {
      setPubMensagem('Título e categoria da peça precisam ter pelo menos 2 caracteres.');
      return;
    }
    setSalvandoItem(true);
    setPubMensagem(null);
    const pathPort = `perfisPublicos/${user.uid}/portfolio`;
    try {
      const novoDocRef = doc(collection(db, 'perfisPublicos', user.uid, 'portfolio'));
      const batch = writeBatch(db);
      batch.set(novoDocRef, {
        uid: user.uid,
        titulo: tituloLimpo,
        categoria: catLimpa,
        descricao: novaDescricao.trim().slice(0, 400),
        tempoProducaoDias: Math.max(1, Math.min(365, Math.round(Number(novoPrazo) || 14))),
        precoReferencia: Math.max(0, Math.min(1000000, Number(novoPreco) || 0)),
        imagemBase64: novaImagemBase64,
        ordem: Math.min(500, portfolio.length),
        criadoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
      });
      await batch.commit();
      setNovoTitulo('');
      setNovaCategoria('');
      setNovaDescricao('');
      setNovaImagemBase64('');
      setPubMensagem('Peça adicionada ao portfólio público.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, pathPort);
    } finally {
      setSalvandoItem(false);
    }
  };

  const handleRemoverItemPortfolio = async (itemId: string) => {
    const pathItem = `perfisPublicos/${user.uid}/portfolio/${itemId}`;
    try {
      await deleteDoc(doc(db, 'perfisPublicos', user.uid, 'portfolio', itemId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, pathItem);
    }
  };

  const handleSalvarConfiguracoes = async (e: FormEvent) => {
    e.preventDefault();
    setCfgSalvando(true);
    setCfgMsg(null);
    const pathArtesao = `artesaos/${user.uid}`;
    try {
      await updateDoc(doc(db, 'artesaos', user.uid), {
        telefone: cfgTelefone.trim().slice(0, 30),
        valorHoraPadrao: Math.max(0, Math.min(10000, Number(cfgValorHora) || 0)),
        margemPadrao: Math.max(0, Math.min(300, Number(cfgMargem) || 0)),
        taxaPlataformaPadrao: Math.max(0, Math.min(50, Number(cfgTaxa) || 0)),
        percentualIndiretoPadrao: Math.max(0, Math.min(100, Number(cfgIndireto) || 0)),
        atualizadoEm: serverTimestamp(),
      });
      setCfgMsg('Parâmetros padrão atualizados.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, pathArtesao);
    } finally {
      setCfgSalvando(false);
    }
  };

  const handleExecutarExpurgo = async () => {
    setExecutandoExpurgo(true);
    setExpurgoMsg(null);
    try {
      const agoraMs = Date.now();
      let anonimizados = 0;
      let imagensRemovidas = 0;

      for (const ped of pedidos) {
        if (ped.clienteEmail === 'expurgado@lgpd.local') continue;
        const raw = ped.encerradoEm as { toMillis?: () => number; seconds?: number } | null | undefined;
        const encerradoMs =
          raw && typeof raw.toMillis === 'function'
            ? raw.toMillis()
            : raw && typeof raw.seconds === 'number'
              ? raw.seconds * 1000
              : null;

        if (!estaElegivelParaExpurgo(ped.status, encerradoMs, agoraMs)) continue;

        const imgsSnap = await getDocs(collection(db, 'artesaos', user.uid, 'pedidos', ped.id, 'imagens'));
        if (!imgsSnap.empty) {
          const imgBatch = writeBatch(db);
          imgsSnap.docs.forEach((d) => imgBatch.delete(d.ref));
          await imgBatch.commit();
          imagensRemovidas += imgsSnap.size;
        }

        await updateDoc(doc(db, 'artesaos', user.uid, 'pedidos', ped.id), {
          clienteNome: 'Dados expurgados (LGPD)',
          clienteEmail: 'expurgado@lgpd.local',
          clienteWhatsApp: '',
          notasInternas: '',
          totalImagens: 0,
          atualizadoEm: serverTimestamp(),
        });

        await addDoc(collection(db, 'artesaos', user.uid, 'pedidos', ped.id, 'historico'), {
          tipo: 'nota',
          descricao: 'Expurgo automático LGPD após 12 meses de encerramento: dados pessoais e anexos removidos.',
          autor: 'sistema',
          criadoEm: serverTimestamp(),
        });

        anonimizados += 1;
      }

      setExpurgoMsg(
        `Rotina executada: ${anonimizados} pedido(s) encerrado(s) há mais de 12 meses anonimizados e ${imagensRemovidas} imagem(ns) removida(s).`
      );
    } catch (err) {
      registrarErroFirestore(err, OperationType.WRITE, `artesaos/${user.uid}/pedidos`);
      setExpurgoMsg('Não foi possível executar a rotina de expurgo LGPD no momento.');
    } finally {
      setExecutandoExpurgo(false);
    }
  };

  const handleExcluirConta = async () => {
    if (confirmacaoExclusao !== 'EXCLUIR') return;
    setExcluindoConta(true);
    setCfgMsg(null);
    try {
      const current = auth.currentUser;
      if (!current) {
        await sair();
        return;
      }

      // Remove itens públicos do portfólio, perfil público e slug antes de remover a conta principal
      const portSnap = await getDocs(collection(db, 'perfisPublicos', user.uid, 'portfolio'));
      if (!portSnap.empty) {
        const b = writeBatch(db);
        portSnap.docs.forEach((d) => b.delete(d.ref));
        await b.commit();
      }
      if (perfilPublico.slug) {
        await deleteDoc(doc(db, 'slugs', perfilPublico.slug));
      }
      await deleteDoc(doc(db, 'perfisPublicos', user.uid));

      // Remove o documento principal do artesão (habilita limpeza completa das subcoleções pelas regras)
      await deleteDoc(doc(db, 'artesaos', user.uid));

      const pedidosSnap = await getDocs(collection(db, 'artesaos', user.uid, 'pedidos'));
      for (const pedDoc of pedidosSnap.docs) {
        for (const sub of ['imagens', 'orcamentos', 'historico'] as const) {
          const subSnap = await getDocs(collection(db, 'artesaos', user.uid, 'pedidos', pedDoc.id, sub));
          if (!subSnap.empty) {
            const subBatch = writeBatch(db);
            subSnap.docs.forEach((d) => subBatch.delete(d.ref));
            await subBatch.commit();
          }
        }
        await deleteDoc(pedDoc.ref);
      }

      const usoSnap = await getDocs(collection(db, 'artesaos', user.uid, 'uso'));
      if (!usoSnap.empty) {
        const usoBatch = writeBatch(db);
        usoSnap.docs.forEach((d) => usoBatch.delete(d.ref));
        await usoBatch.commit();
      }

      await deleteUser(current);
    } catch (err) {
      const code = err && typeof err === 'object' && 'code' in err ? String((err as { code: unknown }).code) : '';
      if (code === 'auth/requires-recent-login') {
        setCfgMsg('Por segurança, saia e entre novamente antes de excluir sua conta no Firebase Authentication.');
      } else {
        registrarErroFirestore(err, OperationType.DELETE, `artesaos/${user.uid}`);
        setCfgMsg('Não foi possível concluir a exclusão da conta agora.');
      }
      setExcluindoConta(false);
    }
  };

  const urlPublicaRelativa = `/a/${perfilPublico.slug}`;
  const semRetornoPedidos = pedidos.filter(
    (p) => normalizarStatusLegado(p.status) === 'Sem retorno'
  );
  const canceladosPedidos = pedidos.filter(
    (p) => normalizarStatusLegado(p.status) === 'Cancelado'
  );
  const colunasVisiveis = filtroStatus === 'todos' ? TODOS_STATUS : [filtroStatus];

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E] flex flex-col lg:flex-row">
      {/* Sidebar fixa no desktop */}
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E4DFEC] flex flex-col justify-between shrink-0">
        <div className="p-5 space-y-6">
          <div>
            <Link to="/" className="font-display text-xl font-semibold text-[#2D254E]">
              Ofício &amp; Medida
            </Link>
            <p className="text-xs text-[#728168] mt-1 truncate">{artesao.nomeAtelie}</p>
          </div>

          {/* Contador do plano (REQ03 / RN01 / RN06) */}
          <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#2D254E]">Plano {planoInfo.nome}</span>
              <span className="font-mono tabular-nums text-[11px] text-[#728168]">
                {mesAtualBahia}
              </span>
            </div>
            <p className="text-xs font-medium text-[#2D254E]">
              {checagemPlano.limite !== null
                ? `${usoExibido} de ${checagemPlano.limite} pedidos neste mês`
                : `${usoExibido} pedidos neste mês (ilimitado)`}
            </p>
            <div className="h-1.5 bg-[#E4DFEC] rounded-full overflow-hidden">
              <div
                className="h-full transition-all"
                style={{
                  width: checagemPlano.limite
                    ? `${Math.min(100, (usoExibido / checagemPlano.limite) * 100)}%`
                    : '25%',
                  backgroundColor: !atingiuLimitePlano ? '#94D665' : '#D065D6',
                }}
              />
            </div>
            {planoInfo.id === 'gratuito' && (
              <button
                type="button"
                onClick={() => setModalPremiumAberto(true)}
                className="w-full py-1.5 px-3 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 transition-colors cursor-pointer"
              >
                Migrar para o Premium
              </button>
            )}
          </div>

          <nav className="space-y-1">
            <button
              type="button"
              onClick={() => setAba('pedidos')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'pedidos'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <FolderKanban className="w-4 h-4 shrink-0" />
              Kanban ({pedidos.length})
            </button>
            <button
              type="button"
              onClick={() => setAba('semRetornoCancelados')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'semRetornoCancelados'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              Sem retorno e Cancelados ({semRetornoPedidos.length + canceladosPedidos.length})
            </button>
            <button
              type="button"
              onClick={() => setAba('portfolio')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'portfolio'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              Vitrine e portfólio
            </button>
            <button
              type="button"
              onClick={() => setAba('calculadora')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'calculadora'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <Calculator className="w-4 h-4 shrink-0" />
              Calculadora
            </button>
            <button
              type="button"
              onClick={() => setAba('configuracoes')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'configuracoes'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              Ajustes e LGPD
            </button>
          </nav>
        </div>

        <div className="p-5 border-t border-[#E4DFEC] space-y-2">
          <Link
            to={urlPublicaRelativa}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] transition-colors"
          >
            <span className="truncate font-mono">{urlPublicaRelativa}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0 ml-2" />
          </Link>
          <button
            type="button"
            onClick={sair}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair da conta
          </button>
        </div>
      </aside>

      {/* Conteúdo principal */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-[#E4DFEC] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#728168]">
            <span>Ateliê</span>
            <span className="mx-2" aria-hidden="true">/</span>
            <span className="font-medium text-[#2D254E]">
              {aba === 'pedidos' && 'Painel de pedidos (Kanban)'}
              {aba === 'semRetornoCancelados' && 'Pedidos Sem retorno e Cancelados'}
              {aba === 'portfolio' && 'Página pública e portfólio'}
              {aba === 'calculadora' && 'Calculadora de precificação'}
              {aba === 'configuracoes' && 'Configurações e LGPD'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`${window.location.origin}${urlPublicaRelativa}`);
                setAvisoCopiaSlug(true);
                setTimeout(() => setAvisoCopiaSlug(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              {avisoCopiaSlug ? 'Link copiado' : 'Copiar link público'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 space-y-6">
          {/* Aviso de limite atingido (RN06 / REQ07) */}
          {atingiuLimitePlano && (
            <div className="bg-[#2D254E] text-white rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#D065D6] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">
                    Limite mensal de {checagemPlano.limite ?? 10} pedidos atingido no plano Free
                  </p>
                  <p className="text-xs text-white/75 mt-0.5">
                    Novos pedidos públicos estão bloqueados até o dia 1º do próximo mês.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalPremiumAberto(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#94D665] text-[#2D254E] text-xs font-semibold hover:bg-[#94D665]/90 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Migrar para o Premium
              </button>
            </div>
          )}

          {avisoKanban && (
            <div
              className={`rounded-xl px-4 py-3 text-sm flex items-center justify-between gap-3 border ${
                avisoKanban.tipo === 'erro'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-[#94D665]/20 border-[#94D665] text-[#2D254E]'
              }`}
            >
              <span>{avisoKanban.texto}</span>
              <button
                type="button"
                onClick={() => setAvisoKanban(null)}
                aria-label="Fechar aviso"
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {aba === 'pedidos' && (
            <>
              {/* Barra de filtros por busca, status e prazo (REQ03) */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-[#728168] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={buscaPedido}
                    onChange={(e) => setBuscaPedido(e.target.value)}
                    placeholder="Buscar por código, cliente ou produto..."
                    className="w-full pl-9 pr-4 py-2 text-sm bg-white border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    aria-label="Filtrar por status"
                    value={filtroStatus}
                    onChange={(e) =>
                      setFiltroStatus(e.target.value as 'todos' | StatusPedido)
                    }
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
                  >
                    <option value="todos">Todos os status</option>
                    {TODOS_STATUS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por prazo"
                    value={filtroPrazo}
                    onChange={(e) =>
                      setFiltroPrazo(
                        e.target.value as 'todos' | 'comPrazo' | 'atrasados' | 'semPrazo'
                      )
                    }
                    className="px-3 py-2 text-xs font-medium bg-white border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
                  >
                    <option value="todos">Todos os prazos</option>
                    <option value="comPrazo">Com prazo definido</option>
                    <option value="atrasados">Prazo vencido</option>
                    <option value="semPrazo">Sem prazo definido</option>
                  </select>
                </div>
              </div>

              {pedidos.length === 0 ? (
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-10 text-center space-y-3">
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Nenhum pedido recebido ainda
                  </h2>
                  <p className="text-sm text-[#728168] max-w-md mx-auto">
                    Compartilhe seu link público{' '}
                    <span className="font-mono text-[#2D254E]">{urlPublicaRelativa}</span> com
                    clientes para receber pedidos com fotos e aceite LGPD diretamente aqui.
                  </p>
                  <Link
                    to={urlPublicaRelativa}
                    className="inline-block px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold"
                  >
                    Abrir minha página pública
                  </Link>
                </div>
              ) : (
                <div className="flex gap-4 overflow-x-auto pb-4 items-start">
                  {colunasVisiveis.map((colunaStatus) => {
                    const cards = pedidosFiltrados.filter(
                      (p) => normalizarStatusLegado(p.status) === colunaStatus
                    );
                    return (
                      <section
                        key={colunaStatus}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const droppedId =
                            pedidoArrastadoId || e.dataTransfer.getData('text/plain');
                          setPedidoArrastadoId(null);
                          if (!droppedId) return;
                          const ped = pedidos.find((x) => x.id === droppedId);
                          if (ped) void executarMudancaStatus(ped, colunaStatus);
                        }}
                        className="min-w-[265px] w-[265px] shrink-0 bg-[#F4F2F7] border border-[#E4DFEC] rounded-xl p-3 space-y-3"
                      >
                        <div className="flex items-center justify-between px-1">
                          <h2 className="text-xs font-semibold text-[#2D254E] truncate">
                            {colunaStatus}
                          </h2>
                          <span className="font-mono tabular-nums text-xs text-[#728168]">
                            {cards.length}
                          </span>
                        </div>

                        {cards.length === 0 ? (
                          <p className="text-xs text-[#728168] px-1 py-6 text-center">
                            Sem pedidos
                          </p>
                        ) : (
                          <div className="space-y-2.5">
                            {cards.map((ped) => {
                              const statusCard = normalizarStatusLegado(ped.status);
                              const precoCard =
                                ped.orcamentoAtual?.precoFinal ?? ped.orcamentoAtual?.valorTotal;
                              const prazoCard =
                                ped.dataEntregaPrevista || ped.prazoDesejadoTexto || '';
                              const diasVal =
                                statusCard === 'Orçamento Enviado'
                                  ? diasRestantesValidade(ped.orcamentoEnviadoEm)
                                  : null;

                              return (
                                <div
                                  key={ped.id}
                                  draggable={!ehStatusTerminal(statusCard)}
                                  onDragStart={(e) => {
                                    setPedidoArrastadoId(ped.id);
                                    e.dataTransfer.setData('text/plain', ped.id);
                                  }}
                                  onDragEnd={() => setPedidoArrastadoId(null)}
                                  className="bg-white border border-[#E4DFEC] rounded-xl p-3.5 hover:border-[#D065D6] transition-colors space-y-2.5"
                                >
                                  <button
                                    type="button"
                                    onClick={() => setPedidoSelecionadoId(ped.id)}
                                    className="w-full text-left space-y-1.5 cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#728168]">
                                      <span className="font-mono font-medium text-[#2D254E]">
                                        {ped.codigo}
                                      </span>
                                      {diasVal !== null ? (
                                        <span className="font-mono text-[#D065D6] font-medium">
                                          {diasVal}d validade
                                        </span>
                                      ) : (
                                        <span>{ped.totalImagens} foto(s)</span>
                                      )}
                                    </div>
                                    <p className="text-sm font-semibold text-[#2D254E] line-clamp-2">
                                      {ped.titulo}
                                    </p>
                                    <p className="text-xs text-[#728168] truncate">
                                      {ped.clienteNome}
                                    </p>
                                    <p className="text-[11px] font-mono tabular-nums text-[#728168]">
                                      Prazo:{' '}
                                      {prazoCard
                                        ? /^\d{4}-\d{2}-\d{2}$/.test(prazoCard)
                                          ? formatarDataBr(prazoCard)
                                          : prazoCard
                                        : 'A combinar'}
                                    </p>
                                    {precoCard !== undefined && (
                                      <div className="pt-2 border-t border-[#E4DFEC] flex items-center justify-between text-xs">
                                        <span className="text-[#728168]">
                                          Preço v{ped.orcamentoAtual?.versao}
                                        </span>
                                        <span className="font-mono tabular-nums font-semibold text-[#2D254E]">
                                          {formatarMoedaBrl(precoCard)}
                                        </span>
                                      </div>
                                    )}
                                  </button>

                                  {/* Menu rápido de status no card */}
                                  <div className="pt-1 border-t border-[#E4DFEC]">
                                    <select
                                      aria-label={`Alterar status de ${ped.codigo}`}
                                      value={statusCard}
                                      onChange={(e) => {
                                        const destino = e.target.value as StatusPedido;
                                        void executarMudancaStatus(ped, destino);
                                      }}
                                      className="w-full px-2 py-1.5 text-[11px] font-medium bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6] cursor-pointer"
                                    >
                                      {TODOS_STATUS.map((stOpt) => (
                                        <option key={stOpt} value={stOpt}>
                                          {stOpt}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {aba === 'semRetornoCancelados' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Coluna Sem retorno (RN07) */}
              <section className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Sem retorno ({semRetornoPedidos.length})
                  </h2>
                  <p className="text-xs text-[#728168] mt-1">
                    Orçamentos que passaram de 7 dias sem resposta do cliente (RN07). Você pode reenviar uma nova validade, aprovar, recusar ou cancelar.
                  </p>
                </div>

                {semRetornoPedidos.length === 0 ? (
                  <p className="text-sm text-[#728168] py-4">
                    Nenhum pedido aguardando retorno expirado.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {semRetornoPedidos.map((ped) => {
                      const preco = ped.orcamentoAtual?.precoFinal ?? ped.orcamentoAtual?.valorTotal;
                      return (
                        <div
                          key={ped.id}
                          className="border border-[#E4DFEC] bg-[#FAF9FC] rounded-xl p-4 space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="font-mono text-xs text-[#728168]">
                                {ped.codigo}
                              </span>
                              <h3 className="text-sm font-semibold text-[#2D254E]">
                                {ped.titulo}
                              </h3>
                              <p className="text-xs text-[#728168]">
                                {ped.clienteNome} · Prazo: {ped.prazoDesejadoTexto || 'A combinar'}
                              </p>
                            </div>
                            {preco !== undefined && (
                              <span className="font-mono text-sm font-semibold text-[#2D254E]">
                                {formatarMoedaBrl(preco)}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => executarMudancaStatus(ped, 'Orçamento Enviado')}
                              className="px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-medium cursor-pointer"
                            >
                              Orçamento Enviado (nova validade)
                            </button>
                            <button
                              type="button"
                              onClick={() => executarMudancaStatus(ped, 'Aprovado')}
                              className="px-3 py-1.5 rounded-lg bg-[#94D665] text-[#2D254E] text-xs font-semibold cursor-pointer"
                            >
                              Aprovar
                            </button>
                            <button
                              type="button"
                              onClick={() => executarMudancaStatus(ped, 'Recusado')}
                              className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] bg-white text-xs text-[#728168] hover:text-[#2D254E] cursor-pointer"
                            >
                              Recusar
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCancelamentoPendente(ped);
                                setMotivoCancelamentoModal('');
                              }}
                              className="px-3 py-1.5 rounded-lg border border-red-200 bg-white text-xs text-red-700 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={() => setPedidoSelecionadoId(ped.id)}
                              className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] bg-white text-xs font-medium text-[#2D254E] cursor-pointer"
                            >
                              Ver detalhes
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Coluna Cancelados (RN08 / RN11) */}
              <section className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Cancelados ({canceladosPedidos.length})
                  </h2>
                  <p className="text-xs text-[#728168] mt-1">
                    Pedidos cancelados com motivo registrado. Estados finais nunca são reabertos (RN11).
                  </p>
                </div>

                {canceladosPedidos.length === 0 ? (
                  <p className="text-sm text-[#728168] py-4">
                    Nenhum pedido cancelado.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {canceladosPedidos.map((ped) => (
                      <div
                        key={ped.id}
                        className="border border-[#E4DFEC] bg-[#FAF9FC] rounded-xl p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <span className="font-mono text-xs text-[#728168]">
                              {ped.codigo}
                            </span>
                            <h3 className="text-sm font-semibold text-[#2D254E]">
                              {ped.titulo}
                            </h3>
                            <p className="text-xs text-[#728168]">{ped.clienteNome}</p>
                            {ped.motivoCancelamento && (
                              <p className="text-xs text-[#2D254E] mt-1.5">
                                <span className="text-[#728168]">Motivo:</span>{' '}
                                {ped.motivoCancelamento}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={clonandoId === ped.id}
                            onClick={() => handleClonarPedido(ped)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                            {clonandoId === ped.id
                              ? 'Criando...'
                              : 'Criar novo pedido a partir deste'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPedidoSelecionadoId(ped.id)}
                            className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] bg-white text-xs font-medium text-[#2D254E] cursor-pointer"
                          >
                            Ver detalhes
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {aba === 'portfolio' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSalvarPerfilPublico}
                className="lg:col-span-6 bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                  Dados da vitrine pública
                </h2>
                {pubMensagem && (
                  <p className="text-xs bg-[#94D665]/25 border border-[#94D665] text-[#2D254E] px-3.5 py-2.5 rounded-lg">
                    {pubMensagem}
                  </p>
                )}

                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Nome do ateliê
                  </span>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    value={pubNome}
                    onChange={(e) => setPubNome(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                  />
                </label>

                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Endereço público (/a/slug)
                  </span>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    value={pubSlug}
                    onChange={(e) => setPubSlug(normalizarSlug(e.target.value))}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Especialidade
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={pubEspecialidade}
                      onChange={(e) => setPubEspecialidade(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Cidade / UF
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={pubCidade}
                      onChange={(e) => setPubCidade(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Apresentação pública (sem telefone ou e-mail)
                  </span>
                  <textarea
                    rows={3}
                    maxLength={600}
                    value={pubBio}
                    onChange={(e) => setPubBio(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Prazo médio (dias)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={pubPrazo}
                      onChange={(e) => setPubPrazo(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Categorias (separadas por vírgula)
                    </span>
                    <input
                      type="text"
                      value={pubCategoriasTexto}
                      onChange={(e) => setPubCategoriasTexto(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[#728168]">
                    Foto do artesão / ateliê (opcional)
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      {pubFotoBase64 ? 'Trocar foto' : 'Enviar foto'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFotoPerfil}
                        className="sr-only"
                      />
                    </label>
                    {pubFotoBase64 && (
                      <>
                        <img
                          src={pubFotoBase64}
                          alt="Foto pública do ateliê"
                          className="w-12 h-12 rounded-xl object-cover border border-[#E4DFEC]"
                        />
                        <button
                          type="button"
                          onClick={() => setPubFotoBase64('')}
                          className="text-xs text-[#728168] hover:text-red-600 cursor-pointer"
                        >
                          Remover
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-[#728168] mb-2">
                    Cor de destaque da página
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {CORES_PALETA.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setPubCor(c.hex)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs cursor-pointer ${
                          pubCor === c.hex
                            ? 'border-[#2D254E] bg-[#F4F2F7] font-semibold'
                            : 'border-[#E4DFEC]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full"
                          style={{ backgroundColor: c.hex }}
                        />
                        {c.nome}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pubAtivo}
                    onChange={(e) => setPubAtivo(e.target.checked)}
                    className="w-4 h-4 accent-[#2D254E]"
                  />
                  Página pública visível para visitantes
                </label>

                <button
                  type="submit"
                  disabled={pubSalvando}
                  className="px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer"
                >
                  {pubSalvando ? 'Salvando...' : 'Salvar vitrine pública'}
                </button>
              </form>

              <div className="lg:col-span-6 space-y-6">
                <form
                  onSubmit={handleAdicionarItemPortfolio}
                  className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4"
                >
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Adicionar peça ao portfólio
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={80}
                      value={novoTitulo}
                      onChange={(e) => setNovoTitulo(e.target.value)}
                      placeholder="Título da peça *"
                      className="px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      value={novaCategoria}
                      onChange={(e) => setNovaCategoria(e.target.value)}
                      placeholder="Categoria *"
                      className="px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={novoPrazo}
                      onChange={(e) => setNovoPrazo(Number(e.target.value))}
                      placeholder="Prazo (dias)"
                      className="px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                    <input
                      type="number"
                      min={0}
                      step="10"
                      value={novoPreco}
                      onChange={(e) => setNovoPreco(Number(e.target.value))}
                      placeholder="Preço ref. (R$)"
                      className="px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </div>
                  <textarea
                    rows={2}
                    maxLength={400}
                    value={novaDescricao}
                    onChange={(e) => setNovaDescricao(e.target.value)}
                    placeholder="Breve descrição de materiais e acabamento..."
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                  />

                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium cursor-pointer">
                      <ImagePlus className="w-4 h-4" />
                      {novaImagemBase64 ? 'Trocar foto' : 'Escolher foto (comprime auto)'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleImagemPortfolio}
                        className="sr-only"
                      />
                    </label>
                    {novaImagemBase64 && (
                      <img
                        src={novaImagemBase64}
                        alt="Pré-visualização"
                        className="w-14 h-14 rounded-lg object-cover border border-[#E4DFEC]"
                      />
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={salvandoItem}
                    className="px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer"
                  >
                    {salvandoItem ? 'Publicando...' : 'Publicar no portfólio'}
                  </button>
                </form>

                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                  <h3 className="font-display text-lg font-semibold text-[#2D254E]">
                    Peças publicadas ({portfolio.length})
                  </h3>
                  {portfolio.length === 0 ? (
                    <p className="text-sm text-[#728168]">
                      Nenhuma peça cadastrada ainda.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E4DFEC]">
                      {portfolio.map((item) => (
                        <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={item.imagemBase64}
                              alt={item.titulo}
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-lg object-cover border border-[#E4DFEC] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#2D254E] truncate">
                                {item.titulo}
                              </p>
                              <p className="text-xs text-[#728168]">
                                {item.categoria} · {item.tempoProducaoDias}d ·{' '}
                                <span className="font-mono tabular-nums">
                                  {formatarMoedaBrl(item.precoReferencia)}
                                </span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoverItemPortfolio(item.id)}
                            aria-label={`Remover ${item.titulo}`}
                            className="p-2 text-[#728168] hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {aba === 'calculadora' && (
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                  Simulador de precificação
                </h2>
                <p className="text-sm text-[#728168]">
                  Iniciado com seus valores padrão de hora e margem. Para salvar preço em um pedido, abra o pedido no Kanban.
                </p>
              </div>
              <CalculadoraOrcamento
                valorHoraInicial={artesao.valorHoraPadrao ?? 20}
                margemInicial={artesao.margemPadrao ?? 25}
              />
            </div>
          )}

          {aba === 'configuracoes' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSalvarConfiguracoes}
                className="lg:col-span-6 bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                  Parâmetros padrão da oficina
                </h2>
                {cfgMsg && (
                  <p className="text-xs bg-[#94D665]/25 border border-[#94D665] text-[#2D254E] px-3.5 py-2.5 rounded-lg">
                    {cfgMsg}
                  </p>
                )}

                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Telefone privado de contato
                  </span>
                  <input
                    type="tel"
                    maxLength={30}
                    value={cfgTelefone}
                    onChange={(e) => setCfgTelefone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                  />
                </label>

                <div className="grid grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Valor hora padrão (R$)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={cfgValorHora}
                      onChange={(e) => setCfgValorHora(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Margem padrão (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={300}
                      value={cfgMargem}
                      onChange={(e) => setCfgMargem(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Custos indiretos (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cfgIndireto}
                      onChange={(e) => setCfgIndireto(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Taxa pagamento (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={45}
                      step="0.1"
                      value={cfgTaxa}
                      onChange={(e) => setCfgTaxa(Number(e.target.value))}
                      className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={cfgSalvando}
                  className="px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer"
                >
                  {cfgSalvando ? 'Salvando...' : 'Salvar parâmetros'}
                </button>

                <div className="pt-4 border-t border-[#E4DFEC]">
                  <h3 className="text-xs font-semibold text-[#2D254E] mb-2">
                    Histórico de consumo mensal (America/Bahia)
                  </h3>
                  {historicoUso.length === 0 ? (
                    <p className="text-xs text-[#728168]">Nenhum pedido contabilizado ainda.</p>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      {historicoUso.map((u) => (
                        <div key={u.mes} className="flex justify-between font-mono tabular-nums">
                          <span>{u.mes}</span>
                          <span>
                            {u.quantidade}/{u.limite ?? '∞'} pedidos
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </form>

              <div className="lg:col-span-6 space-y-6">
                {/* Expurgo LGPD */}
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-3">
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Conformidade e expurgo LGPD (RN10)
                  </h2>
                  <p className="text-xs text-[#728168] leading-relaxed">
                    Pedidos encerrados há mais de 12 meses são anonimizados diariamente às 03:00
                    pelo cron automatizado. Você também pode executar uma verificação sob demanda
                    nos seus próprios pedidos encerrados.
                  </p>
                  {expurgoMsg && (
                    <p className="text-xs bg-[#F4F2F7] border border-[#E4DFEC] text-[#2D254E] px-3 py-2 rounded-lg">
                      {expurgoMsg}
                    </p>
                  )}
                  <button
                    type="button"
                    disabled={executandoExpurgo}
                    onClick={handleExecutarExpurgo}
                    className="px-4 py-2 rounded-lg border border-[#E4DFEC] text-xs font-semibold text-[#2D254E] hover:bg-[#F4F2F7] disabled:opacity-50 cursor-pointer"
                  >
                    {executandoExpurgo ? 'Verificando...' : 'Verificar expurgo dos meus pedidos'}
                  </button>
                </div>

                {/* Exclusão definitiva da conta */}
                <div className="bg-white border border-red-200 rounded-2xl p-6 space-y-3">
                  <div className="flex items-center gap-2 text-red-700">
                    <ShieldAlert className="w-5 h-5" />
                    <h2 className="font-display text-lg font-semibold">
                      Excluir conta e todos os dados
                    </h2>
                  </div>
                  <p className="text-xs text-[#728168] leading-relaxed">
                    Esta ação apaga permanentemente seu perfil, slug público, portfólio, pedidos,
                    orçamentos, imagens anexadas e sua conta no Firebase Authentication.
                  </p>
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Digite <strong className="font-mono text-[#2D254E]">EXCLUIR</strong> para confirmar
                    </span>
                    <input
                      type="text"
                      value={confirmacaoExclusao}
                      onChange={(e) => setConfirmacaoExclusao(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm font-mono bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={confirmacaoExclusao !== 'EXCLUIR' || excluindoConta}
                    onClick={handleExcluirConta}
                    className="px-4 py-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-40 cursor-pointer"
                  >
                    {excluindoConta ? 'Excluindo tudo...' : 'Excluir minha conta permanentemente'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {pedidoSelecionado && (
        <ModalDetalhePedido
          uid={user.uid}
          artesao={artesao}
          pedido={pedidoSelecionado}
          clonandoPedido={clonandoId === pedidoSelecionado.id}
          erroClonagem={erroClonagem}
          aoClonarPedido={handleClonarPedido}
          onFechar={() => {
            setPedidoSelecionadoId(null);
            setErroClonagem(null);
          }}
        />
      )}

      {/* Modal de motivo obrigatório de cancelamento (RN08) */}
      {cancelamentoPendente && (
        <div
          className="fixed inset-0 z-60 bg-[#2D254E]/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E4DFEC] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-red-700">
                <Ban className="w-5 h-5" />
                <h3 className="font-display text-lg font-semibold">
                  Cancelar pedido {cancelamentoPendente.codigo}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCancelamentoPendente(null);
                  setMotivoCancelamentoModal('');
                }}
                aria-label="Fechar"
                className="p-1 text-[#728168] hover:text-[#2D254E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#728168]">
              O cancelamento é definitivo e não pode ser reaberto. Informe o motivo obrigatório (RN08).
            </p>
            <textarea
              rows={3}
              maxLength={500}
              value={motivoCancelamentoModal}
              onChange={(e) => setMotivoCancelamentoModal(e.target.value)}
              placeholder="Ex.: Cliente solicitou desistência antes da compra de insumos."
              className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelamentoPendente(null);
                  setMotivoCancelamentoModal('');
                }}
                className="px-4 py-2 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#728168] cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                disabled={salvandoCancelamento || motivoCancelamentoModal.trim().length < 3}
                onClick={async () => {
                  setSalvandoCancelamento(true);
                  await executarMudancaStatus(
                    cancelamentoPendente,
                    'Cancelado',
                    motivoCancelamentoModal
                  );
                  setSalvandoCancelamento(false);
                }}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-40 cursor-pointer"
              >
                {salvandoCancelamento ? 'Cancelando...' : 'Confirmar cancelamento'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal informativo do plano Premium (RN05: assinatura, zero comissão) */}
      {modalPremiumAberto && (
        <div
          className="fixed inset-0 z-60 bg-[#2D254E]/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#E4DFEC] rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-display text-xl font-semibold text-[#2D254E]">
                Migrar para o Premium
              </h3>
              <button
                type="button"
                onClick={() => setModalPremiumAberto(false)}
                aria-label="Fechar"
                className="p-1 text-[#728168] hover:text-[#2D254E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#728168] leading-relaxed">
              No plano Premium ({formatarMoedaBrl(49)}/mês) você recebe pedidos ilimitados por mês,
              sem comissão sobre vendas (RN05).
            </p>
            <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-4 text-xs text-[#2D254E] space-y-1.5">
              <p className="font-semibold">Seu uso atual em {mesAtualBahia}:</p>
              <p>
                {usoExibido} de {checagemPlano.limite ?? 10} pedidos registrados no plano Free.
              </p>
            </div>
            <p className="text-xs text-[#728168]">
              A alteração de assinatura é validada no faturamento da conta para proteção de cota.
            </p>
            <button
              type="button"
              onClick={() => setModalPremiumAberto(false)}
              className="w-full py-2.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
