import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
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
  Archive,
  Ban,
  BarChart3,
  BookOpen,
  Calculator,
  Copy,
  CopyPlus,
  ExternalLink,
  FolderKanban,
  ImagePlus,
  Images,
  LayoutGrid,
  Lock,
  LogOut,
  Pencil,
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
  AVISO_CONTROLE_MANUAL,
  MENSAGEM_TRANSICAO_BLOQUEADA,
  PRECO_PREMIUM_MENSAL,
  STATUS_KANBAN_PRINCIPAIS,
  TODOS_STATUS,
  contarPedidosRegistradosNoMes,
  diasRestantesValidade,
  ehStatusTerminal,
  estaElegivelParaExpurgo,
  estaOrcamentoExpirado,
  extrairTimestampMs,
  formatarDataBr,
  formatarMoedaBrl,
  identificarPedidosNovosRecentes,
  normalizarSlug,
  normalizarStatusLegado,
  obterMesReferenciaBahia,
  obterPlanoConfig,
  obterTransicoesManuais,
  podeTransicionarStatus,
  resolverDisponibilidadeMensal,
  validarSlug,
  verificarLimitePlano,
  type CorDestaque,
  type ItemMaterialCalculadora,
  type StatusPedido,
  type TipoContatoCliente,
} from '../lib/regras';
import type { ItemPortfolioDoc, ModeloMaterialDoc, PedidoDoc, UsoMensalDoc } from '../lib/tipos';
import { CalculadoraOrcamento } from '../components/CalculadoraOrcamento';
import { FormItemPortfolio, type ItemPortfolioPayload } from '../components/FormItemPortfolio';
import { GuiaTutoriaisCurtos } from '../components/GuiaTutoriaisCurtos';
import { ModalDetalhePedido } from '../components/ModalDetalhePedido';
import { Navbar } from '../components/Navbar';

type AbaPrincipal = 'portfolio' | 'pedidos' | 'painel';
type SubAbaPainel = 'minhaPagina' | 'calculadora' | 'relatorios' | 'configuracoes';
type VisaoPedidos = 'kanban' | 'arquivados';

const SUB_ABAS_PAINEL: readonly SubAbaPainel[] = [
  'minhaPagina',
  'calculadora',
  'relatorios',
  'configuracoes',
];

function resolverEstadoAbasPorParam(
  paramAba: string | null,
  paramSecao: string | null
): { aba: AbaPrincipal; visao: VisaoPedidos; secao: SubAbaPainel } {
  const secaoValida =
    paramSecao && (SUB_ABAS_PAINEL as readonly string[]).includes(paramSecao)
      ? (paramSecao as SubAbaPainel)
      : 'minhaPagina';

  if (paramAba === 'portfolio') {
    return { aba: 'portfolio', visao: 'kanban', secao: secaoValida };
  }
  if (paramAba === 'arquivados') {
    return { aba: 'pedidos', visao: 'arquivados', secao: secaoValida };
  }
  if (paramAba === 'painel') {
    return { aba: 'painel', visao: 'kanban', secao: secaoValida };
  }
  if (paramAba && (SUB_ABAS_PAINEL as readonly string[]).includes(paramAba)) {
    return { aba: 'painel', visao: 'kanban', secao: paramAba as SubAbaPainel };
  }
  return { aba: 'pedidos', visao: 'kanban', secao: secaoValida };
}

const CORES_PALETA: { hex: CorDestaque; nome: string }[] = [
  { hex: '#2D254E', nome: 'Ameixa Profunda' },
  { hex: '#D065D6', nome: 'Orquídea' },
  { hex: '#728168', nome: 'Sálvia Oliva' },
  { hex: '#94D665', nome: 'Folha Clara' },
];

export function PainelArtesao() {
  const { user, emailVerificado, authPronto, carregandoDados, artesao, perfilPublico, sair } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const estadoInicial = resolverEstadoAbasPorParam(
    searchParams.get('aba'),
    searchParams.get('secao')
  );
  const [aba, setAba] = useState<AbaPrincipal>(estadoInicial.aba);
  const [visaoPedidos, setVisaoPedidos] = useState<VisaoPedidos>(estadoInicial.visao);
  const [subAbaPainel, setSubAbaPainel] = useState<SubAbaPainel>(estadoInicial.secao);
  const [pedidos, setPedidos] = useState<PedidoDoc[]>([]);
  const [portfolio, setPortfolio] = useState<ItemPortfolioDoc[]>([]);
  const [historicoUso, setHistoricoUso] = useState<UsoMensalDoc[]>([]);
  const [modelosMateriais, setModelosMateriais] = useState<ModeloMaterialDoc[]>([]);
  const [buscaPedido, setBuscaPedido] = useState('');
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusPedido>('todos');
  const [filtroPrazo, setFiltroPrazo] = useState<'todos' | 'comPrazo' | 'atrasados' | 'semPrazo'>('todos');
  const [pedidoSelecionadoId, setPedidoSelecionadoId] = useState<string | null>(null);
  const [avisoCopiaSlug, setAvisoCopiaSlug] = useState(false);

  // Interações Kanban
  const [pedidoArrastadoId, setPedidoArrastadoId] = useState<string | null>(null);
  const [avisoKanban, setAvisoKanban] = useState<{ tipo: 'erro' | 'info'; texto: string } | null>(null);
  const [cancelamentoPendente, setCancelamentoPendente] = useState<PedidoDoc | null>(null);
  const [motivoCancelamentoModal, setMotivoCancelamentoModal] = useState('');
  const [salvandoCancelamento, setSalvandoCancelamento] = useState(false);
  const [clonandoId, setClonandoId] = useState<string | null>(null);
  const [erroClonagem, setErroClonagem] = useState<string | null>(null);
  const [modalPremiumAberto, setModalPremiumAberto] = useState(false);
  const [tutorialAberto, setTutorialAberto] = useState(true);
  const [tutorialOnboardingAberto, setTutorialOnboardingAberto] = useState(false);
  const [ultimoVistoPedidosMs, setUltimoVistoPedidosMs] = useState<number | null>(null);
  const expiradosProcessadosRef = useRef<Set<string>>(new Set());

  // Onboarding
  const [onbNomeAtelie, setOnbNomeAtelie] = useState('');
  const [onbEspecialidade, setOnbEspecialidade] = useState('Cerâmica & objetos autorais');
  const [onbSlug, setOnbSlug] = useState('');
  const [onbCidade, setOnbCidade] = useState('');
  const [onbValorHora, setOnbValorHora] = useState(20);
  const [onbErro, setOnbErro] = useState<string | null>(null);
  const [onbSalvando, setOnbSalvando] = useState(false);

  // Edição de Minha Página & Portfólio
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

  // Gerenciamento de itens do portfólio
  const [itemPortfolioEditando, setItemPortfolioEditando] = useState<ItemPortfolioDoc | null>(null);
  const [salvandoItem, setSalvandoItem] = useState(false);
  const [portfolioMensagem, setPortfolioMensagem] = useState<string | null>(null);
  const [portfolioErro, setPortfolioErro] = useState<string | null>(null);

  // Configurações privadas & LGPD
  const [cfgTelefone, setCfgTelefone] = useState('');
  const [cfgValorHora, setCfgValorHora] = useState(20);
  const [cfgMargem, setCfgMargem] = useState(25);
  const [cfgSalvando, setCfgSalvando] = useState(false);
  const [cfgMsg, setCfgMsg] = useState<string | null>(null);
  const [expurgoMsg, setExpurgoMsg] = useState<string | null>(null);
  const [executandoExpurgo, setExecutandoExpurgo] = useState(false);
  const [confirmacaoExclusao, setConfirmacaoExclusao] = useState('');
  const [excluindoConta, setExcluindoConta] = useState(false);

  useEffect(() => {
    document.title = 'Encomendei — Painel do Artesão';
  }, []);

  useEffect(() => {
    const proximo = resolverEstadoAbasPorParam(
      searchParams.get('aba'),
      searchParams.get('secao')
    );
    setAba(proximo.aba);
    if (searchParams.get('aba') === 'arquivados') {
      setVisaoPedidos('arquivados');
    } else if (searchParams.get('aba') === 'pedidos') {
      setVisaoPedidos('kanban');
    }
    if (
      searchParams.get('secao') ||
      (searchParams.get('aba') &&
        (SUB_ABAS_PAINEL as readonly string[]).includes(searchParams.get('aba') || ''))
    ) {
      setSubAbaPainel(proximo.secao);
    }
  }, [searchParams]);

  const selecionarAba = (
    novaAba: AbaPrincipal,
    opcoes?: { visao?: VisaoPedidos; secao?: SubAbaPainel }
  ) => {
    setAba(novaAba);
    if (novaAba === 'portfolio') {
      setSearchParams({ aba: 'portfolio' }, { replace: true });
      return;
    }
    if (novaAba === 'painel') {
      const secaoAlvo = opcoes?.secao ?? subAbaPainel;
      setSubAbaPainel(secaoAlvo);
      setSearchParams({ aba: 'painel', secao: secaoAlvo }, { replace: true });
      return;
    }
    const visaoAlvo = opcoes?.visao ?? visaoPedidos;
    setVisaoPedidos(visaoAlvo);
    if (visaoAlvo === 'arquivados') {
      setSearchParams({ aba: 'arquivados' }, { replace: true });
    } else {
      setSearchParams({ aba: 'pedidos' }, { replace: true });
    }
  };

  useEffect(() => {
    if (!user?.uid) return;
    try {
      const oculto = window.localStorage.getItem(`encomendei_tutorial_oculto_${user.uid}`);
      setTutorialAberto(oculto !== '1');
      const vistoRaw = window.localStorage.getItem(`encomendei_ultimo_visto_${user.uid}`);
      if (vistoRaw) {
        const parsed = Number(vistoRaw);
        setUltimoVistoPedidosMs(Number.isFinite(parsed) ? parsed : null);
      } else {
        setUltimoVistoPedidosMs(null);
      }
    } catch {
      // Ignorar indisponibilidade de storage no navegador
    }
  }, [user?.uid]);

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
      setCfgValorHora(artesao.valorHoraPadrao ?? 20);
      setCfgMargem(artesao.margemPadrao ?? 25);
    }
  }, [artesao]);

  // Listeners de pedidos, portfólio, modelos de materiais e uso mensal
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

    const pathModelos = `artesaos/${user.uid}/modelosMateriais`;
    const unsubModelos = onSnapshot(
      query(collection(db, 'artesaos', user.uid, 'modelosMateriais'), orderBy('criadoEm', 'desc')),
      (snap) => {
        setModelosMateriais(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ModeloMaterialDoc, 'id'>) }))
        );
      },
      (err) => registrarErroFirestore(err, OperationType.LIST, pathModelos)
    );

    return () => {
      unsubPedidos();
      unsubPortfolio();
      unsubUso();
      unsubModelos();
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

  const pedidosNovosRecentes = useMemo(
    () => identificarPedidosNovosRecentes(pedidos, ultimoVistoPedidosMs),
    [pedidos, ultimoVistoPedidosMs]
  );

  const idsNovosRecentes = useMemo(
    () => new Set(pedidosNovosRecentes.map((p) => p.id)),
    [pedidosNovosRecentes]
  );

  const alternarTutorialPainel = (aberto: boolean) => {
    setTutorialAberto(aberto);
    if (!user?.uid) return;
    try {
      if (aberto) {
        window.localStorage.removeItem(`encomendei_tutorial_oculto_${user.uid}`);
      } else {
        window.localStorage.setItem(`encomendei_tutorial_oculto_${user.uid}`, '1');
      }
    } catch {
      // Ignorar indisponibilidade de storage no navegador
    }
  };

  const marcarNovosPedidosComoVistos = () => {
    const agora = Date.now();
    setUltimoVistoPedidosMs(agora);
    if (!user?.uid) return;
    try {
      window.localStorage.setItem(`encomendei_ultimo_visto_${user.uid}`, String(agora));
    } catch {
      // Ignorar indisponibilidade de storage no navegador
    }
  };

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

  const mesAtualBahia = obterMesReferenciaBahia();

  const relatorioMes = useMemo(() => {
    const pedidosMes = pedidos.filter((p) => {
      const ms = extrairTimestampMs(p.criadoEm);
      return ms ? obterMesReferenciaBahia(new Date(ms)) === mesAtualBahia : false;
    });

    const contagemPorStatus = TODOS_STATUS.reduce<Record<StatusPedido, number>>(
      (acc, st) => {
        acc[st] = 0;
        return acc;
      },
      {} as Record<StatusPedido, number>
    );

    let valorTotalAprovado = 0;
    let totalAprovadosOuMais = 0;
    let totalRecusados = 0;

    for (const ped of pedidosMes) {
      const st = normalizarStatusLegado(ped.status);
      contagemPorStatus[st] = (contagemPorStatus[st] ?? 0) + 1;
      if (st === 'Aprovado' || st === 'Em Produção' || st === 'Pronto' || st === 'Entregue') {
        totalAprovadosOuMais += 1;
        const val = ped.orcamentoAtual?.precoFinal ?? ped.orcamentoAtual?.valorTotal ?? 0;
        if (Number.isFinite(val)) {
          valorTotalAprovado += val;
        }
      } else if (st === 'Recusado') {
        totalRecusados += 1;
      }
    }

    const baseDecididos = totalAprovadosOuMais + totalRecusados;
    const taxaAprovacao =
      baseDecididos > 0 ? Math.round((totalAprovadosOuMais / baseDecididos) * 100) : 0;

    return {
      totalPedidosMes: pedidosMes.length,
      contagemPorStatus,
      valorTotalAprovado,
      totalAprovadosOuMais,
      totalRecusados,
      taxaAprovacao,
    };
  }, [pedidos, mesAtualBahia]);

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
        valorHoraPadrao: Math.max(0, Math.min(10000, Number(onbValorHora) || 20)),
        margemPadrao: 25,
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
      try {
        window.localStorage.removeItem(`encomendei_tutorial_oculto_${user.uid}`);
      } catch {
        // Ignorar indisponibilidade de storage
      }
      setTutorialAberto(true);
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
      <div className="min-h-screen bg-[#FAF9FC] flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-2xl w-full space-y-4">
          {tutorialOnboardingAberto && (
            <GuiaTutoriaisCurtos
              onRecolher={() => setTutorialOnboardingAberto(false)}
              titulo="Guia rápido antes de começar"
            />
          )}

          <div className="max-w-lg mx-auto w-full bg-white border border-[#E4DFEC] rounded-2xl p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
              <p className="text-xs font-medium text-[#728168]">Configuração inicial · Encomendei</p>
              <button
                type="button"
                onClick={() => setTutorialOnboardingAberto((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {tutorialOnboardingAberto ? 'Ocultar tutorial' : 'Reabrir tutorial'}
              </button>
            </div>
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
        </div>
      </div>
    );
  }

  const usoArmazenado = artesao.mesReferencia === mesAtualBahia ? artesao.uso : 0;
  const usoPerfilMes =
    perfilPublico.mesContagem === mesAtualBahia && typeof perfilPublico.pedidosNoMes === 'number'
      ? perfilPublico.pedidosNoMes
      : 0;
  const pedidosMesAtualCount = contarPedidosRegistradosNoMes(pedidos, mesAtualBahia);
  const usoExibido = Math.max(usoArmazenado, usoPerfilMes, pedidosMesAtualCount);
  const disponibilidadeMensal = resolverDisponibilidadeMensal({
    plano: artesao.plano,
    usoNoMes: usoExibido,
    aceitandoPedidos: artesao.aceitandoPedidos,
    mesArmazenado: artesao.mesReferencia,
    mesAtual: mesAtualBahia,
  });
  const checagemPlano = verificarLimitePlano(artesao.plano, usoExibido);
  const planoInfo = obterPlanoConfig(artesao.plano);
  const ehPremium = planoInfo.id === 'premium';
  const atingiuLimitePlano = !disponibilidadeMensal.permitido;

  const textoContadorTopo =
    checagemPlano.limite !== null
      ? `${usoExibido} de ${checagemPlano.limite} pedidos do mês • Plano Free`
      : `Plano Premium • ilimitado (${usoExibido} no mês)`;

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

    if (!disponibilidadeMensal.permitido) {
      const msgLimite =
        'Limite mensal de 10 pedidos atingido no Plano Free. Migre para o Premium para criar novos pedidos neste mês.';
      setErroClonagem(msgLimite);
      setAvisoKanban({ tipo: 'erro', texto: msgLimite });
      return;
    }

    setClonandoId(origem.id);
    try {
      const mesRef = mesAtualBahia.replace('-', '');
      const sufixoCodigo = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
      const novoCodigo = `PED-${mesRef}-${sufixoCodigo}`;

      const contatoTipoClonado: TipoContatoCliente =
        origem.contatoTipo ?? (origem.clienteEmail ? 'email' : 'telefone');
      const contatoValorClonado =
        origem.contatoValor || origem.clienteEmail || origem.clienteWhatsApp || 'nao-informado@encomendei.local';

      const novoPedidoRef = doc(collection(db, 'artesaos', user.uid, 'pedidos'));
      const historicoRef = doc(
        collection(db, 'artesaos', user.uid, 'pedidos', novoPedidoRef.id, 'historico')
      );
      const batch = writeBatch(db);

      batch.set(novoPedidoRef, {
        uidArtesao: user.uid,
        codigo: novoCodigo,
        clienteNome: origem.clienteNome,
        contatoTipo: contatoTipoClonado,
        contatoValor: contatoValorClonado,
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

      const atualizacaoPerfil: Record<string, unknown> = {
        mesContagem: mesAtualBahia,
        pedidosNoMes: usoPerfilMes + 1,
        ultimoPedidoId: novoPedidoRef.id,
        atualizadoEm: serverTimestamp(),
      };
      if (perfilPublico.aceitandoPedidos === false && perfilPublico.mesContagem !== mesAtualBahia) {
        atualizacaoPerfil.aceitandoPedidos = true;
      }

      batch.update(doc(db, 'perfisPublicos', user.uid), atualizacaoPerfil);

      await batch.commit();
      setPedidoSelecionadoId(novoPedidoRef.id);
      selecionarAba('pedidos', { visao: 'kanban' });
      setAvisoKanban({
        tipo: 'info',
        texto: `Novo pedido ${novoCodigo} criado em "Novo" a partir de ${origem.codigo}.`,
      });
    } catch (err) {
      const info = registrarErroFirestore(err, OperationType.CREATE, `artesaos/${user.uid}/pedidos`);
      const msgErro =
        info.error.includes('permission-denied') || info.error.includes('Missing or insufficient permissions')
          ? 'Não foi possível criar o novo pedido: verifique se a cota mensal do Plano Free ainda está disponível.'
          : 'Não foi possível criar o novo pedido agora.';
      setErroClonagem(msgErro);
      setAvisoKanban({ tipo: 'erro', texto: msgErro });
    } finally {
      setClonandoId(null);
    }
  };

  const handleSalvarModeloMaterial = async (
    nome: string,
    itens: ItemMaterialCalculadora[]
  ) => {
    if (!ehPremium) return;
    const itensLimpos = itens.slice(0, 30).map((it, idx) => ({
      id: String(it.id || `mat-${idx}`).slice(0, 40),
      nome: String(it.nome || 'Material').trim().slice(0, 80) || 'Material',
      quantidade: Math.max(0, Number(it.quantidade) || 0),
      custoUnitario: Math.max(0, Number(it.custoUnitario) || 0),
    }));
    await addDoc(collection(db, 'artesaos', user.uid, 'modelosMateriais'), {
      uid: user.uid,
      nome: nome.trim().slice(0, 60),
      itens: itensLimpos,
      criadoEm: serverTimestamp(),
      atualizadoEm: serverTimestamp(),
    });
  };

  const handleExcluirModeloMaterial = async (modeloId: string) => {
    if (!ehPremium) return;
    await deleteDoc(doc(db, 'artesaos', user.uid, 'modelosMateriais', modeloId));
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

      const corAplicada: CorDestaque = ehPremium ? pubCor : '#2D254E';

      batch.update(doc(db, 'perfisPublicos', user.uid), {
        slug: slugLimpo,
        nomeAtelie: nomeLimpo,
        especialidade: espLimpa,
        cidadeUf: pubCidade.trim().slice(0, 60),
        bio: pubBio.trim().slice(0, 600),
        fotoBase64: pubFotoBase64,
        prazoMedioDias: Math.max(1, Math.min(365, Math.round(Number(pubPrazo) || 14))),
        ativo: pubAtivo,
        corDestaque: corAplicada,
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

      setPubCor(corAplicada);
      setPubMensagem('Página pública atualizada com sucesso.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `perfisPublicos/${user.uid}`);
    } finally {
      setPubSalvando(false);
    }
  };

  const handleSalvarItemPortfolio = async (payload: ItemPortfolioPayload) => {
    setSalvandoItem(true);
    setPortfolioMensagem(null);
    setPortfolioErro(null);
    const pathPort = `perfisPublicos/${user.uid}/portfolio`;
    try {
      if (itemPortfolioEditando) {
        await updateDoc(doc(db, 'perfisPublicos', user.uid, 'portfolio', itemPortfolioEditando.id), {
          titulo: payload.titulo,
          categoria: payload.categoria,
          descricao: payload.descricao,
          tempoProducaoDias: payload.tempoProducaoDias,
          precoReferencia: payload.precoReferencia,
          imagemBase64: payload.imagemBase64,
          ordem: itemPortfolioEditando.ordem ?? 0,
          atualizadoEm: serverTimestamp(),
        });
        setItemPortfolioEditando(null);
        setPortfolioMensagem('Peça atualizada no portfólio público.');
      } else {
        const novoDocRef = doc(collection(db, 'perfisPublicos', user.uid, 'portfolio'));
        const batch = writeBatch(db);
        batch.set(novoDocRef, {
          uid: user.uid,
          titulo: payload.titulo,
          categoria: payload.categoria,
          descricao: payload.descricao,
          tempoProducaoDias: payload.tempoProducaoDias,
          precoReferencia: payload.precoReferencia,
          imagemBase64: payload.imagemBase64,
          ordem: Math.min(500, portfolio.length),
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
        });
        await batch.commit();
        setPortfolioMensagem('Peça adicionada ao portfólio público.');
      }
    } catch (err) {
      registrarErroFirestore(err, OperationType.WRITE, pathPort);
      setPortfolioErro('Não foi possível salvar a peça no portfólio agora.');
    } finally {
      setSalvandoItem(false);
    }
  };

  const handleRemoverItemPortfolio = async (itemId: string) => {
    const pathItem = `perfisPublicos/${user.uid}/portfolio/${itemId}`;
    setPortfolioMensagem(null);
    setPortfolioErro(null);
    try {
      await deleteDoc(doc(db, 'perfisPublicos', user.uid, 'portfolio', itemId));
      if (itemPortfolioEditando?.id === itemId) {
        setItemPortfolioEditando(null);
      }
      setPortfolioMensagem('Peça removida do portfólio.');
    } catch (err) {
      registrarErroFirestore(err, OperationType.DELETE, pathItem);
      setPortfolioErro('Não foi possível remover a peça do portfólio.');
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
        if (
          ped.contatoValor === 'expurgado@lgpd.local' ||
          ped.clienteEmail === 'expurgado@lgpd.local'
        ) {
          continue;
        }
        const encerradoMs = extrairTimestampMs(ped.encerradoEm);
        if (!estaElegivelParaExpurgo(normalizarStatusLegado(ped.status), encerradoMs, agoraMs)) {
          continue;
        }

        const imgsSnap = await getDocs(collection(db, 'artesaos', user.uid, 'pedidos', ped.id, 'imagens'));
        if (!imgsSnap.empty) {
          const imgBatch = writeBatch(db);
          imgsSnap.docs.forEach((d) => imgBatch.delete(d.ref));
          await imgBatch.commit();
          imagensRemovidas += imgsSnap.size;
        }

        const payloadExpurgo: Record<string, unknown> = {
          clienteNome: 'Dados expurgados (LGPD)',
          notasInternas: '',
          totalImagens: 0,
          atualizadoEm: serverTimestamp(),
        };
        if (ped.contatoValor !== undefined) {
          payloadExpurgo.contatoValor = 'expurgado@lgpd.local';
        }
        if (ped.clienteEmail !== undefined) {
          payloadExpurgo.clienteEmail = 'expurgado@lgpd.local';
        }
        if (ped.clienteWhatsApp !== undefined) {
          payloadExpurgo.clienteWhatsApp = '';
        }

        await updateDoc(doc(db, 'artesaos', user.uid, 'pedidos', ped.id), payloadExpurgo);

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

      const portSnap = await getDocs(
        query(collection(db, 'perfisPublicos', user.uid, 'portfolio'), where('uid', '==', user.uid))
      );
      if (!portSnap.empty) {
        const b = writeBatch(db);
        portSnap.docs.forEach((d) => b.delete(d.ref));
        await b.commit();
      }
      if (perfilPublico.slug) {
        await deleteDoc(doc(db, 'slugs', perfilPublico.slug));
      }
      await deleteDoc(doc(db, 'perfisPublicos', user.uid));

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

      const modelosSnap = await getDocs(collection(db, 'artesaos', user.uid, 'modelosMateriais'));
      if (!modelosSnap.empty) {
        const modBatch = writeBatch(db);
        modelosSnap.docs.forEach((d) => modBatch.delete(d.ref));
        await modBatch.commit();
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
  const pedidosAtivosCount = pedidos.filter((p) => {
    const st = normalizarStatusLegado(p.status);
    return (STATUS_KANBAN_PRINCIPAIS as readonly string[]).includes(st);
  }).length;
  const recusadosPedidos = pedidos.filter(
    (p) => normalizarStatusLegado(p.status) === 'Recusado'
  );
  const canceladosPedidos = pedidos.filter(
    (p) => normalizarStatusLegado(p.status) === 'Cancelado'
  );
  const arquivadosCount = recusadosPedidos.length + canceladosPedidos.length;
  const colunasVisiveis =
    filtroStatus === 'todos' ? STATUS_KANBAN_PRINCIPAIS : [filtroStatus];

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E] flex flex-col">
      <Navbar />
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Sidebar fixa no desktop */}
        <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#E4DFEC] flex flex-col justify-between shrink-0">
          <div className="p-5 space-y-6">
            <div>
              <p className="font-display text-lg font-semibold text-[#2D254E] truncate">
                {artesao.nomeAtelie}
              </p>
              <p className="text-xs text-[#728168] mt-0.5">Espaço do ateliê</p>
            </div>

          {/* Contador do plano (RN01 / RN06) */}
          <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#2D254E]">Plano {planoInfo.nome}</span>
              <span className="font-mono tabular-nums text-[11px] text-[#728168]">
                {mesAtualBahia}
              </span>
            </div>
            <p className="text-xs font-medium text-[#2D254E]">
              {textoContadorTopo}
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
            {!ehPremium && (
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
              onClick={() => selecionarAba('portfolio')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'portfolio'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <Images className="w-4 h-4 shrink-0" />
              Portfólio ({portfolio.length})
            </button>
            <button
              type="button"
              onClick={() => selecionarAba('pedidos', { visao: 'kanban' })}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'pedidos'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <FolderKanban className="w-4 h-4 shrink-0" />
              Quadro Kanban ({pedidosAtivosCount})
            </button>
            <button
              type="button"
              onClick={() => selecionarAba('painel')}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                aba === 'painel'
                  ? 'bg-[#2D254E] text-white'
                  : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
              }`}
            >
              <LayoutGrid className="w-4 h-4 shrink-0" />
              Painel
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
            <span>Encomendei</span>
            <span className="mx-2" aria-hidden="true">/</span>
            <span className="font-medium text-[#2D254E]">
              {aba === 'portfolio' && 'Portfólio de peças'}
              {aba === 'pedidos' &&
                (visaoPedidos === 'arquivados'
                  ? 'Quadro Kanban · Arquivados'
                  : 'Quadro Kanban (Pedidos)')}
              {aba === 'painel' && 'Painel do ateliê'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-mono text-[#2D254E] bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg px-3 py-1.5">
              {textoContadorTopo}
            </span>
            <span className="text-xs text-[#728168] bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg px-3 py-1.5">
              {AVISO_CONTROLE_MANUAL}
            </span>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(`${window.location.origin}${urlPublicaRelativa}`);
                setAvisoCopiaSlug(true);
                setTimeout(() => setAvisoCopiaSlug(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              {avisoCopiaSlug ? 'Link copiado' : 'Copiar link público'}
            </button>
            <button
              type="button"
              onClick={() => alternarTutorialPainel(!tutorialAberto)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              {tutorialAberto ? 'Ocultar tutorial' : 'Reabrir tutorial'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 space-y-6">
          {tutorialAberto && (
            <GuiaTutoriaisCurtos onRecolher={() => alternarTutorialPainel(false)} />
          )}

          {/* Aviso de limite atingido (RN06) */}
          {atingiuLimitePlano && (
            <div className="bg-[#2D254E] text-white rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#D065D6] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold">
                    Limite mensal de {checagemPlano.limite ?? 10} pedidos atingido no Plano Free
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
              {/* Seletor entre pedidos ativos (Kanban) e arquivados dentro do Quadro Kanban */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex items-center gap-1 p-1 bg-[#F4F2F7] border border-[#E4DFEC] rounded-xl">
                  <button
                    type="button"
                    onClick={() => selecionarAba('pedidos', { visao: 'kanban' })}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      visaoPedidos === 'kanban'
                        ? 'bg-white text-[#2D254E] shadow-xs'
                        : 'text-[#728168] hover:text-[#2D254E]'
                    }`}
                  >
                    <FolderKanban className="w-3.5 h-3.5" />
                    Pedidos ativos ({pedidosAtivosCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => selecionarAba('pedidos', { visao: 'arquivados' })}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      visaoPedidos === 'arquivados'
                        ? 'bg-white text-[#2D254E] shadow-xs'
                        : 'text-[#728168] hover:text-[#2D254E]'
                    }`}
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Arquivados ({arquivadosCount})
                  </button>
                </div>
              </div>

              {visaoPedidos === 'kanban' && (
                <>
              {/* Banner discreto de novos pedidos aguardando triagem */}
              {pedidosNovosRecentes.length > 0 && (
                <div
                  role="status"
                  className="bg-white border border-[#E4DFEC] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 text-sm text-[#2D254E]">
                    <Sparkles className="w-4 h-4 text-[#D065D6] shrink-0" />
                    <p className="font-medium">
                      <span className="font-mono tabular-nums font-semibold">
                        {pedidosNovosRecentes.length}
                      </span>{' '}
                      {pedidosNovosRecentes.length === 1
                        ? 'novo pedido aguardando triagem'
                        : 'novos pedidos aguardando triagem'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFiltroStatus('Novo')}
                      className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Filtrar &apos;Novo&apos;
                    </button>
                    <button
                      type="button"
                      onClick={marcarNovosPedidosComoVistos}
                      className="px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Marcar como vistos
                    </button>
                  </div>
                </div>
              )}

              {/* Barra de filtros por busca, status e prazo */}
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
                    <option value="todos">Todas as 7 etapas do Kanban</option>
                    {STATUS_KANBAN_PRINCIPAIS.map((st) => (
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
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => selecionarAba('portfolio')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      Adicionar fotos ao portfólio
                    </button>
                    <Link
                      to={urlPublicaRelativa}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E4DFEC] text-[#2D254E] text-xs font-semibold hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0"
                    >
                      Abrir minha página pública
                    </Link>
                  </div>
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
                              const opcoesCard: StatusPedido[] = [
                                statusCard,
                                ...obterTransicoesManuais(statusCard),
                              ];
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
                                      <div className="flex items-center gap-1.5 min-w-0">
                                        <span className="font-mono font-medium text-[#2D254E] shrink-0">
                                          {ped.codigo}
                                        </span>
                                        {idsNovosRecentes.has(ped.id) && (
                                          <>
                                            <span aria-hidden="true">·</span>
                                            <span className="font-semibold text-[#D065D6] whitespace-nowrap">
                                              Novo pedido
                                            </span>
                                          </>
                                        )}
                                      </div>
                                      {diasVal !== null ? (
                                        <span className="font-mono text-[#D065D6] font-medium shrink-0">
                                          {diasVal}d validade
                                        </span>
                                      ) : (
                                        <span className="shrink-0">{ped.totalImagens} foto(s)</span>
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

                                  {/* Menu rápido de status no card: somente transições permitidas (RN04) */}
                                  <div className="pt-1 border-t border-[#E4DFEC]">
                                    <select
                                      aria-label={`Alterar status de ${ped.codigo}`}
                                      disabled={ehStatusTerminal(statusCard)}
                                      value={statusCard}
                                      onChange={(e) => {
                                        const destino = e.target.value as StatusPedido;
                                        void executarMudancaStatus(ped, destino);
                                      }}
                                      className="w-full px-2 py-1.5 text-[11px] font-medium bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6] cursor-pointer"
                                    >
                                      {opcoesCard.map((stOpt) => (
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

              {visaoPedidos === 'arquivados' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Recusados */}
              <section className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Recusados ({recusadosPedidos.length})
                  </h2>
                  <p className="text-xs text-[#728168] mt-1">
                    Orçamentos recusados manualmente (RN09). Estados finais nunca são reabertos (RN11).
                  </p>
                </div>

                {recusadosPedidos.length === 0 ? (
                  <p className="text-sm text-[#728168] py-4">
                    Nenhum pedido recusado.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {recusadosPedidos.map((ped) => {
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
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Cancelados (RN08 / RN11) */}
              <section className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Cancelados ({canceladosPedidos.length})
                  </h2>
                  <p className="text-xs text-[#728168] mt-1">
                    Pedidos cancelados com motivo registrado (RN08). Estados finais nunca são reabertos (RN11).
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
            </>
          )}

          {aba === 'portfolio' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                    Portfólio de peças
                  </h2>
                  <p className="text-sm text-[#728168]">
                    Adicione fotos, descrições e referências de prazo e preço para exibir na sua página pública{' '}
                    <span className="font-mono text-[#2D254E]">{urlPublicaRelativa}</span>.
                  </p>
                </div>
                <Link
                  to={urlPublicaRelativa}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E4DFEC] bg-white text-xs font-semibold text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Ver página pública
                </Link>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white border border-[#E4DFEC] rounded-2xl p-6">
                  <FormItemPortfolio
                    itemEmEdicao={itemPortfolioEditando}
                    categoriasSugeridas={perfilPublico.categorias || []}
                    categoriaPadrao={pubEspecialidade || perfilPublico.especialidade || 'Autoral'}
                    salvando={salvandoItem}
                    mensagemSucesso={portfolioMensagem}
                    erroExterno={portfolioErro}
                    aoCancelarEdicao={() => setItemPortfolioEditando(null)}
                    aoSalvar={handleSalvarItemPortfolio}
                  />
                </div>

                <div className="lg:col-span-7 bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-display text-lg font-semibold text-[#2D254E]">
                      Peças publicadas ({portfolio.length})
                    </h3>
                    <span className="text-xs text-[#728168]">
                      Visível para todos os clientes
                    </span>
                  </div>

                  {portfolio.length === 0 ? (
                    <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-8 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#2D254E]">
                        Nenhuma foto publicada no portfólio ainda
                      </p>
                      <p className="text-xs text-[#728168] max-w-md mx-auto">
                        Use o formulário ao lado para subir fotos das suas peças com título e descrição. Elas aparecem imediatamente na sua vitrine pública.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {portfolio.map((item) => (
                        <article
                          key={item.id}
                          className="border border-[#E4DFEC] bg-[#FAF9FC] rounded-xl overflow-hidden flex flex-col justify-between"
                        >
                          <div>
                            <div className="aspect-4/3 bg-[#F4F2F7] overflow-hidden">
                              <img
                                src={item.imagemBase64}
                                alt={item.titulo}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-4 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#728168]">
                                <span>{item.categoria}</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums">{item.tempoProducaoDias}d</span>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums text-[#2D254E] font-medium">
                                  {formatarMoedaBrl(item.precoReferencia)}
                                </span>
                              </div>
                              <h4 className="text-sm font-semibold text-[#2D254E]">
                                {item.titulo}
                              </h4>
                              {item.descricao && (
                                <p className="text-xs text-[#728168] line-clamp-2">
                                  {item.descricao}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="px-4 py-2.5 bg-white border-t border-[#E4DFEC] flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setPortfolioMensagem(null);
                                setPortfolioErro(null);
                                setItemPortfolioEditando(item);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Editar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoverItemPortfolio(item.id)}
                              aria-label={`Remover ${item.titulo}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#728168] hover:text-red-600 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              Remover
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {aba === 'painel' && (
            <div className="space-y-6">
              {/* Visão geral consolidada do ateliê (fora dos pedidos) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#728168]">Plano e capacidade do mês</p>
                  <p className="font-display text-lg font-semibold text-[#2D254E]">
                    Plano {planoInfo.nome}
                  </p>
                  <p className="text-xs font-mono tabular-nums text-[#728168]">
                    {textoContadorTopo}
                  </p>
                </div>
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#728168]">Vitrine e portfólio</p>
                  <p className="font-display text-lg font-semibold text-[#2D254E]">
                    <span className="font-mono tabular-nums">{portfolio.length}</span> peça(s) publicada(s)
                  </p>
                  <Link
                    to={urlPublicaRelativa}
                    className="inline-flex items-center gap-1 text-xs font-mono text-[#2D254E] hover:underline"
                  >
                    {urlPublicaRelativa}
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                </div>
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5 space-y-1">
                  <p className="text-xs text-[#728168]">Parâmetros de precificação</p>
                  <p className="font-display text-lg font-semibold font-mono tabular-nums text-[#2D254E]">
                    {formatarMoedaBrl(artesao.valorHoraPadrao ?? 20)}/h
                  </p>
                  <p className="text-xs text-[#728168] font-mono tabular-nums">
                    Margem padrão de {artesao.margemPadrao ?? 25}%
                  </p>
                </div>
              </div>

              {/* Sub-navegação do Painel */}
              <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-[#E4DFEC] rounded-xl w-fit max-w-full overflow-x-auto">
                <button
                  type="button"
                  onClick={() => selecionarAba('painel', { secao: 'minhaPagina' })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subAbaPainel === 'minhaPagina'
                      ? 'bg-[#2D254E] text-white'
                      : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Minha página
                </button>
                <button
                  type="button"
                  onClick={() => selecionarAba('painel', { secao: 'calculadora' })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subAbaPainel === 'calculadora'
                      ? 'bg-[#2D254E] text-white'
                      : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
                  }`}
                >
                  <Calculator className="w-3.5 h-3.5" />
                  Calculadora
                </button>
                <button
                  type="button"
                  onClick={() => selecionarAba('painel', { secao: 'relatorios' })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subAbaPainel === 'relatorios'
                      ? 'bg-[#2D254E] text-white'
                      : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Relatórios
                </button>
                <button
                  type="button"
                  onClick={() => selecionarAba('painel', { secao: 'configuracoes' })}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    subAbaPainel === 'configuracoes'
                      ? 'bg-[#2D254E] text-white'
                      : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                  Ajustes e LGPD
                </button>
              </div>

              {subAbaPainel === 'minhaPagina' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSalvarPerfilPublico}
                className="lg:col-span-6 bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4"
              >
                <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                  Dados da minha página pública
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
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-medium text-[#728168]">
                      Cor de destaque da página
                    </span>
                    {!ehPremium && (
                      <span className="text-[11px] text-[#728168] flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        Personalização no Plano Premium
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CORES_PALETA.map((c) => {
                      const bloqueadaNoFree = !ehPremium && c.hex !== '#2D254E';
                      const ativa = (!ehPremium ? '#2D254E' : pubCor) === c.hex;
                      return (
                        <button
                          key={c.hex}
                          type="button"
                          disabled={bloqueadaNoFree}
                          onClick={() => {
                            if (ehPremium) setPubCor(c.hex);
                          }}
                          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs ${
                            ativa
                              ? 'border-[#2D254E] bg-[#F4F2F7] font-semibold'
                              : 'border-[#E4DFEC]'
                          } ${bloqueadaNoFree ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full"
                            style={{ backgroundColor: c.hex }}
                          />
                          {c.nome}
                        </button>
                      );
                    })}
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
                  {pubSalvando ? 'Salvando...' : 'Salvar página pública'}
                </button>
              </form>

              <div className="lg:col-span-6 bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-semibold text-[#2D254E]">
                      Portfólio público ({portfolio.length})
                    </h3>
                    <p className="text-xs text-[#728168] mt-0.5">
                      Adicione fotos, descrições e valores de referência das suas peças.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selecionarAba('portfolio')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {portfolio.length === 0 ? 'Adicionar primeira peça' : 'Gerenciar portfólio'}
                  </button>
                </div>

                {portfolio.length === 0 ? (
                  <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-6 text-center space-y-2">
                    <p className="text-sm font-medium text-[#2D254E]">
                      Nenhuma peça cadastrada ainda.
                    </p>
                    <p className="text-xs text-[#728168]">
                      Clique em &ldquo;Adicionar primeira peça&rdquo; para publicar fotos e descrições na sua vitrine.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-[#E4DFEC]">
                    {portfolio.slice(0, 6).map((item) => (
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
                          onClick={() => {
                            setItemPortfolioEditando(item);
                            selecionarAba('portfolio');
                          }}
                          className="text-xs font-medium text-[#2D254E] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Editar
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
              )}

              {subAbaPainel === 'calculadora' && (
                <div className="space-y-4">
                  <div>
                    <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                      Simulador de precificação
                    </h2>
                    <p className="text-sm text-[#728168]">
                      Iniciado com seus valores padrão de hora e margem. Para salvar preço em um pedido, abra o pedido no Quadro Kanban.
                    </p>
                  </div>
                  <CalculadoraOrcamento
                    valorHoraInicial={artesao.valorHoraPadrao ?? 20}
                    margemInicial={artesao.margemPadrao ?? 25}
                    mostrarModelosMateriais
                    ehPremium={ehPremium}
                    modelosMateriais={modelosMateriais}
                    onSalvarModeloMaterial={handleSalvarModeloMaterial}
                    onExcluirModeloMaterial={handleExcluirModeloMaterial}
                  />
                </div>
              )}

              {subAbaPainel === 'relatorios' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                  Relatórios mensais ({mesAtualBahia})
                </h2>
                <p className="text-sm text-[#728168]">
                  Acompanhamento de pedidos por etapa, volume financeiro aprovado e taxa de aprovação.
                </p>
              </div>

              {!ehPremium ? (
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-8 space-y-4 max-w-xl">
                  <div className="flex items-center gap-2.5 text-[#2D254E]">
                    <Lock className="w-5 h-5 text-[#D065D6]" />
                    <h3 className="font-display text-lg font-semibold">
                      Relatórios disponíveis no Plano Premium
                    </h3>
                  </div>
                  <p className="text-sm text-[#728168] leading-relaxed">
                    No Plano Premium ({formatarMoedaBrl(PRECO_PREMIUM_MENSAL)}/mês), você desbloqueia a visão
                    consolidada de pedidos por status no mês, valor total aprovado e taxa de aprovação, além de pedidos ilimitados e modelos de materiais.
                  </p>
                  <button
                    type="button"
                    onClick={() => setModalPremiumAberto(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Migrar para o Premium
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5">
                      <p className="text-xs text-[#728168]">Pedidos no mês</p>
                      <p className="font-display text-3xl font-semibold font-mono tabular-nums text-[#2D254E] mt-1">
                        {relatorioMes.totalPedidosMes}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5">
                      <p className="text-xs text-[#728168]">Valor total aprovado no mês</p>
                      <p className="font-display text-3xl font-semibold font-mono tabular-nums text-[#2D254E] mt-1">
                        {formatarMoedaBrl(relatorioMes.valorTotalAprovado)}
                      </p>
                    </div>
                    <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5">
                      <p className="text-xs text-[#728168]">Taxa de aprovação no mês</p>
                      <p className="font-display text-3xl font-semibold font-mono tabular-nums text-[#2D254E] mt-1">
                        {relatorioMes.taxaAprovacao}%
                      </p>
                      <p className="text-[11px] text-[#728168] mt-1">
                        {relatorioMes.totalAprovadosOuMais} aprovado(s) · {relatorioMes.totalRecusados} recusado(s)
                      </p>
                    </div>
                  </div>

                  <div className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-4">
                    <h3 className="font-display text-lg font-semibold text-[#2D254E]">
                      Pedidos por status em {mesAtualBahia}
                    </h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                      {TODOS_STATUS.map((st) => (
                        <div
                          key={st}
                          className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-3.5"
                        >
                          <p className="text-xs text-[#728168] truncate">{st}</p>
                          <p className="font-mono text-xl font-semibold text-[#2D254E] mt-1 tabular-nums">
                            {relatorioMes.contagemPorStatus[st] ?? 0}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
              )}

              {subAbaPainel === 'configuracoes' && (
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
                {/* Expurgo LGPD (RT-EXPURGO) */}
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-6 space-y-3">
                  <h2 className="font-display text-xl font-semibold text-[#2D254E]">
                    Conformidade e expurgo LGPD (RT-EXPURGO)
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
            </div>
          )}
        </main>
      </div>
      </div>

      {pedidoSelecionado && (
        <ModalDetalhePedido
          uid={user.uid}
          artesao={artesao}
          pedido={pedidoSelecionado}
          clonandoPedido={clonandoId === pedidoSelecionado.id}
          erroClonagem={erroClonagem}
          aoClonarPedido={handleClonarPedido}
          modelosMateriais={modelosMateriais}
          onSalvarModeloMaterial={handleSalvarModeloMaterial}
          onExcluirModeloMaterial={handleExcluirModeloMaterial}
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
              No Plano Premium ({formatarMoedaBrl(PRECO_PREMIUM_MENSAL)}/mês) você recebe pedidos ilimitados por mês,
              personalização de cor da página pública, modelos de materiais na calculadora e relatórios mensais — sem comissão sobre vendas (RN05).
            </p>
            <div className="bg-[#FAF9FC] border border-[#E4DFEC] rounded-xl p-4 text-xs text-[#2D254E] space-y-1.5">
              <p className="font-semibold">Seu uso atual em {mesAtualBahia}:</p>
              <p>
                {usoExibido} de {checagemPlano.limite ?? 10} pedidos registrados no Plano Free.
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
