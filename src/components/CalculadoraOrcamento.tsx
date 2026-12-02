import { useMemo, useState } from 'react';
import { BookmarkPlus, Lock, Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  DIAS_VALIDADE_ORCAMENTO,
  calcularOrcamentoArtesanal,
  formatarMoedaBrl,
  type CalculadoraResultado,
  type ItemMaterialCalculadora,
} from '../lib/regras';
import type { ModeloMaterialDoc } from '../lib/tipos';

export interface DadosOrcamentoGerado {
  itensMateriais: ItemMaterialCalculadora[];
  horasTrabalho: number;
  valorHora: number;
  percentualMargem: number;
  precoAjustado: number | null;
  justificativaAjuste: string;
  sinalEntrada: number;
  prazoEstimadoDias: number;
  validadeDias: number;
  observacoes: string;
  resultado: CalculadoraResultado;
}

interface CalculadoraOrcamentoProps {
  valorHoraInicial?: number;
  margemInicial?: number;
  horasIniciais?: number;
  itensIniciais?: ItemMaterialCalculadora[];
  precoAjustadoInicial?: number | null;
  justificativaInicial?: string;
  sinalEntradaInicial?: number;
  prazoInicialDias?: number;
  observacoesIniciais?: string;
  modoCompacto?: boolean;
  bloqueado?: boolean;
  mensagemBloqueio?: string;
  textoBotaoSalvar?: string;
  salvando?: boolean;
  onSalvarOrcamento?: (dados: DadosOrcamentoGerado) => void | Promise<void>;
  mostrarModelosMateriais?: boolean;
  ehPremium?: boolean;
  modelosMateriais?: ModeloMaterialDoc[];
  onSalvarModeloMaterial?: (nome: string, itens: ItemMaterialCalculadora[]) => Promise<void>;
  onExcluirModeloMaterial?: (modeloId: string) => Promise<void>;
}

export function CalculadoraOrcamento({
  valorHoraInicial = 20,
  margemInicial = 25,
  horasIniciais = 4,
  itensIniciais,
  precoAjustadoInicial = null,
  justificativaInicial = '',
  sinalEntradaInicial = 0,
  prazoInicialDias = 14,
  observacoesIniciais = '',
  modoCompacto = false,
  bloqueado = false,
  mensagemBloqueio,
  textoBotaoSalvar = 'Salvar preço',
  salvando = false,
  onSalvarOrcamento,
  mostrarModelosMateriais = false,
  ehPremium = false,
  modelosMateriais = [],
  onSalvarModeloMaterial,
  onExcluirModeloMaterial,
}: CalculadoraOrcamentoProps) {
  const [itens, setItens] = useState<ItemMaterialCalculadora[]>(
    itensIniciais && itensIniciais.length > 0
      ? itensIniciais
      : [
          { id: 'mat-1', nome: 'Matéria-prima principal', quantidade: 1, custoUnitario: 40 },
        ]
  );
  const [horasTrabalho, setHorasTrabalho] = useState<number>(horasIniciais);
  const [valorHora, setValorHora] = useState<number>(valorHoraInicial);
  const [percentualMargem, setPercentualMargem] = useState<number>(margemInicial);
  const [precoAjustadoTexto, setPrecoAjustadoTexto] = useState<string>(
    precoAjustadoInicial !== null && precoAjustadoInicial !== undefined
      ? String(precoAjustadoInicial)
      : ''
  );
  const [justificativaAjuste, setJustificativaAjuste] = useState<string>(justificativaInicial);
  const [sinalEntrada, setSinalEntrada] = useState<number>(sinalEntradaInicial);
  const [prazoEstimadoDias, setPrazoEstimadoDias] = useState<number>(prazoInicialDias);
  const [observacoes, setObservacoes] = useState<string>(observacoesIniciais);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);

  const [nomeNovoModelo, setNomeNovoModelo] = useState('');
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [avisoModelo, setAvisoModelo] = useState<string | null>(null);

  const precoAjustadoNumero = useMemo(() => {
    const limpo = precoAjustadoTexto.trim().replace(',', '.');
    if (limpo === '') return null;
    const num = Number(limpo);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }, [precoAjustadoTexto]);

  const resultado = useMemo(
    () =>
      calcularOrcamentoArtesanal({
        itensMateriais: itens,
        horasTrabalho,
        valorHora,
        percentualMargem,
        precoAjustado: precoAjustadoNumero,
      }),
    [itens, horasTrabalho, valorHora, percentualMargem, precoAjustadoNumero]
  );

  const adicionarMaterial = () => {
    if (bloqueado || itens.length >= 25) return;
    setItens((prev) => [
      ...prev,
      {
        id: `mat-${Date.now()}`,
        nome: 'Novo material',
        quantidade: 1,
        custoUnitario: 0,
      },
    ]);
  };

  const atualizarItem = (
    id: string,
    campo: keyof ItemMaterialCalculadora,
    valor: string | number
  ) => {
    if (bloqueado) return;
    setItens((prev) =>
      prev.map((it) => (it.id === id ? { ...it, [campo]: valor } : it))
    );
  };

  const removerItem = (id: string) => {
    if (bloqueado) return;
    setItens((prev) => prev.filter((it) => it.id !== id));
  };

  const handleSalvarModelo = async () => {
    if (!ehPremium || !onSalvarModeloMaterial || bloqueado) return;
    setAvisoModelo(null);
    const nomeLimpo = nomeNovoModelo.trim().slice(0, 60);
    if (nomeLimpo.length < 2) {
      setAvisoModelo('Informe um nome com ao menos 2 caracteres para o modelo.');
      return;
    }
    if (itens.length === 0) {
      setAvisoModelo('Adicione ao menos 1 material antes de salvar o modelo.');
      return;
    }
    setSalvandoModelo(true);
    try {
      await onSalvarModeloMaterial(nomeLimpo, itens);
      setNomeNovoModelo('');
      setAvisoModelo(`Modelo "${nomeLimpo}" salvo para reutilização.`);
    } catch {
      setAvisoModelo('Não foi possível salvar o modelo de materiais.');
    } finally {
      setSalvandoModelo(false);
    }
  };

  const aplicarModeloMaterial = (modelo: ModeloMaterialDoc) => {
    if (bloqueado) return;
    setItens(
      modelo.itens.map((it, idx) => ({
        id: `mat-${Date.now()}-${idx}`,
        nome: it.nome,
        quantidade: it.quantidade,
        custoUnitario: it.custoUnitario,
      }))
    );
    setAvisoModelo(`Modelo "${modelo.nome}" aplicado à lista de materiais.`);
  };

  const handleSalvar = async () => {
    setErroValidacao(null);
    if (bloqueado || !onSalvarOrcamento) return;

    const temTextoAjuste = precoAjustadoTexto.trim() !== '';
    if (temTextoAjuste && precoAjustadoNumero === null) {
      setErroValidacao('Informe um valor válido para o preço ajustado.');
      return;
    }

    const justLimpa = justificativaAjuste.trim();
    if (precoAjustadoNumero !== null && justLimpa.length < 3) {
      setErroValidacao('Informe a justificativa obrigatória para o preço ajustado.');
      return;
    }

    await onSalvarOrcamento({
      itensMateriais: itens,
      horasTrabalho: Math.max(0, Number(horasTrabalho) || 0),
      valorHora: Math.max(0, Number(valorHora) || 0),
      percentualMargem: Math.max(0, Math.min(300, Number(percentualMargem) || 0)),
      precoAjustado: precoAjustadoNumero,
      justificativaAjuste: precoAjustadoNumero !== null ? justLimpa.slice(0, 500) : '',
      sinalEntrada: Math.max(0, Math.min(1000000, Number(sinalEntrada) || 0)),
      prazoEstimadoDias: Math.max(1, Math.min(365, Math.round(Number(prazoEstimadoDias) || 14))),
      validadeDias: DIAS_VALIDADE_ORCAMENTO,
      observacoes: observacoes.trim().slice(0, 1000),
      resultado,
    });
  };

  const sinalSeguro = Math.max(0, Number(sinalEntrada) || 0);

  return (
    <div className={`grid gap-6 ${modoCompacto ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'}`}>
      <div className={`${modoCompacto ? '' : 'lg:col-span-7'} space-y-5`}>
        {bloqueado && mensagemBloqueio && (
          <div className="bg-[#F4F2F7] border border-[#E4DFEC] text-[#2D254E] text-sm px-4 py-3 rounded-xl flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-[#728168] shrink-0" />
            <span>{mensagemBloqueio}</span>
          </div>
        )}

        {/* Mão de obra e margem (RN02) */}
        <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#2D254E]">
            Mão de obra e margem
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Horas de trabalho
              </span>
              <input
                type="number"
                min={0}
                step="0.5"
                disabled={bloqueado}
                value={horasTrabalho}
                onChange={(e) => setHorasTrabalho(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Valor da hora (R$)
              </span>
              <input
                type="number"
                min={0}
                step="1"
                disabled={bloqueado}
                value={valorHora}
                onChange={(e) => setValorHora(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Margem (%)
              </span>
              <input
                type="number"
                min={0}
                max={300}
                step="1"
                disabled={bloqueado}
                value={percentualMargem}
                onChange={(e) => setPercentualMargem(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>
          </div>
        </div>

        {/* Lista de materiais */}
        <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-base font-semibold text-[#2D254E]">
                Materiais
              </h3>
              <p className="text-xs text-[#728168]">
                Soma de quantidade × custo unitário para compor o custo base.
              </p>
            </div>
            {!bloqueado && (
              <button
                type="button"
                onClick={adicionarMaterial}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Adicionar material
              </button>
            )}
          </div>

          <div className="grid grid-cols-12 gap-2 text-[11px] font-medium text-[#728168] px-1">
            <span className="col-span-6">Nome</span>
            <span className="col-span-2">Qtd.</span>
            <span className="col-span-3">Unitário (R$)</span>
            <span className="col-span-1" />
          </div>

          <div className="space-y-2.5">
            {itens.map((item) => (
              <div key={item.id} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  disabled={bloqueado}
                  value={item.nome}
                  onChange={(e) => atualizarItem(item.id, 'nome', e.target.value)}
                  placeholder="Nome do material"
                  aria-label="Nome do material"
                  className="col-span-6 px-3 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                />
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={bloqueado}
                  value={item.quantidade}
                  onChange={(e) =>
                    atualizarItem(item.id, 'quantidade', Number(e.target.value))
                  }
                  aria-label="Quantidade"
                  className="col-span-2 px-2.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                />
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={bloqueado}
                  value={item.custoUnitario}
                  onChange={(e) =>
                    atualizarItem(item.id, 'custoUnitario', Number(e.target.value))
                  }
                  aria-label="Custo unitário em reais"
                  className="col-span-3 px-2.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                />
                <button
                  type="button"
                  disabled={bloqueado}
                  onClick={() => removerItem(item.id)}
                  aria-label="Remover material"
                  className="col-span-1 flex items-center justify-center p-2 text-[#728168] hover:text-[#2D254E] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {mostrarModelosMateriais && (
            <div className="pt-4 border-t border-[#E4DFEC] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#2D254E] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#D065D6]" />
                  Modelos de materiais reutilizáveis
                </span>
                {!ehPremium && (
                  <span className="text-[11px] font-medium text-[#728168] flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    Plano Premium
                  </span>
                )}
              </div>

              {!ehPremium ? (
                <p className="text-xs text-[#728168] bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg px-3 py-2.5">
                  Salve kits frequentes de materiais para preencher orçamentos em um clique no Plano Premium.
                </p>
              ) : (
                <div className="space-y-3">
                  {avisoModelo && (
                    <p className="text-xs bg-[#FAF9FC] border border-[#E4DFEC] text-[#2D254E] px-3 py-2 rounded-lg">
                      {avisoModelo}
                    </p>
                  )}

                  {modelosMateriais.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {modelosMateriais.map((modelo) => (
                        <div
                          key={modelo.id}
                          className="inline-flex items-center gap-1.5 bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg pl-2.5 pr-1.5 py-1 text-xs"
                        >
                          <button
                            type="button"
                            disabled={bloqueado}
                            onClick={() => aplicarModeloMaterial(modelo)}
                            className="font-medium text-[#2D254E] hover:text-[#D065D6] disabled:opacity-50 cursor-pointer"
                          >
                            {modelo.nome} ({modelo.itens.length})
                          </button>
                          {onExcluirModeloMaterial && !bloqueado && (
                            <button
                              type="button"
                              onClick={() => void onExcluirModeloMaterial(modelo.id)}
                              aria-label={`Excluir modelo ${modelo.nome}`}
                              className="p-1 text-[#728168] hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {!bloqueado && onSalvarModeloMaterial && (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        value={nomeNovoModelo}
                        onChange={(e) => setNomeNovoModelo(e.target.value)}
                        placeholder="Nome do modelo (ex.: Kit amigurumi padrão)"
                        className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
                      />
                      <button
                        type="button"
                        disabled={salvandoModelo}
                        onClick={handleSalvarModelo}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D254E] text-white text-xs font-medium hover:bg-[#2D254E]/90 disabled:opacity-50 cursor-pointer"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        {salvandoModelo ? 'Salvando...' : 'Salvar modelo'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Ajuste manual opcional e sinal informativo (RN02) */}
        <div className="bg-white border border-[#E4DFEC] rounded-xl p-5 space-y-4">
          <div>
            <h3 className="font-display text-base font-semibold text-[#2D254E]">
              Preço ajustado e anotação de sinal
            </h3>
            <p className="text-xs text-[#728168]">
              Se informar um preço diferente do calculado, a justificativa é obrigatória. O sinal é apenas informativo e não altera o preço.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Preço ajustado (R$)
              </span>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={bloqueado}
                value={precoAjustadoTexto}
                onChange={(e) => setPrecoAjustadoTexto(e.target.value)}
                placeholder="Vazio = usar calculado"
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>

            <label className="block sm:col-span-2">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Justificativa do ajuste {precoAjustadoNumero !== null ? '*' : '(se houver ajuste)'}
              </span>
              <input
                type="text"
                maxLength={500}
                disabled={bloqueado}
                value={justificativaAjuste}
                onChange={(e) => setJustificativaAjuste(e.target.value)}
                placeholder="Ex.: Desconto por compra recorrente ou acabamento complexo"
                className="w-full px-3 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E4DFEC]">
            <label className="block">
              <span className="block text-xs font-medium text-[#728168] mb-1">
                Sinal de entrada (R$ — informativo)
              </span>
              <input
                type="number"
                min={0}
                step="1"
                disabled={bloqueado}
                value={sinalEntrada}
                onChange={(e) => setSinalEntrada(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
              />
            </label>

            {onSalvarOrcamento && (
              <>
                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Prazo estimado (dias)
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    disabled={bloqueado}
                    value={prazoEstimadoDias}
                    onChange={(e) => setPrazoEstimadoDias(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60"
                  />
                </label>
                <label className="block">
                  <span className="block text-xs font-medium text-[#728168] mb-1">
                    Observações desta versão
                  </span>
                  <input
                    type="text"
                    maxLength={1000}
                    disabled={bloqueado}
                    value={observacoes}
                    onChange={(e) => setObservacoes(e.target.value)}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] disabled:opacity-60 focus:outline-none focus:border-[#D065D6]"
                  />
                </label>
              </>
            )}
          </div>

          {erroValidacao && (
            <p className="text-xs bg-red-50 border border-red-200 text-red-700 px-3 py-2 rounded-lg">
              {erroValidacao}
            </p>
          )}
        </div>
      </div>

      {/* Resumo calculado em tempo real */}
      <div className={`${modoCompacto ? '' : 'lg:col-span-5'}`}>
        <div className="bg-[#2D254E] text-white rounded-xl p-6 space-y-5">
          <div>
            <p className="text-xs text-white/70 mb-1">Preço final</p>
            <p className="font-display text-3xl sm:text-4xl font-semibold font-mono tabular-nums tracking-tight text-[#94D665]">
              {formatarMoedaBrl(resultado.precoFinal)}
            </p>
            {resultado.precoAjustado !== null && (
              <p className="text-xs text-white/75 mt-1">
                Ajustado manualmente (calculado: {formatarMoedaBrl(resultado.precoCalculado)})
              </p>
            )}
          </div>

          <div className="space-y-2.5 text-sm border-t border-white/15 pt-4">
            <div className="flex justify-between gap-4">
              <span className="text-white/75">
                Mão de obra ({horasTrabalho}h × {formatarMoedaBrl(valorHora)})
              </span>
              <span className="font-mono tabular-nums">
                {formatarMoedaBrl(resultado.custoMaoDeObra)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-white/75">Materiais</span>
              <span className="font-mono tabular-nums">
                {formatarMoedaBrl(resultado.custoMateriais)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-white/75">Custo base</span>
              <span className="font-mono tabular-nums font-medium">
                {formatarMoedaBrl(resultado.custoBase)}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="text-white/75">
                Preço calculado (+{percentualMargem}%)
              </span>
              <span className="font-mono tabular-nums font-medium">
                {formatarMoedaBrl(resultado.precoCalculado)}
              </span>
            </div>
            {resultado.precoAjustado !== null && (
              <div className="flex justify-between gap-4">
                <span className="text-white/75">Preço ajustado</span>
                <span className="font-mono tabular-nums font-medium text-[#D065D6]">
                  {formatarMoedaBrl(resultado.precoAjustado)}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-4 pt-2 border-t border-white/15">
              <span className="text-white/85 font-medium">Margem estimada</span>
              <span className="font-mono tabular-nums font-semibold text-[#94D665]">
                {formatarMoedaBrl(resultado.lucroLiquidoEstimado)} ({resultado.margemRealPercentual}%)
              </span>
            </div>
            {sinalSeguro > 0 && (
              <div className="flex justify-between gap-4 pt-2 border-t border-white/15 text-xs">
                <span className="text-white/75">Sinal anotado (informativo)</span>
                <span className="font-mono tabular-nums text-white">
                  {formatarMoedaBrl(sinalSeguro)}
                </span>
              </div>
            )}
          </div>

          <p className="text-xs text-white/70 leading-relaxed">
            Validade padrão de {DIAS_VALIDADE_ORCAMENTO} dias a partir do envio externo pelo artesão. Controle manual • o sistema não envia mensagens.
          </p>

          {onSalvarOrcamento && !bloqueado && (
            <button
              type="button"
              disabled={salvando}
              onClick={handleSalvar}
              className="w-full py-3 px-4 rounded-lg bg-[#94D665] text-[#2D254E] text-sm font-semibold hover:bg-[#94D665]/90 transition-colors disabled:opacity-50 cursor-pointer"
            >
              {salvando ? 'Salvando preço...' : textoBotaoSalvar}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
