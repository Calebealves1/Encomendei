import { useEffect } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Check } from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';
import { PLANOS, formatarMoedaBrl } from '../lib/regras';

export function PlanosPage() {
  const { user, emailVerificado, authPronto } = useAuth();
  const estaLogado = Boolean(authPronto && user && emailVerificado);

  useEffect(() => {
    document.title = 'Planos — Encomendei';
  }, []);

  if (estaLogado) {
    return <Navigate to="/painel?aba=painel&secao=configuracoes" replace />;
  }

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E]">
      <Navbar />
      <main className="max-w-7xl mx-auto px-6 py-12 lg:py-16 space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-medium text-[#728168]">Assinatura simples, zero comissão</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#2D254E] text-balance">
            Limites transparentes para cada ritmo de produção
          </h1>
          <p className="text-sm sm:text-base text-[#728168] leading-relaxed">
            Comece gratuitamente sem comissão sobre vendas e faça upgrade quando precisar de volume ilimitado.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl">
          {Object.values(PLANOS).map((plano) => {
            const destaque = plano.id === 'premium';
            return (
              <div
                key={plano.id}
                className={`rounded-2xl p-7 flex flex-col justify-between border ${
                  destaque
                    ? 'bg-[#2D254E] text-white border-[#2D254E]'
                    : 'bg-white text-[#2D254E] border-[#E4DFEC]'
                }`}
              >
                <div>
                  <p className={`text-xs font-medium mb-1 ${destaque ? 'text-[#94D665]' : 'text-[#728168]'}`}>
                    {plano.limitePedidosMes === null
                      ? 'Volume ilimitado'
                      : `Até ${plano.limitePedidosMes} pedidos/mês`}
                  </p>
                  <h2 className="font-display text-2xl font-semibold mb-1">Plano {plano.nome}</h2>
                  <p className={`text-sm mb-5 ${destaque ? 'text-white/75' : 'text-[#728168]'}`}>
                    {plano.subtitulo}
                  </p>
                  <p className="font-display text-3xl font-semibold font-mono tabular-nums mb-6">
                    {plano.precoMensal === 0 ? 'Gratuito' : `${formatarMoedaBrl(plano.precoMensal)}/mês`}
                  </p>
                  <ul className="space-y-2.5 text-sm mb-8">
                    {plano.recursos.map((rec) => (
                      <li key={rec} className="flex items-start gap-2.5">
                        <Check
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            destaque ? 'text-[#94D665]' : 'text-[#728168]'
                          }`}
                        />
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to="/entrar?modo=cadastro"
                  className={`block text-center py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors ${
                    destaque
                      ? 'bg-[#94D665] text-[#2D254E] hover:bg-[#94D665]/90'
                      : 'bg-[#2D254E] text-white hover:bg-[#2D254E]/90'
                  }`}
                >
                  Começar no Plano {plano.nome}
                </Link>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
}
