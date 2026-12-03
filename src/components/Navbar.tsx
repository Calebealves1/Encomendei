import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

export function Navbar() {
  const { user, emailVerificado, perfilPublico } = useAuth();
  const location = useLocation();
  const estaLogado = Boolean(user && emailVerificado);
  const naLanding = location.pathname === '/';
  const naCalculadora = location.pathname === '/calculadora';
  const nosPlanos = location.pathname === '/planos';
  const naTelaAuth = location.pathname === '/entrar';
  const noPainel = location.pathname === '/painel';

  const params = new URLSearchParams(location.search);
  const modoAuth = params.get('modo');
  const abaParam = params.get('aba');
  const abaLogadaAtiva: 'portfolio' | 'pedidos' | 'painel' | null = noPainel
    ? abaParam === 'portfolio'
      ? 'portfolio'
      : abaParam === 'painel' ||
          abaParam === 'minhaPagina' ||
          abaParam === 'calculadora' ||
          abaParam === 'relatorios' ||
          abaParam === 'configuracoes'
        ? 'painel'
        : 'pedidos'
    : null;

  const classeAbaLogada = (ativa: boolean) =>
    `px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
      ativa
        ? 'bg-[#2D254E] text-white font-semibold'
        : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
    }`;

  const classeAbaVisitante = (ativa: boolean) =>
    `px-2.5 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
      ativa
        ? 'text-[#2D254E] font-semibold bg-[#F4F2F7]'
        : 'text-[#728168] hover:text-[#2D254E] hover:bg-[#F4F2F7]'
    }`;

  return (
    <header className="sticky top-0 z-40 bg-[#FAF9FC]/95 backdrop-blur-md border-b border-[#E4DFEC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zona 1: Wordmark em linha única */}
        <Link
          to={estaLogado ? '/painel' : '/'}
          className="font-display text-xl font-semibold tracking-tight text-[#2D254E] whitespace-nowrap shrink-0"
        >
          Encomendei
        </Link>

        {/* Zona 2: Navegação conforme estado de autenticação */}
        <nav className="hidden md:flex items-center gap-1 lg:gap-2 text-sm font-medium text-[#728168]">
          {estaLogado ? (
            <>
              <Link
                to="/painel?aba=portfolio"
                className={classeAbaLogada(abaLogadaAtiva === 'portfolio')}
              >
                Portfólio
              </Link>
              <Link
                to="/painel?aba=pedidos"
                className={classeAbaLogada(abaLogadaAtiva === 'pedidos')}
              >
                Quadro Kanban
              </Link>
              <Link
                to="/painel?aba=painel"
                className={classeAbaLogada(abaLogadaAtiva === 'painel')}
              >
                Painel
              </Link>
            </>
          ) : (
            <>
              <Link
                to="/"
                className={classeAbaVisitante(naLanding)}
              >
                Página inicial
              </Link>
              <Link
                to="/calculadora"
                className={classeAbaVisitante(naCalculadora)}
              >
                Calculadora
              </Link>
              <Link
                to="/planos"
                className={classeAbaVisitante(nosPlanos)}
              >
                Planos
              </Link>
              <Link
                to="/explorar"
                className={classeAbaVisitante(location.pathname === '/explorar')}
              >
                Buscar portfólio
              </Link>
              <Link
                to="/entrar?modo=login"
                className={classeAbaVisitante(naTelaAuth && modoAuth !== 'cadastro')}
              >
                Entrar
              </Link>
            </>
          )}
        </nav>

        {/* Zona 3: 1 ação primária */}
        <div className="flex items-center shrink-0">
          {estaLogado ? (
            noPainel && perfilPublico?.slug ? (
              <Link
                to={`/a/${perfilPublico.slug}`}
                className="px-4 py-2 rounded-lg border border-[#E4DFEC] bg-white text-[#2D254E] text-sm font-medium hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D065D6]"
              >
                Minha página pública
              </Link>
            ) : (
              <Link
                to="/painel"
                className="px-4 py-2 rounded-lg bg-[#2D254E] text-white text-sm font-medium hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D065D6]"
              >
                Abrir painel
              </Link>
            )
          ) : (
            <Link
              to="/entrar?modo=cadastro"
              className="px-4 py-2 rounded-lg bg-[#2D254E] text-white text-sm font-medium hover:bg-[#2D254E]/90 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D065D6]"
            >
              Criar seu ateliê
            </Link>
          )}
        </div>
      </div>

      {/* Navegação persistente no celular */}
      <nav
        aria-label="Navegação rápida"
        className="md:hidden border-t border-[#E4DFEC] px-4 py-2 flex items-center gap-2 overflow-x-auto text-xs font-medium text-[#728168]"
      >
        {estaLogado ? (
          <>
            <Link
              to="/painel?aba=portfolio"
              className={classeAbaLogada(abaLogadaAtiva === 'portfolio')}
            >
              Portfólio
            </Link>
            <Link
              to="/painel?aba=pedidos"
              className={classeAbaLogada(abaLogadaAtiva === 'pedidos')}
            >
              Quadro Kanban
            </Link>
            <Link
              to="/painel?aba=painel"
              className={classeAbaLogada(abaLogadaAtiva === 'painel')}
            >
              Painel
            </Link>
          </>
        ) : (
          <>
            <Link
              to="/"
              className={classeAbaVisitante(naLanding)}
            >
              Página inicial
            </Link>
            <Link
              to="/calculadora"
              className={classeAbaVisitante(naCalculadora)}
            >
              Calculadora
            </Link>
            <Link
              to="/planos"
              className={classeAbaVisitante(nosPlanos)}
            >
              Planos
            </Link>
            <Link
              to="/explorar"
              className={classeAbaVisitante(location.pathname === '/explorar')}
            >
              Buscar portfólio
            </Link>
            <Link
              to="/entrar?modo=login"
              className={classeAbaVisitante(naTelaAuth && modoAuth !== 'cadastro')}
            >
              Entrar
            </Link>
          </>
        )}
      </nav>
    </header>
  );
}
