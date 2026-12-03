import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { CalculadoraOrcamento } from '../components/CalculadoraOrcamento';
import { Navbar } from '../components/Navbar';
import { useAuth } from '../hooks/useAuth';

export function CalculadoraPublicaPage() {
  const { user, emailVerificado, authPronto } = useAuth();
  const estaLogado = Boolean(authPronto && user && emailVerificado);

  useEffect(() => {
    document.title = 'Calculadora — Encomendei';
  }, []);

  if (estaLogado) {
    return <Navigate to="/painel?aba=painel&secao=calculadora" replace />;
  }

  return (
    <div className="min-h-screen bg-[#FAF9FC] text-[#2D254E]">
      <Navbar />
      <main className="max-w-7xl mx-auto px-6 py-12 lg:py-16 space-y-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-sm font-medium text-[#728168]">Calculadora de precificação</p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#2D254E] text-balance">
            Calcule mão de obra, materiais e margem
          </h1>
          <p className="text-sm sm:text-base text-[#728168] leading-relaxed">
            Simule horas trabalhadas, lista de materiais, margem e eventual ajuste manual em tempo real antes de passar o orçamento ao cliente.
          </p>
        </div>

        <CalculadoraOrcamento />
      </main>
    </div>
  );
}
