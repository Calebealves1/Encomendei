import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { Navbar } from '../components/Navbar';
import { PaginaPublicaArtesao } from './PaginaPublicaArtesao';
import { db, OperationType, registrarErroFirestore } from '../lib/firebase';
import { normalizarPlano, obterMesReferenciaBahia, resolverDisponibilidadeMensal } from '../lib/regras';
import type { PerfilPublicoDoc } from '../lib/tipos';

interface OpcaoAtelie {
  slug: string;
  nomeAtelie: string;
  especialidade: string;
  recebendoPedidos: boolean;
}

export function FormularioPedidoPublicoPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const atelieParam = searchParams.get('atelie')?.trim().toLowerCase() || '';

  const [carregandoLista, setCarregandoLista] = useState(true);
  const [opcoes, setOpcoes] = useState<OpcaoAtelie[]>([]);
  const [slugSelecionado, setSlugSelecionado] = useState<string>(atelieParam || '');

  useEffect(() => {
    document.title = 'Encomendei — Formulário do pedido';
  }, []);

  useEffect(() => {
    let ativo = true;
    const mesAtualBahia = obterMesReferenciaBahia();

    const carregar = async () => {
      setCarregandoLista(true);
      try {
        const snap = await getDocs(
          query(collection(db, 'perfisPublicos'), where('ativo', '==', true))
        );

        const lista: OpcaoAtelie[] = snap.docs
          .map((d) => {
            const p = d.data() as PerfilPublicoDoc;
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
              slug: p.slug,
              nomeAtelie: p.nomeAtelie,
              especialidade: p.especialidade,
              recebendoPedidos: disp.permitido,
            };
          })
          .filter((item) => Boolean(item.slug && item.nomeAtelie));

        if (!ativo) return;
        setOpcoes(lista);

        if (atelieParam && lista.some((o) => o.slug === atelieParam)) {
          setSlugSelecionado(atelieParam);
        } else if (lista.length > 0) {
          const primeiroAberto = lista.find((o) => o.recebendoPedidos) || lista[0];
          setSlugSelecionado(primeiroAberto.slug);
        } else {
          setSlugSelecionado('exemplo-atelie');
        }
      } catch (err) {
        registrarErroFirestore(err, OperationType.LIST, 'perfisPublicos');
        if (ativo) {
          setSlugSelecionado(atelieParam || 'exemplo-atelie');
        }
      } finally {
        if (ativo) setCarregandoLista(false);
      }
    };

    void carregar();
    return () => {
      ativo = false;
    };
  }, [atelieParam]);

  const handleTrocarAtelie = (novoSlug: string) => {
    setSlugSelecionado(novoSlug);
    setSearchParams({ atelie: novoSlug }, { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E]">
      <Navbar />

      <div className="max-w-6xl mx-auto px-6 pt-8">
        <div className="bg-white border border-[#E4DFEC] rounded-2xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-xl sm:text-2xl font-semibold text-[#2D254E]">
              Formulário do pedido
            </h1>
            <p className="text-xs text-[#728168]">
              Selecione o ateliê de destino e preencha sua solicitação sob medida sem precisar criar conta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {opcoes.length > 0 && (
              <label className="flex items-center gap-2 text-xs font-medium text-[#728168]">
                <span>Ateliê:</span>
                <select
                  aria-label="Selecionar ateliê"
                  value={slugSelecionado}
                  onChange={(e) => handleTrocarAtelie(e.target.value)}
                  className="px-3 py-2 text-xs font-medium bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
                >
                  {opcoes.map((op) => (
                    <option key={op.slug} value={op.slug}>
                      {op.nomeAtelie} — {op.especialidade}
                      {!op.recebendoPedidos ? ' (agenda pausada)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <Link
              to="/explorar"
              className="px-3.5 py-2 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0"
            >
              Buscar portfólio
            </Link>
          </div>
        </div>
      </div>

      {carregandoLista || !slugSelecionado ? (
        <main className="max-w-6xl mx-auto px-6 py-10">
          <div className="h-64 bg-white border border-[#E4DFEC] rounded-2xl" />
        </main>
      ) : (
        <PaginaPublicaArtesao
          key={slugSelecionado}
          slugOverride={slugSelecionado}
          modoFormulario
        />
      )}
    </div>
  );
}
