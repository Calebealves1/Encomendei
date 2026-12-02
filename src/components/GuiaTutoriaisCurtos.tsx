import { ChevronUp } from 'lucide-react';

interface GuiaTutoriaisCurtosProps {
  onRecolher: () => void;
  titulo?: string;
}

const PASSOS_TUTORIAL = [
  {
    indice: '01.',
    titulo: 'Divulgue sua página pública',
    descricao:
      'Copie o endereço /a/seu-atelie no topo e coloque na bio ou envie ao cliente. Ele envia descrição, medidas, até 3 fotos e aceite LGPD sem precisar criar conta.',
  },
  {
    indice: '02.',
    titulo: 'Calcule o preço sem chute',
    descricao:
      'Abra qualquer pedido em Novo e preencha horas, valor da hora, materiais e margem. Se ajustar o valor manualmente, registre a justificativa.',
  },
  {
    indice: '03.',
    titulo: 'Negocie fora e mova o card',
    descricao:
      'O sistema não envia mensagens. Envie o orçamento pelo canal informado pelo cliente e mova o card para Orçamento Enviado (validade de 7 dias).',
  },
  {
    indice: '04.',
    titulo: 'Feche ou crie novo pedido',
    descricao:
      'Acompanhe até Entregue ou cancele com motivo antes da entrega. Em pedidos encerrados (Arquivados ou Entregues), use "Criar novo pedido a partir deste".',
  },
] as const;

export function GuiaTutoriaisCurtos({
  onRecolher,
  titulo = 'Guia rápido: como usar o Encomendei no dia a dia',
}: GuiaTutoriaisCurtosProps) {
  return (
    <section
      aria-label="Tutoriais curtos do Encomendei"
      className="bg-white border border-[#E4DFEC] rounded-2xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E4DFEC]">
        <div>
          <h2 className="font-display text-lg font-semibold text-[#2D254E]">
            {titulo}
          </h2>
          <p className="text-xs text-[#728168] mt-0.5">
            Passo a passo resumido do fluxo de captação, orçamento e entrega manual.
          </p>
        </div>
        <button
          type="button"
          onClick={onRecolher}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ChevronUp className="w-3.5 h-3.5" />
          Recolher tutorial
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        {PASSOS_TUTORIAL.map((passo) => (
          <div key={passo.indice} className="space-y-1.5">
            <p className="text-xs font-mono font-semibold text-[#728168] tabular-nums">
              {passo.indice}
            </p>
            <h3 className="text-sm font-semibold text-[#2D254E]">
              {passo.titulo}
            </h3>
            <p className="text-xs text-[#728168] leading-relaxed">
              {passo.descricao}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
