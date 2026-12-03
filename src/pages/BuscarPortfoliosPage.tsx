import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { ArrowRight, Search, X } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { db, OperationType, registrarErroFirestore } from '../lib/firebase';
import {
  MENSAGEM_LIMITE_PUBLICO,
  formatarMoedaBrl,
  normalizarPlano,
  obterMesReferenciaBahia,
  resolverDisponibilidadeMensal,
} from '../lib/regras';
import type { ItemPortfolioDoc, PerfilPublicoDoc } from '../lib/tipos';

interface AteliePublicoItem {
  perfil: Omit<PerfilPublicoDoc, 'criadoEm' | 'atualizadoEm'>;
  itensPortfolio: Omit<ItemPortfolioDoc, 'criadoEm' | 'atualizadoEm'>[];
  recebendoPedidos: boolean;
}

interface PecaComAtelie {
  item: Omit<ItemPortfolioDoc, 'criadoEm' | 'atualizadoEm'>;
  perfil: Omit<PerfilPublicoDoc, 'criadoEm' | 'atualizadoEm'>;
  recebendoPedidos: boolean;
}

export function BuscarPortfoliosPage() {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [atelies, setAtelies] = useState<AteliePublicoItem[]>([]);
  const [busca, setBusca] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState('todas');
  const [apenasDisponiveis, setApenasDisponiveis] = useState(false);
  const [pecaLightbox, setPecaLightbox] = useState<PecaComAtelie | null>(null);

  useEffect(() => {
    document.title = 'Encomendei — Buscar portfólio';
  }, []);

  useEffect(() => {
    let ativo = true;
    const mesAtualBahia = obterMesReferenciaBahia();

    const carregar = async () => {
      setCarregando(true);
      setErro(null);
      try {
        const perfisSnap = await getDocs(
          query(collection(db, 'perfisPublicos'), where('ativo', '==', true))
        );

        const listaPerfis = perfisSnap.docs
          .map((d) => d.data() as PerfilPublicoDoc)
          .filter((p) => Boolean(p.slug && p.nomeAtelie));

        const carregados = await Promise.all(
          listaPerfis.map(async (p) => {
            let itens: Omit<ItemPortfolioDoc, 'criadoEm' | 'atualizadoEm'>[] = [];
            try {
              const portSnap = await getDocs(
                query(collection(db, 'perfisPublicos', p.uid, 'portfolio'), where('uid', '==', p.uid))
              );
              itens = portSnap.docs
                .map((docSnap) => {
                  const data = docSnap.data() as Omit<ItemPortfolioDoc, 'id'>;
                  return {
                    id: docSnap.id,
                    uid: data.uid,
                    titulo: data.titulo,
                    categoria: data.categoria,
                    descricao: data.descricao || '',
                    tempoProducaoDias: data.tempoProducaoDias,
                    precoReferencia: data.precoReferencia,
                    imagemBase64: data.imagemBase64,
                    ordem: data.ordem ?? 0,
                  };
                })
                .sort((a, b) => a.ordem - b.ordem);
            } catch (err) {
              registrarErroFirestore(err, OperationType.LIST, `perfisPublicos/${p.uid}/portfolio`);
            }

            const usoAtual =
              p.mesContagem === mesAtualBahia && typeof p.pedidosNoMes === 'number'
                ? p.pedidosNoMes
                : 0;
            const disp = resolverDisponibilidadeMensal({
              plano: normalizarPlano(p.plano),
              usoNoMes: usoAtual,
              aceitandoPedidos: p.aceitandoPedidos,
              mesArmazenado: p.mesContagem,
              mesAtual: mesAtualBahia,
            });

            return {
              perfil: {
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
                corDestaque: p.corDestaque || '#2D254E',
                categorias: Array.isArray(p.categorias) ? p.categorias : [],
              },
              itensPortfolio: itens,
              recebendoPedidos: disp.permitido,
            } satisfies AteliePublicoItem;
          })
        );

        if (ativo) {
          setAtelies(carregados);
        }
      } catch (err) {
        registrarErroFirestore(err, OperationType.LIST, 'perfisPublicos');
        if (ativo) {
          setErro('Não foi possível carregar os portfólios publicados agora.');
        }
      } finally {
        if (ativo) setCarregando(false);
      }
    };

    void carregar();
    return () => {
      ativo = false;
    };
  }, []);

  const categoriasDisponiveis = useMemo(() => {
    const conjunto = new Set<string>();
    for (const entry of atelies) {
      for (const cat of entry.perfil.categorias || []) {
        if (cat.trim()) conjunto.add(cat.trim());
      }
      for (const item of entry.itensPortfolio) {
        if (item.categoria.trim()) conjunto.add(item.categoria.trim());
      }
    }
    return Array.from(conjunto).slice(0, 12);
  }, [atelies]);

  const termoLimpo = busca.trim().toLowerCase();

  const pecasFiltradas = useMemo(() => {
    const resultado: PecaComAtelie[] = [];
    for (const entry of atelies) {
      if (apenasDisponiveis && !entry.recebendoPedidos) continue;
      for (const item of entry.itensPortfolio) {
        if (categoriaFiltro !== 'todas' && item.categoria !== categoriaFiltro) {
          continue;
        }
        if (termoLimpo) {
          const texto = [
            item.titulo,
            item.categoria,
            item.descricao || '',
            entry.perfil.nomeAtelie,
            entry.perfil.especialidade,
            entry.perfil.cidadeUf || '',
          ]
            .join(' ')
            .toLowerCase();
          if (!texto.includes(termoLimpo)) continue;
        }
        resultado.push({
          item,
          perfil: entry.perfil,
          recebendoPedidos: entry.recebendoPedidos,
        });
      }
    }
    return resultado;
  }, [atelies, apenasDisponiveis, categoriaFiltro, termoLimpo]);

  const ateliesFiltrados = useMemo(() => {
    return atelies.filter((entry) => {
      if (apenasDisponiveis && !entry.recebendoPedidos) return false;
      if (categoriaFiltro !== 'todas') {
        const temCategoria =
          entry.perfil.categorias.includes(categoriaFiltro) ||
          entry.itensPortfolio.some((i) => i.categoria === categoriaFiltro);
        if (!temCategoria) return false;
      }
      if (termoLimpo) {
        const texto = [
          entry.perfil.nomeAtelie,
          entry.perfil.especialidade,
          entry.perfil.cidadeUf || '',
          entry.perfil.bio || '',
          ...entry.itensPortfolio.map((i) => `${i.titulo} ${i.categoria} ${i.descricao || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!texto.includes(termoLimpo)) return false;
      }
      return true;
    });
  }, [atelies, apenasDisponiveis, categoriaFiltro, termoLimpo]);

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E]">
      <Navbar />

      <main className="max-w-7xl mx-auto px-6 py-10 space-y-10">
        {/* Cabeçalho e barra de busca */}
        <section className="space-y-6">
          <div className="max-w-2xl space-y-2">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#2D254E] text-balance">
              Buscar portfólio de ateliês
            </h1>
            <p className="text-sm sm:text-base text-[#728168]">
              Explore peças publicadas por artesãos independentes, compare prazos e acesse diretamente o formulário de pedido sem precisar criar conta.
            </p>
          </div>

          <div className="bg-white border border-[#E4DFEC] rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#728168] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar por peça, técnica, nome do ateliê ou cidade..."
                  className="w-full pl-10 pr-4 py-2.5 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg focus:outline-none focus:border-[#D065D6]"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#2D254E] whitespace-nowrap shrink-0 cursor-pointer">
                <input
                  type="checkbox"
                  checked={apenasDisponiveis}
                  onChange={(e) => setApenasDisponiveis(e.target.checked)}
                  className="w-4 h-4 accent-[#2D254E]"
                />
                Somente recebendo pedidos agora
              </label>

              <Link
                to="/pedido"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0"
              >
                Ir para formulário do pedido
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {categoriasDisponiveis.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[#E4DFEC]">
                <button
                  type="button"
                  onClick={() => setCategoriaFiltro('todas')}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                    categoriaFiltro === 'todas'
                      ? 'bg-[#2D254E] text-white'
                      : 'bg-[#F4F2F7] text-[#728168] hover:text-[#2D254E]'
                  }`}
                >
                  Todas as categorias
                </button>
                {categoriasDisponiveis.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoriaFiltro(cat)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                      categoriaFiltro === cat
                        ? 'bg-[#2D254E] text-white'
                        : 'bg-[#F4F2F7] text-[#728168] hover:text-[#2D254E]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {erro && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-xl">
            {erro}
          </div>
        )}

        {carregando ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="h-72 bg-white border border-[#E4DFEC] rounded-2xl" />
            ))}
          </div>
        ) : atelies.length === 0 ? (
          <div className="bg-white border border-[#E4DFEC] rounded-2xl p-10 text-center space-y-4">
            <h2 className="font-display text-xl font-semibold text-[#2D254E]">
              Nenhum portfólio público encontrado ainda
            </h2>
            <p className="text-sm text-[#728168] max-w-lg mx-auto">
              Assim que artesãos ativarem suas páginas públicas e publicarem peças, elas aparecerão aqui para busca e solicitação de orçamento.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/pedido"
                className="px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 whitespace-nowrap shrink-0"
              >
                Abrir formulário do pedido
              </Link>
              <Link
                to="/a/exemplo-atelie"
                className="px-4 py-2.5 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-sm font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0"
              >
                Ver vitrine demonstrativa
              </Link>
            </div>
          </div>
        ) : (
          <>
            {/* Grade de peças publicadas */}
            <section className="space-y-4">
              <div className="flex items-center justify-between gap-4">
                <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                  Peças no portfólio ({pecasFiltradas.length})
                </h2>
              </div>

              {pecasFiltradas.length === 0 ? (
                <div className="bg-white border border-[#E4DFEC] rounded-2xl p-8 text-center text-sm text-[#728168]">
                  Nenhuma foto de peça corresponde aos filtros aplicados, mas você pode conferir os ateliês listados abaixo.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {pecasFiltradas.map(({ item, perfil, recebendoPedidos }) => (
                    <article
                      key={`${perfil.uid}-${item.id}`}
                      className="bg-white border border-[#E4DFEC] rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#D065D6] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setPecaLightbox({ item, perfil, recebendoPedidos })}
                        className="text-left flex-1 flex flex-col cursor-pointer"
                      >
                        <div className="aspect-4/3 w-full bg-[#F4F2F7] overflow-hidden">
                          <img
                            src={item.imagemBase64}
                            alt={item.titulo}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-5 space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168]">
                            <span>{item.categoria}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{item.tempoProducaoDias} dias</span>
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
                          <p className="text-xs text-[#2D254E] pt-1">
                            {perfil.nomeAtelie}
                            {perfil.cidadeUf ? ` · ${perfil.cidadeUf}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="px-5 py-3 border-t border-[#E4DFEC] bg-[#FAF9FC] flex items-center justify-between gap-2">
                        <Link
                          to={`/a/${perfil.slug}`}
                          className="text-xs font-medium text-[#2D254E] hover:underline whitespace-nowrap"
                        >
                          Ver ateliê
                        </Link>
                        {recebendoPedidos ? (
                          <Link
                            to={`/a/${perfil.slug}#solicitar-pedido`}
                            className="px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 whitespace-nowrap shrink-0"
                          >
                            Pedir orçamento
                          </Link>
                        ) : (
                          <span className="text-[11px] text-[#728168]">Agenda pausada</span>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Diretório de ateliês */}
            <section className="space-y-4">
              <h2 className="font-display text-2xl font-semibold text-[#2D254E]">
                Ateliês públicos ({ateliesFiltrados.length})
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {ateliesFiltrados.map(({ perfil, itensPortfolio, recebendoPedidos }) => (
                  <article
                    key={perfil.uid}
                    className="bg-white border border-[#E4DFEC] rounded-2xl p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start gap-4">
                      {perfil.fotoBase64 ? (
                        <img
                          src={perfil.fotoBase64}
                          alt={perfil.nomeAtelie}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-xl object-cover border border-[#E4DFEC] shrink-0"
                        />
                      ) : (
                        <div
                          className="w-14 h-14 rounded-xl flex items-center justify-center font-display text-lg font-semibold text-white shrink-0"
                          style={{ backgroundColor: perfil.corDestaque || '#2D254E' }}
                          aria-hidden="true"
                        >
                          {perfil.nomeAtelie.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168]">
                          <span>{perfil.especialidade}</span>
                          {perfil.cidadeUf && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{perfil.cidadeUf}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{itensPortfolio.length} peça(s)</span>
                        </div>
                        <h3 className="font-display text-xl font-semibold text-[#2D254E]">
                          {perfil.nomeAtelie}
                        </h3>
                        {perfil.bio && (
                          <p className="text-xs text-[#728168] line-clamp-2">{perfil.bio}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E4DFEC]">
                      <span className="text-xs text-[#728168]">
                        {recebendoPedidos ? 'Agenda aberta para encomendas' : MENSAGEM_LIMITE_PUBLICO}
                      </span>
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/a/${perfil.slug}`}
                          className="px-3 py-1.5 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0"
                        >
                          Ver portfólio
                        </Link>
                        {recebendoPedidos && (
                          <Link
                            to={`/pedido?atelie=${encodeURIComponent(perfil.slug)}`}
                            className="px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90 whitespace-nowrap shrink-0"
                          >
                            Formulário do pedido
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}
      </main>

      {pecaLightbox && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setPecaLightbox(null)}
        >
          <div
            className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-[#F4F2F7]">
              <img
                src={pecaLightbox.item.imagemBase64}
                alt={pecaLightbox.item.titulo}
                referrerPolicy="no-referrer"
                className="w-full max-h-[60vh] object-contain"
              />
              <button
                type="button"
                onClick={() => setPecaLightbox(null)}
                aria-label="Fechar visualização"
                className="absolute top-3 right-3 p-2 rounded-full bg-white/90 text-[#2D254E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#728168]">
                <span>{pecaLightbox.item.categoria}</span>
                <span aria-hidden="true">·</span>
                <span>{pecaLightbox.item.tempoProducaoDias} dias</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-[#2D254E] font-semibold">
                  {formatarMoedaBrl(pecaLightbox.item.precoReferencia)}
                </span>
              </div>
              <h3 className="font-display text-xl font-semibold text-[#2D254E]">
                {pecaLightbox.item.titulo}
              </h3>
              {pecaLightbox.item.descricao && (
                <p className="text-sm text-[#728168]">{pecaLightbox.item.descricao}</p>
              )}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4DFEC]">
                <span className="text-xs text-[#728168]">
                  Ateliê: <strong className="text-[#2D254E]">{pecaLightbox.perfil.nomeAtelie}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <Link
                    to={`/a/${pecaLightbox.perfil.slug}`}
                    className="px-3.5 py-2 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7]"
                  >
                    Ver página do ateliê
                  </Link>
                  {pecaLightbox.recebendoPedidos && (
                    <Link
                      to={`/a/${pecaLightbox.perfil.slug}#solicitar-pedido`}
                      className="px-4 py-2 rounded-lg bg-[#2D254E] text-white text-xs font-semibold hover:bg-[#2D254E]/90"
                    >
                      Pedir orçamento
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
