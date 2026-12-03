import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { CheckCircle2, ImagePlus, Lock, Pencil, Plus, Trash2, X } from 'lucide-react';
import { FormItemPortfolio, type ItemPortfolioPayload } from '../components/FormItemPortfolio';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';
import { db, OperationType, registrarErroFirestore } from '../lib/firebase';
import { comprimirImagemNoNavegador, formatarTamanhoBytes } from '../lib/imagens';
import {
  MAX_IMAGENS_POR_PEDIDO,
  MENSAGEM_LIMITE_PUBLICO,
  TIPOS_CONTATO_CLIENTE,
  formatarMoedaBrl,
  normalizarPlano,
  obterMesReferenciaBahia,
  resolverDisponibilidadeMensal,
  validarConsentimentoLgpd,
  validarContatoCliente,
  validarListaImagensPedido,
  validarSlug,
  type ImagemAnexadaPayload,
  type TipoContatoCliente,
} from '../lib/regras';
import type { ItemPortfolioDoc, PerfilPublicoDoc } from '../lib/tipos';
import vasePortfolioImg from '../assets/images/portfolio_ceramic_vase_1795566420798.jpg';
import leatherPortfolioImg from '../assets/images/portfolio_leather_bag_1795566421523.jpg';
import embroideryPortfolioImg from '../assets/images/portfolio_botanical_embroidery_1795566422452.jpg';

type PerfilPublicoView = Omit<PerfilPublicoDoc, 'criadoEm' | 'atualizadoEm'>;
type ItemPortfolioView = Omit<ItemPortfolioDoc, 'criadoEm' | 'atualizadoEm'>;

const PERFIL_EXEMPLO: PerfilPublicoView = {
  uid: 'exemplo-atelie',
  slug: 'exemplo-atelie',
  nomeAtelie: 'Ateliê Barro & Linha',
  especialidade: 'Cerâmica autoral, couro e bordado botânico',
  cidadeUf: 'Salvador, BA',
  bio: 'Produzimos peças únicas em pequenas fornadas e costura manual sob medida. Cada encomenda começa com conversa sobre medidas, paleta de esmaltes e prazo de secagem natural.',
  prazoMedioDias: 15,
  aceitandoPedidos: true,
  ativo: true,
  corDestaque: '#2D254E',
  categorias: ['Cerâmica autoral', 'Couro & selaria', 'Bordado livre', 'Presentes sob medida'],
};

const PORTFOLIO_EXEMPLO: ItemPortfolioView[] = [
  {
    id: 'ex-1',
    uid: 'exemplo-atelie',
    titulo: 'Vaso em grés esmaltado',
    categoria: 'Cerâmica autoral',
    descricao: 'Queima de alta temperatura com esmalte mineral em tons de ameixa e sálvia.',
    tempoProducaoDias: 14,
    precoReferencia: 340,
    imagemBase64: vasePortfolioImg,
    ordem: 0,
  },
  {
    id: 'ex-2',
    uid: 'exemplo-atelie',
    titulo: 'Bolsa tiracolo em couro legítimo',
    categoria: 'Couro & selaria',
    descricao: 'Costura manual encerada e fivelas em latão maciço.',
    tempoProducaoDias: 18,
    precoReferencia: 680,
    imagemBase64: leatherPortfolioImg,
    ordem: 1,
  },
  {
    id: 'ex-3',
    uid: 'exemplo-atelie',
    titulo: 'Bastidor botânico em linho',
    categoria: 'Bordado livre',
    descricao: 'Composição floral bordada à mão com fios de algodão e linho.',
    tempoProducaoDias: 10,
    precoReferencia: 260,
    imagemBase64: embroideryPortfolioImg,
    ordem: 2,
  },
];

interface PaginaPublicaArtesaoProps {
  slugOverride?: string;
  modoFormulario?: boolean;
}

export function PaginaPublicaArtesao({
  slugOverride,
  modoFormulario = false,
}: PaginaPublicaArtesaoProps = {}) {
  const { slug: slugParam = '' } = useParams<{ slug: string }>();
  const slug = slugOverride ?? slugParam;
  const { authPronto, user, emailVerificado } = useAuth();

  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [ehExemplo, setEhExemplo] = useState(false);
  const [perfil, setPerfil] = useState<PerfilPublicoView | null>(null);
  const [portfolio, setPortfolio] = useState<ItemPortfolioView[]>([]);
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas');
  const [itemLightbox, setItemLightbox] = useState<ItemPortfolioView | null>(null);
  const [modalPortfolioAberto, setModalPortfolioAberto] = useState(false);
  const [itemPortfolioEditando, setItemPortfolioEditando] = useState<ItemPortfolioView | null>(null);
  const [salvandoPortfolio, setSalvandoPortfolio] = useState(false);
  const [erroPortfolioOwner, setErroPortfolioOwner] = useState<string | null>(null);

  // Formulário de pedido sem conta
  const [clienteNome, setClienteNome] = useState('');
  const [contatoTipo, setContatoTipo] = useState<TipoContatoCliente>('telefone');
  const [contatoValor, setContatoValor] = useState('');
  const [categoria, setCategoria] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [cor, setCor] = useState('');
  const [tamanho, setTamanho] = useState('');
  const [prazoDesejadoTexto, setPrazoDesejadoTexto] = useState('');
  const [consentimentoLgpd, setConsentimentoLgpd] = useState(false);
  const [imagens, setImagens] = useState<ImagemAnexadaPayload[]>([]);
  const [comprimindo, setComprimindo] = useState(false);
  const [erroImagem, setErroImagem] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errosCampos, setErrosCampos] = useState<Record<string, string>>({});
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [pedidoCriadoCodigo, setPedidoCriadoCodigo] = useState<string | null>(null);
  const secaoPedidoRef = useRef<HTMLElement | null>(null);
  const erroBotaoRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (modoFormulario) return;
    document.title = perfil
      ? `${perfil.nomeAtelie} — Encomendei`
      : 'Página pública — Encomendei';
  }, [perfil, modoFormulario]);

  useEffect(() => {
    if (!authPronto) return;

    let ativo = true;
    const slugLimpo = slug.trim().toLowerCase();

    const aplicarExemplo = () => {
      if (!ativo) return;
      setPerfil(PERFIL_EXEMPLO);
      setPortfolio(PORTFOLIO_EXEMPLO);
      setCategoria(PERFIL_EXEMPLO.categorias[0]);
      setEhExemplo(true);
    };

    const carregar = async () => {
      setCarregando(true);
      setErroCarga(null);
      setEhExemplo(false);
      setPedidoCriadoCodigo(null);

      const checkSlug = validarSlug(slugLimpo);
      if (!checkSlug.valido) {
        if (ativo) {
          setErroCarga(checkSlug.erro || 'Endereço de ateliê inválido.');
          setPerfil(null);
          setCarregando(false);
        }
        return;
      }

      try {
        const slugSnap = await getDoc(doc(db, 'slugs', slugLimpo));
        if (!slugSnap.exists()) {
          if (slugLimpo === 'exemplo-atelie') {
            aplicarExemplo();
          } else if (ativo) {
            setErroCarga('Ateliê não encontrado.');
            setPerfil(null);
          }
          return;
        }

        const uid = String(slugSnap.data()?.uid || '');
        if (!uid || !/^[a-zA-Z0-9_-]+$/.test(uid)) {
          if (ativo) {
            setErroCarga('Ateliê não encontrado.');
            setPerfil(null);
          }
          return;
        }

        let perfilSnap;
        try {
          perfilSnap = await getDoc(doc(db, 'perfisPublicos', uid));
        } catch (err) {
          const info = registrarErroFirestore(err, OperationType.GET, `perfisPublicos/${uid}`);
          if (
            info.error.includes('permission-denied') ||
            info.error.includes('Missing or insufficient permissions')
          ) {
            if (ativo) {
              setErroCarga('Esta página pública está temporariamente pausada pelo ateliê.');
              setPerfil(null);
            }
            return;
          }
          throw err;
        }

        if (!perfilSnap.exists()) {
          if (slugLimpo === 'exemplo-atelie') {
            aplicarExemplo();
          } else if (ativo) {
            setErroCarga('Perfil público não encontrado.');
            setPerfil(null);
          }
          return;
        }

        const p = perfilSnap.data() as PerfilPublicoDoc;
        const perfilCarregado: PerfilPublicoView = {
          uid: p.uid,
          slug: p.slug,
          nomeAtelie: p.nomeAtelie,
          especialidade: p.especialidade,
          cidadeUf: p.cidadeUf || '',
          bio: p.bio || '',
          fotoBase64: p.fotoBase64 || '',
          prazoMedioDias: p.prazoMedioDias,
          aceitandoPedidos: Boolean(p.aceitandoPedidos),
          ativo: Boolean(p.ativo),
          plano: normalizarPlano(p.plano),
          mesContagem: p.mesContagem || '',
          pedidosNoMes: typeof p.pedidosNoMes === 'number' ? p.pedidosNoMes : 0,
          corDestaque: p.corDestaque || '#2D254E',
          categorias: Array.isArray(p.categorias) ? p.categorias : [],
        };

        const portfolioSnap = await getDocs(
          query(collection(db, 'perfisPublicos', uid, 'portfolio'), where('uid', '==', uid))
        );
        const itensPortfolio: ItemPortfolioView[] = portfolioSnap.docs
          .map((docSnap) => {
            const item = docSnap.data() as Omit<ItemPortfolioDoc, 'id'>;
            return {
              id: docSnap.id,
              uid: item.uid,
              titulo: item.titulo,
              categoria: item.categoria,
              descricao: item.descricao || '',
              tempoProducaoDias: item.tempoProducaoDias,
              precoReferencia: item.precoReferencia,
              imagemBase64: item.imagemBase64,
              ordem: item.ordem ?? 0,
            };
          })
          .sort((a, b) => a.ordem - b.ordem);

        if (ativo) {
          setPerfil(perfilCarregado);
          setPortfolio(itensPortfolio);
          setCategoria(
            perfilCarregado.categorias?.[0] || perfilCarregado.especialidade || 'Sob medida'
          );
        }
      } catch (err) {
        registrarErroFirestore(err, OperationType.GET, `slugs/${slugLimpo}`);
        if (slugLimpo === 'exemplo-atelie') {
          aplicarExemplo();
        } else if (ativo) {
          setErroCarga('Não foi possível carregar os dados deste ateliê.');
          setPerfil(null);
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    };

    void carregar();
    return () => {
      ativo = false;
    };
  }, [slug, authPronto]);

  const handleSelecionarImagens = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const espacoRestante = MAX_IMAGENS_POR_PEDIDO - imagens.length;
    if (espacoRestante <= 0) {
      setErroImagem(`Limite máximo de ${MAX_IMAGENS_POR_PEDIDO} imagens por pedido.`);
      return;
    }

    setComprimindo(true);
    setErroImagem(null);
    setErroEnvio(null);
    try {
      const selecionados = files.slice(0, espacoRestante);
      const comprimidos: ImagemAnexadaPayload[] = [];
      for (const file of selecionados) {
        const comprimida = await comprimirImagemNoNavegador(file, 1280, 0.7);
        comprimidos.push(comprimida);
      }
      setImagens((prev) => [...prev, ...comprimidos]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao processar imagem.';
      setErroImagem(msg);
      setErroEnvio(msg);
    } finally {
      setComprimindo(false);
    }
  };

  const removerImagem = (index: number) => {
    setErroImagem(null);
    setImagens((prev) => prev.filter((_, i) => i !== index));
  };

  const rolarParaErro = () => {
    window.requestAnimationFrame(() => {
      const primeiroInvalido = secaoPedidoRef.current?.querySelector('[data-campo-invalido="true"]');
      if (primeiroInvalido instanceof HTMLElement) {
        primeiroInvalido.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (
          primeiroInvalido instanceof HTMLInputElement ||
          primeiroInvalido instanceof HTMLTextAreaElement ||
          primeiroInvalido instanceof HTMLSelectElement
        ) {
          primeiroInvalido.focus({ preventScroll: true });
        }
        return;
      }
      erroBotaoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  };

  const handleEnviarPedido = async (e: FormEvent) => {
    e.preventDefault();
    if (!perfil || enviando || comprimindo) return;
    setErrosCampos({});
    setErroEnvio(null);

    if (ehExemplo) {
      setErroEnvio(
        'Esta é uma página demonstrativa. Crie sua conta ou selecione um ateliê publicado para enviar um pedido real.'
      );
      rolarParaErro();
      return;
    }

    const clienteNomeLimpo = clienteNome.trim().slice(0, 100);
    const validacaoContato = validarContatoCliente(contatoTipo, contatoValor);
    const categoriaLimpa = categoria.trim().slice(0, 60);
    const tituloLimpo = titulo.trim().slice(0, 120);
    const descricaoLimpa = descricao.trim().slice(0, 2000);
    const corLimpa = cor.trim().slice(0, 60);
    const tamanhoLimpo = tamanho.trim().slice(0, 100);
    const prazoDesejadoLimpo = prazoDesejadoTexto.trim().slice(0, 80);

    const camposInvalidos: Record<string, string> = {};
    if (clienteNomeLimpo.length < 2) {
      camposInvalidos.clienteNome = 'Informe seu nome completo (mínimo 2 caracteres).';
    }
    if (!validacaoContato.valido) {
      camposInvalidos.contatoValor = validacaoContato.erro || 'Informe um contato válido.';
    }
    if (categoriaLimpa.length < 2) {
      camposInvalidos.categoria = 'Selecione ou informe a categoria da peça.';
    }
    if (tituloLimpo.length < 3) {
      camposInvalidos.titulo = 'Informe o produto desejado (mínimo 3 caracteres).';
    }
    if (descricaoLimpa.length < 10) {
      camposInvalidos.descricao = 'Descreva os detalhes da encomenda (mínimo 10 caracteres).';
    }
    if (corLimpa.length < 2) {
      camposInvalidos.cor = 'Informe a cor ou acabamento desejado.';
    }
    if (tamanhoLimpo.length < 1) {
      camposInvalidos.tamanho = 'Informe o tamanho ou medidas desejadas.';
    }
    if (prazoDesejadoLimpo.length < 1) {
      camposInvalidos.prazoDesejadoTexto = 'Informe o prazo desejado para o pedido.';
    }
    if (!validarConsentimentoLgpd(consentimentoLgpd)) {
      camposInvalidos.consentimentoLgpd = 'É obrigatório concordar com o uso dos dados (LGPD).';
    }

    const validacaoImagens = validarListaImagensPedido(imagens);
    if (!validacaoImagens.valido) {
      camposInvalidos.imagens = validacaoImagens.erro || 'Imagens inválidas.';
    }

    if (Object.keys(camposInvalidos).length > 0) {
      setErrosCampos(camposInvalidos);
      setErroEnvio(
        camposInvalidos.imagens ||
          'Preencha todos os campos obrigatórios destacados em vermelho antes de enviar.'
      );
      rolarParaErro();
      return;
    }

    setEnviando(true);
    try {
      const perfilAtualSnap = await getDoc(doc(db, 'perfisPublicos', perfil.uid));
      if (!perfilAtualSnap.exists()) {
        setErroEnvio('Ateliê não encontrado.');
        return;
      }
      const perfilAtual = perfilAtualSnap.data() as PerfilPublicoDoc;
      if (perfilAtual.ativo === false) {
        setErroEnvio('Este ateliê está com a página pública pausada no momento.');
        return;
      }

      const mesAtualBahia = obterMesReferenciaBahia();
      const usoAtualMes =
        perfilAtual.mesContagem === mesAtualBahia && typeof perfilAtual.pedidosNoMes === 'number'
          ? perfilAtual.pedidosNoMes
          : 0;
      const disponibilidade = resolverDisponibilidadeMensal({
        plano: perfilAtual.plano,
        usoNoMes: usoAtualMes,
        aceitandoPedidos: perfilAtual.aceitandoPedidos,
        mesArmazenado: perfilAtual.mesContagem,
        mesAtual: mesAtualBahia,
      });

      if (!disponibilidade.permitido) {
        setPerfil((prev) =>
          prev
            ? {
                ...prev,
                aceitandoPedidos: perfilAtual.aceitandoPedidos,
                mesContagem: mesAtualBahia,
                pedidosNoMes: usoAtualMes,
              }
            : prev
        );
        setErroEnvio(MENSAGEM_LIMITE_PUBLICO);
        return;
      }

      const mesRef = mesAtualBahia.replace('-', '');
      const sufixoCodigo = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
      const codigoPedido = `PED-${mesRef}-${sufixoCodigo}`;

      const pedidoRef = doc(collection(db, 'artesaos', perfil.uid, 'pedidos'));
      const historicoRef = doc(collection(db, 'artesaos', perfil.uid, 'pedidos', pedidoRef.id, 'historico'));
      const batch = writeBatch(db);

      batch.set(pedidoRef, {
        uidArtesao: perfil.uid,
        codigo: codigoPedido,
        clienteNome: clienteNomeLimpo,
        contatoTipo,
        contatoValor: validacaoContato.valorLimpo,
        categoria: categoriaLimpa,
        titulo: tituloLimpo,
        descricao: descricaoLimpa,
        cor: corLimpa,
        tamanho: tamanhoLimpo,
        medidas: tamanhoLimpo,
        orcamentoClienteDesejado: null,
        prazoDesejadoTexto: prazoDesejadoLimpo,
        status: 'Novo',
        consentimentoLgpd: true,
        consentimentoEm: serverTimestamp(),
        consentimentoVersao: '1.0',
        prazoEstimadoDias: null,
        dataEntregaPrevista: null,
        orcamentoEnviadoEm: null,
        notasInternas: '',
        orcamentoAtual: null,
        totalImagens: validacaoImagens.itens.length,
        criadoEm: serverTimestamp(),
        atualizadoEm: serverTimestamp(),
        encerradoEm: null,
      });

      batch.set(historicoRef, {
        tipo: 'criacao',
        descricao: 'Pedido enviado pelo cliente com consentimento LGPD (versão 1.0).',
        autor: 'cliente',
        criadoEm: serverTimestamp(),
      });

      for (const img of validacaoImagens.itens) {
        const imgRef = doc(collection(db, 'artesaos', perfil.uid, 'pedidos', pedidoRef.id, 'imagens'));
        batch.set(imgRef, {
          nome: img.nome,
          mimeType: img.mimeType,
          tamanhoBytes: img.tamanhoBytes,
          dataBase64: img.dataBase64,
          criadoEm: serverTimestamp(),
        });
      }

      const precisaReabrirMes =
        perfilAtual.aceitandoPedidos === false && perfilAtual.mesContagem !== mesAtualBahia;
      const atualizacaoPerfil: Record<string, unknown> = {
        mesContagem: mesAtualBahia,
        pedidosNoMes: usoAtualMes + 1,
        ultimoPedidoId: pedidoRef.id,
        atualizadoEm: serverTimestamp(),
      };
      if (precisaReabrirMes) {
        atualizacaoPerfil.aceitandoPedidos = true;
      }

      batch.update(doc(db, 'perfisPublicos', perfil.uid), atualizacaoPerfil);

      await batch.commit();

      setPerfil((prev) =>
        prev
          ? {
              ...prev,
              aceitandoPedidos: precisaReabrirMes ? true : prev.aceitandoPedidos,
              mesContagem: mesAtualBahia,
              pedidosNoMes: usoAtualMes + 1,
            }
          : prev
      );
      setPedidoCriadoCodigo(codigoPedido);
      setClienteNome('');
      setContatoValor('');
      setTitulo('');
      setDescricao('');
      setCor('');
      setTamanho('');
      setPrazoDesejadoTexto('');
      setConsentimentoLgpd(false);
      setImagens([]);
      setErroImagem(null);
      window.requestAnimationFrame(() => {
        secaoPedidoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } catch (err) {
      const info = registrarErroFirestore(err, OperationType.CREATE, `artesaos/${perfil.uid}/pedidos`);
      if (
        info.error.includes('permission-denied') ||
        info.error.includes('Missing or insufficient permissions')
      ) {
        setErroEnvio(
          'Não foi possível registrar o pedido no momento. Verifique se todos os campos obrigatórios, a foto anexada e o consentimento LGPD estão válidos.'
        );
      } else if (info.error.includes('offline') || info.error.includes('unavailable')) {
        setErroEnvio('Sem conexão com o banco de dados no momento. Tente novamente em instantes.');
      } else {
        setErroEnvio('Não foi possível registrar o pedido agora. Tente novamente em instantes.');
      }
      rolarParaErro();
    } finally {
      setEnviando(false);
    }
  };

  const mesAtualBahia = obterMesReferenciaBahia();
  const usoPublicoMes =
    perfil && perfil.mesContagem === mesAtualBahia && typeof perfil.pedidosNoMes === 'number'
      ? perfil.pedidosNoMes
      : 0;
  const disponibilidadePublica = resolverDisponibilidadeMensal({
    plano: perfil?.plano,
    usoNoMes: usoPublicoMes,
    aceitandoPedidos: perfil?.aceitandoPedidos,
    mesArmazenado: perfil?.mesContagem,
    mesAtual: mesAtualBahia,
  });
  const podeReceberPedidos = Boolean(perfil) && disponibilidadePublica.permitido;

  const categoriasDisponiveis = Array.from(
    new Set(portfolio.map((item) => item.categoria).filter(Boolean))
  );
  const portfolioFiltrado =
    categoriaFiltro === 'todas'
      ? portfolio
      : portfolio.filter((item) => item.categoria === categoriaFiltro);

  const ehDono = Boolean(
    !ehExemplo && user && emailVerificado && perfil && perfil.uid === user.uid
  );

  const abrirNovoItemPortfolio = () => {
    setItemPortfolioEditando(null);
    setErroPortfolioOwner(null);
    setModalPortfolioAberto(true);
  };

  const abrirEditarItemPortfolio = (item: ItemPortfolioView) => {
    setItemPortfolioEditando(item);
    setErroPortfolioOwner(null);
    setModalPortfolioAberto(true);
  };

  const handleSalvarItemPortfolioPublico = async (payload: ItemPortfolioPayload) => {
    if (!perfil || !user || !ehDono) return;
    setSalvandoPortfolio(true);
    setErroPortfolioOwner(null);
    try {
      if (itemPortfolioEditando) {
        await updateDoc(
          doc(db, 'perfisPublicos', perfil.uid, 'portfolio', itemPortfolioEditando.id),
          {
            titulo: payload.titulo,
            categoria: payload.categoria,
            descricao: payload.descricao,
            tempoProducaoDias: payload.tempoProducaoDias,
            precoReferencia: payload.precoReferencia,
            imagemBase64: payload.imagemBase64,
            ordem: itemPortfolioEditando.ordem,
            atualizadoEm: serverTimestamp(),
          }
        );
        setPortfolio((prev) =>
          prev.map((it) =>
            it.id === itemPortfolioEditando.id
              ? {
                  ...it,
                  titulo: payload.titulo,
                  categoria: payload.categoria,
                  descricao: payload.descricao,
                  tempoProducaoDias: payload.tempoProducaoDias,
                  precoReferencia: payload.precoReferencia,
                  imagemBase64: payload.imagemBase64,
                }
              : it
          )
        );
      } else {
        const novaOrdem = Math.min(500, portfolio.length);
        const novoDoc = await addDoc(collection(db, 'perfisPublicos', perfil.uid, 'portfolio'), {
          uid: perfil.uid,
          titulo: payload.titulo,
          categoria: payload.categoria,
          descricao: payload.descricao,
          tempoProducaoDias: payload.tempoProducaoDias,
          precoReferencia: payload.precoReferencia,
          imagemBase64: payload.imagemBase64,
          ordem: novaOrdem,
          criadoEm: serverTimestamp(),
          atualizadoEm: serverTimestamp(),
        });
        setPortfolio((prev) =>
          [
            ...prev,
            {
              id: novoDoc.id,
              uid: perfil.uid,
              titulo: payload.titulo,
              categoria: payload.categoria,
              descricao: payload.descricao,
              tempoProducaoDias: payload.tempoProducaoDias,
              precoReferencia: payload.precoReferencia,
              imagemBase64: payload.imagemBase64,
              ordem: novaOrdem,
            },
          ].sort((a, b) => a.ordem - b.ordem)
        );
      }
      setModalPortfolioAberto(false);
      setItemPortfolioEditando(null);
    } catch (err) {
      registrarErroFirestore(err, OperationType.WRITE, `perfisPublicos/${perfil.uid}/portfolio`);
      setErroPortfolioOwner('Não foi possível salvar a peça no portfólio agora.');
    } finally {
      setSalvandoPortfolio(false);
    }
  };

  const handleExcluirItemPortfolioPublico = async (itemId: string) => {
    if (!perfil || !user || !ehDono) return;
    setErroPortfolioOwner(null);
    try {
      await deleteDoc(doc(db, 'perfisPublicos', perfil.uid, 'portfolio', itemId));
      setPortfolio((prev) => prev.filter((it) => it.id !== itemId));
      if (itemLightbox?.id === itemId) {
        setItemLightbox(null);
      }
    } catch (err) {
      registrarErroFirestore(
        err,
        OperationType.DELETE,
        `perfisPublicos/${perfil.uid}/portfolio/${itemId}`
      );
      setErroPortfolioOwner('Não foi possível remover a peça agora.');
    }
  };

  const contatoSelecionadoConfig =
    TIPOS_CONTATO_CLIENTE.find((t) => t.id === contatoTipo) || TIPOS_CONTATO_CLIENTE[0];

  return (
    <div className={modoFormulario ? 'text-[#2D254E]' : 'min-h-screen bg-[#FAF9FC] text-[#2D254E]'}>
      {!modoFormulario && <Navbar />}

      {carregando ? (
        <main className="max-w-6xl mx-auto px-6 py-16">
          <div className="h-48 bg-white border border-[#E4DFEC] rounded-2xl" />
        </main>
      ) : erroCarga || !perfil ? (
        <main className="max-w-2xl mx-auto px-6 py-20 text-center space-y-4">
          <h1 className="font-display text-3xl font-semibold text-[#2D254E]">
            Ateliê não encontrado
          </h1>
          <p className="text-sm text-[#728168]">
            {erroCarga || 'Verifique o endereço digitado e tente novamente.'}
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-medium"
          >
            Voltar ao início
          </Link>
        </main>
      ) : (
        <main className="max-w-6xl mx-auto px-6 py-10 space-y-12">
          {ehExemplo && (
            <div className="bg-[#2D254E] text-white rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-sm">
              <span>
                Página demonstrativa do Encomendei: explore como seus clientes visualizam seu portfólio e o formulário LGPD.
              </span>
              <Link
                to="/entrar"
                className="px-3.5 py-1.5 rounded-lg bg-[#94D665] text-[#2D254E] font-semibold text-xs whitespace-nowrap"
              >
                Criar minha página real
              </Link>
            </div>
          )}

          {!ehExemplo && !perfil.ativo && (
            <div className="bg-[#F4F2F7] border border-[#E4DFEC] text-[#2D254E] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-sm">
              <span>
                Pré-visualização do proprietário: esta página pública está oculta para visitantes no momento.
              </span>
              <Link
                to="/painel"
                className="px-3.5 py-1.5 rounded-lg bg-[#2D254E] text-white font-semibold text-xs whitespace-nowrap"
              >
                Voltar ao painel
              </Link>
            </div>
          )}

          {/* Cabeçalho público do artesão */}
          <section className="bg-white border border-[#E4DFEC] rounded-2xl p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5 max-w-2xl">
              {perfil.fotoBase64 ? (
                <img
                  src={perfil.fotoBase64}
                  alt={perfil.nomeAtelie}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-2xl object-cover border border-[#E4DFEC] shrink-0"
                />
              ) : (
                <div
                  className="w-20 h-20 rounded-2xl flex items-center justify-center font-display text-2xl font-semibold text-white shrink-0"
                  style={{ backgroundColor: perfil.corDestaque || '#2D254E' }}
                  aria-hidden="true"
                >
                  {perfil.nomeAtelie.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168]">
                  <span>{perfil.especialidade}</span>
                  {perfil.cidadeUf && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{perfil.cidadeUf}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Prazo médio de {perfil.prazoMedioDias} dias
                  </span>
                </div>
                <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#2D254E]">
                  {perfil.nomeAtelie}
                </h1>
                {perfil.bio && (
                  <p className="text-sm sm:text-base text-[#728168] leading-relaxed">
                    {perfil.bio}
                  </p>
                )}
              </div>
            </div>

            <div className="shrink-0 flex flex-col items-start lg:items-end gap-3">
              <div
                className={`px-4 py-2 rounded-lg text-xs font-semibold border ${
                  podeReceberPedidos
                    ? 'bg-[#94D665]/25 border-[#94D665] text-[#2D254E]'
                    : 'bg-[#F4F2F7] border-[#E4DFEC] text-[#728168]'
                }`}
              >
                {podeReceberPedidos ? (
                  'Agenda aberta para novas encomendas'
                ) : (
                  MENSAGEM_LIMITE_PUBLICO
                )}
              </div>
              {modoFormulario ? (
                <Link
                  to={`/a/${perfil.slug}`}
                  className="px-4 py-2 rounded-lg border border-[#E4DFEC] bg-white text-xs font-semibold text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap"
                >
                  Ver portfólio completo do ateliê
                </Link>
              ) : (
                podeReceberPedidos && (
                  <a
                    href="#solicitar-pedido"
                    className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white transition-colors"
                    style={{ backgroundColor: perfil.corDestaque || '#2D254E' }}
                  >
                    Pedir orçamento
                  </a>
                )
              )}
            </div>
          </section>

          {/* Portfólio */}
          {!modoFormulario && (
            <section className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                Portfólio de peças
              </h2>
              <div className="flex flex-wrap items-center gap-3">
                {categoriasDisponiveis.length > 1 && (
                  <div className="flex items-center gap-1 p-1 bg-[#F4F2F7] rounded-lg overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => setCategoriaFiltro('todas')}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                        categoriaFiltro === 'todas'
                          ? 'bg-white text-[#2D254E] shadow-xs'
                          : 'text-[#728168]'
                      }`}
                    >
                      Todas
                    </button>
                    {categoriasDisponiveis.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCategoriaFiltro(cat)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                          categoriaFiltro === cat
                            ? 'bg-white text-[#2D254E] shadow-xs'
                            : 'text-[#728168]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                )}
                {ehDono && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={abrirNovoItemPortfolio}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Adicionar ao portfólio
                    </button>
                    <Link
                      to="/painel?aba=portfolio"
                      className="px-3.5 py-2 rounded-lg border border-[#E4DFEC] bg-white text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0"
                    >
                      Gerenciar no painel
                    </Link>
                  </div>
                )}
              </div>
            </div>

            {erroPortfolioOwner && ehDono && !modalPortfolioAberto && (
              <p className="text-xs bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg">
                {erroPortfolioOwner}
              </p>
            )}

            {portfolioFiltrado.length === 0 ? (
              ehDono && categoriaFiltro === 'todas' ? (
                <div className="bg-white border border-dashed border-[#D065D6] rounded-2xl p-8 sm:p-10 text-center space-y-4">
                  <div className="space-y-1.5 max-w-lg mx-auto">
                    <p className="font-display text-lg font-semibold text-[#2D254E]">
                      Seu portfólio público ainda está vazio
                    </p>
                    <p className="text-sm text-[#728168]">
                      Publique fotos e descrições das suas peças para que quem visitar sua vitrine conheça seu trabalho antes de pedir orçamento.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={abrirNovoItemPortfolio}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Adicionar primeira peça ao portfólio
                    </button>
                    <Link
                      to="/painel?aba=portfolio"
                      className="px-4 py-2.5 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-sm font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0"
                    >
                      Abrir portfólio no painel
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-10 text-center text-sm text-[#728168]">
                  Este ateliê ainda não publicou fotos no portfólio, mas você pode descrever sua ideia no formulário abaixo.
                </div>
              )
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {portfolioFiltrado.map((item) => (
                  <article
                    key={item.id}
                    className="group bg-white border border-[#E4DFEC] rounded-2xl overflow-hidden text-left hover:border-[#D065D6] transition-colors flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setItemLightbox(item)}
                      className="text-left flex-1 flex flex-col cursor-pointer"
                    >
                      <div className="aspect-4/3 w-full bg-[#F4F2F7] overflow-hidden">
                        <img
                          src={item.imagemBase64}
                          alt={item.titulo}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                        />
                      </div>
                      <div className="p-5 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168]">
                          <span>{item.categoria}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.tempoProducaoDias} dias</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#2D254E] font-medium">
                            {formatarMoedaBrl(item.precoReferencia)}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-semibold text-[#2D254E]">
                          {item.titulo}
                        </h3>
                        {item.descricao && (
                          <p className="text-xs text-[#728168] line-clamp-2">{item.descricao}</p>
                        )}
                      </div>
                    </button>
                    {ehDono && (
                      <div className="px-5 py-3 border-t border-[#E4DFEC] bg-[#FAF9FC] flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => abrirEditarItemPortfolio(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E4DFEC] bg-white text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExcluirItemPortfolioPublico(item.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          Remover
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
            </section>
          )}

          {/* Formulário público de pedido sem conta */}
          <section
            id="solicitar-pedido"
            ref={secaoPedidoRef}
            className="bg-white border border-[#E4DFEC] rounded-2xl p-6 sm:p-8"
          >
            <div className="max-w-2xl mb-6">
              <h2 className="font-display text-2xl font-semibold text-[#2D254E] mb-1">
                Solicitar encomenda sob medida
              </h2>
              <p className="text-sm text-[#728168]">
                Não é necessário criar conta. Descreva sua peça e envie até {MAX_IMAGENS_POR_PEDIDO} imagens de referência.
              </p>
            </div>

            {!podeReceberPedidos ? (
              <div className="bg-[#F4F2F7] border border-[#E4DFEC] rounded-xl p-6 flex items-start gap-3">
                <Lock className="w-5 h-5 text-[#728168] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-[#2D254E]">
                    {MENSAGEM_LIMITE_PUBLICO}
                  </p>
                  <p className="text-xs text-[#728168] mt-1">
                    No momento a agenda está fechada para novas solicitações.
                  </p>
                </div>
              </div>
            ) : pedidoCriadoCodigo ? (
              <div className="bg-[#94D665]/20 border border-[#94D665] rounded-xl p-6 space-y-3">
                <div className="flex items-center gap-2.5 text-[#2D254E]">
                  <CheckCircle2 className="w-5 h-5" />
                  <h3 className="font-display text-lg font-semibold">
                    Pedido enviado com sucesso
                  </h3>
                </div>
                <p className="text-sm text-[#2D254E]/85">
                  Código de acompanhamento:{' '}
                  <strong className="font-mono">{pedidoCriadoCodigo}</strong>. O ateliê recebeu sua
                  solicitação e fará o contato com o orçamento diretamente pelo contato que você informou.
                </p>
                <button
                  type="button"
                  onClick={() => setPedidoCriadoCodigo(null)}
                  className="px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-medium cursor-pointer"
                >
                  Enviar outra solicitação
                </button>
              </div>
            ) : (
              <form noValidate onSubmit={handleEnviarPedido} className="space-y-5">
                {ehExemplo && (
                  <div className="bg-[#F4F2F7] border border-[#E4DFEC] text-[#2D254E] text-xs px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Formulário em modo demonstrativo: os envios de teste ficam bloqueados até você selecionar um ateliê publicado.
                    </span>
                    <Link
                      to="/explorar"
                      className="font-semibold underline underline-offset-2 text-[#2D254E] whitespace-nowrap"
                    >
                      Buscar ateliê publicado
                    </Link>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Seu nome completo *
                    </span>
                    <input
                      type="text"
                      maxLength={100}
                      value={clienteNome}
                      data-campo-invalido={errosCampos.clienteNome ? 'true' : undefined}
                      onChange={(e) => setClienteNome(e.target.value)}
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.clienteNome ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.clienteNome && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.clienteNome}</span>
                    )}
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Canal de contato *
                    </span>
                    <select
                      value={contatoTipo}
                      onChange={(e) => {
                        setContatoTipo(e.target.value as TipoContatoCliente);
                        setErrosCampos((prev) => {
                          const { contatoValor: _, ...rest } = prev;
                          return rest;
                        });
                      }}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
                    >
                      {TIPOS_CONTATO_CLIENTE.map((tipo) => (
                        <option key={tipo.id} value={tipo.id}>
                          {tipo.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      {contatoSelecionadoConfig.label} *
                    </span>
                    <input
                      type={contatoTipo === 'email' ? 'email' : contatoTipo === 'telefone' ? 'tel' : 'text'}
                      maxLength={120}
                      value={contatoValor}
                      data-campo-invalido={errosCampos.contatoValor ? 'true' : undefined}
                      onChange={(e) => setContatoValor(e.target.value)}
                      placeholder={contatoSelecionadoConfig.placeholder}
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.contatoValor ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.contatoValor && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.contatoValor}</span>
                    )}
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Produto desejado *
                    </span>
                    <input
                      type="text"
                      maxLength={120}
                      value={titulo}
                      data-campo-invalido={errosCampos.titulo ? 'true' : undefined}
                      onChange={(e) => setTitulo(e.target.value)}
                      placeholder="Ex.: Jogo de 4 xícaras esmaltadas em tom sálvia"
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.titulo ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.titulo && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.titulo}</span>
                    )}
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Categoria *
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={categoria}
                      data-campo-invalido={errosCampos.categoria ? 'true' : undefined}
                      onChange={(e) => setCategoria(e.target.value)}
                      list="categorias-perfil"
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.categoria ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    <datalist id="categorias-perfil">
                      {(perfil.categorias || []).map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                    {errosCampos.categoria && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.categoria}</span>
                    )}
                  </label>
                </div>

                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Descrição detalhada do pedido *
                  </span>
                  <textarea
                    maxLength={2000}
                    rows={4}
                    value={descricao}
                    data-campo-invalido={errosCampos.descricao ? 'true' : undefined}
                    onChange={(e) => setDescricao(e.target.value)}
                    placeholder="Conte sobre materiais, uso pretendido e detalhes importantes..."
                    className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg focus:outline-none focus:border-[#D065D6] ${
                      errosCampos.descricao ? 'border-red-400' : 'border-[#E4DFEC]'
                    }`}
                  />
                  {errosCampos.descricao && (
                    <span className="text-xs text-red-600 mt-1 block">{errosCampos.descricao}</span>
                  )}
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Cor / acabamento *
                    </span>
                    <input
                      type="text"
                      maxLength={60}
                      value={cor}
                      data-campo-invalido={errosCampos.cor ? 'true' : undefined}
                      onChange={(e) => setCor(e.target.value)}
                      placeholder="Ex.: Verde sálvia fosco"
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.cor ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.cor && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.cor}</span>
                    )}
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Tamanho / medidas *
                    </span>
                    <input
                      type="text"
                      maxLength={100}
                      value={tamanho}
                      data-campo-invalido={errosCampos.tamanho ? 'true' : undefined}
                      onChange={(e) => setTamanho(e.target.value)}
                      placeholder="Ex.: M ou 22 x 14 cm"
                      className={`w-full px-3.5 py-2.5 text-sm bg-[#FAF9FC] border rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.tamanho ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.tamanho && (
                      <span className="text-xs text-red-600 mt-1 block">{errosCampos.tamanho}</span>
                    )}
                  </label>

                  <label className="block">
                    <span className="block text-xs font-medium text-[#728168] mb-1">
                      Prazo desejado *
                    </span>
                    <input
                      type="date"
                      min={new Date().toISOString().split('T')[0]}
                      maxLength={80}
                      value={prazoDesejadoTexto}
                      data-campo-invalido={errosCampos.prazoDesejadoTexto ? 'true' : undefined}
                      onChange={(e) => setPrazoDesejadoTexto(e.target.value)}
                      className={`w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-[#FAF9FC] border rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6] ${
                        errosCampos.prazoDesejadoTexto ? 'border-red-400' : 'border-[#E4DFEC]'
                      }`}
                    />
                    {errosCampos.prazoDesejadoTexto && (
                      <span className="text-xs text-red-600 mt-1 block">
                        {errosCampos.prazoDesejadoTexto}
                      </span>
                    )}
                  </label>
                </div>

                {/* Upload e pré-visualização de imagens comprimidas (RT-IMAGENS) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="block text-xs font-medium text-[#2D254E]">
                        Imagens de referência ({imagens.length}/{MAX_IMAGENS_POR_PEDIDO})
                      </span>
                      <span className="text-xs text-[#728168]">
                        JPG, PNG ou WEBP — comprimidas automaticamente no navegador (máx. 1280px e 500 KB).
                      </span>
                    </div>
                    {imagens.length < MAX_IMAGENS_POR_PEDIDO && (
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] cursor-pointer">
                        <ImagePlus className="w-4 h-4" />
                        {comprimindo ? 'Comprimindo...' : 'Adicionar fotos'}
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          disabled={comprimindo}
                          onChange={handleSelecionarImagens}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </div>

                  {erroImagem && (
                    <p className="text-xs bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg">
                      {erroImagem}
                    </p>
                  )}

                  {imagens.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {imagens.map((img, idx) => (
                        <div
                          key={`${img.nome}-${idx}`}
                          className="relative border border-[#E4DFEC] rounded-xl overflow-hidden bg-[#FAF9FC]"
                        >
                          <img
                            src={img.dataBase64}
                            alt={img.nome}
                            referrerPolicy="no-referrer"
                            className="w-full h-36 object-cover"
                          />
                          <div className="px-2 py-1 text-[11px] text-[#728168] flex items-center justify-between gap-1 bg-white border-t border-[#E4DFEC]">
                            <span className="truncate font-mono">{formatarTamanhoBytes(img.tamanhoBytes)}</span>
                            <button
                              type="button"
                              onClick={() => removerImagem(idx)}
                              aria-label={`Remover ${img.nome}`}
                              className="text-[#2D254E] hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Consentimento LGPD obrigatório (RT-LGPD) */}
                <label
                  data-campo-invalido={errosCampos.consentimentoLgpd ? 'true' : undefined}
                  className={`flex items-start gap-3 p-4 rounded-xl bg-[#FAF9FC] border cursor-pointer ${
                    errosCampos.consentimentoLgpd ? 'border-red-400' : 'border-[#E4DFEC]'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={consentimentoLgpd}
                    onChange={(e) => setConsentimentoLgpd(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#2D254E]"
                  />
                  <span className="text-xs text-[#2D254E]/85 leading-relaxed">
                    Concordo que meus dados de contato e referências enviadas sejam usados
                    exclusivamente para orçamento e produção deste pedido, com retenção máxima de 12
                    meses após o encerramento (LGPD).{' '}
                    <Link to="/privacidade" className="underline font-medium text-[#2D254E]">
                      Ler política completa
                    </Link>
                    .
                  </span>
                </label>
                {errosCampos.consentimentoLgpd && (
                  <p className="text-xs text-red-600">{errosCampos.consentimentoLgpd}</p>
                )}

                {erroEnvio && (
                  <div
                    ref={erroBotaoRef}
                    role="alert"
                    className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl"
                  >
                    {erroEnvio}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={enviando || comprimindo}
                  className="px-6 py-3 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {comprimindo
                    ? 'Processando foto...'
                    : enviando
                      ? 'Enviando solicitação...'
                      : 'Enviar pedido ao ateliê'}
                </button>
              </form>
            )}
          </section>
        </main>
      )}

      {/* Lightbox do portfólio */}
      {itemLightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setItemLightbox(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#F4F2F7]">
              <img
                src={itemLightbox.imagemBase64}
                alt={itemLightbox.titulo}
                referrerPolicy="no-referrer"
                className="w-full max-h-[60vh] object-contain"
              />
              <button
                type="button"
                onClick={() => setItemLightbox(null)}
                aria-label="Fechar visualização"
                className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-[#2D254E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#728168]">
                <span>{itemLightbox.categoria}</span>
                <span aria-hidden="true">·</span>
                <span>{itemLightbox.tempoProducaoDias} dias</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#2D254E] font-semibold">
                  {formatarMoedaBrl(itemLightbox.precoReferencia)}
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold text-[#2D254E]">
                {itemLightbox.titulo}
              </h3>
              {itemLightbox.descricao && (
                <p className="text-sm text-[#728168]">{itemLightbox.descricao}</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal do proprietário para adicionar/editar peça no portfólio */}
      {modalPortfolioAberto && ehDono && perfil && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={itemPortfolioEditando ? 'Editar peça do portfólio' : 'Adicionar peça ao portfólio'}
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => {
            if (!salvandoPortfolio) {
              setModalPortfolioAberto(false);
              setItemPortfolioEditando(null);
            }
          }}
        >
          <div
            className="bg-white border border-[#E4DFEC] rounded-2xl max-w-xl w-full p-6 my-8 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={salvandoPortfolio}
              onClick={() => {
                setModalPortfolioAberto(false);
                setItemPortfolioEditando(null);
              }}
              aria-label="Fechar janela do portfólio"
              className="absolute top-4 right-4 p-2 rounded-lg text-[#728168] hover:bg-[#F4F2F7] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <FormItemPortfolio
              itemEmEdicao={itemPortfolioEditando}
              categoriasSugeridas={perfil.categorias}
              categoriaPadrao={perfil.categorias?.[0] || perfil.especialidade || 'Sob medida'}
              salvando={salvandoPortfolio}
              erroExterno={erroPortfolioOwner}
              aoCancelarEdicao={() => {
                setModalPortfolioAberto(false);
                setItemPortfolioEditando(null);
              }}
              aoSalvar={handleSalvarItemPortfolioPublico}
            />
          </div>
        </div>
      )}
    </div>
  );
}
