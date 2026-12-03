import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { comprimirImagemNoNavegador } from '../lib/imagens';

export interface ItemPortfolioPayload {
  titulo: string;
  categoria: string;
  descricao: string;
  tempoProducaoDias: number;
  precoReferencia: number;
  imagemBase64: string;
}

interface FormItemPortfolioProps {
  itemEmEdicao?: {
    id: string;
    titulo: string;
    categoria: string;
    descricao?: string;
    tempoProducaoDias: number;
    precoReferencia: number;
    imagemBase64: string;
  } | null;
  categoriasSugeridas?: string[];
  categoriaPadrao?: string;
  salvando?: boolean;
  mensagemSucesso?: string | null;
  erroExterno?: string | null;
  aoCancelarEdicao?: () => void;
  aoSalvar: (payload: ItemPortfolioPayload) => Promise<void>;
}

export function FormItemPortfolio({
  itemEmEdicao = null,
  categoriasSugeridas = [],
  categoriaPadrao = '',
  salvando = false,
  mensagemSucesso = null,
  erroExterno = null,
  aoCancelarEdicao,
  aoSalvar,
}: FormItemPortfolioProps) {
  const [titulo, setTitulo] = useState('');
  const [categoria, setCategoria] = useState(categoriaPadrao);
  const [descricao, setDescricao] = useState('');
  const [tempoProducaoDias, setTempoProducaoDias] = useState(14);
  const [precoReferencia, setPrecoReferencia] = useState(250);
  const [imagemBase64, setImagemBase64] = useState('');
  const [comprimindo, setComprimindo] = useState(false);
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false);
  const [erroLocal, setErroLocal] = useState<string | null>(null);

  useEffect(() => {
    setErroLocal(null);
    if (itemEmEdicao) {
      setTitulo(itemEmEdicao.titulo);
      setCategoria(itemEmEdicao.categoria);
      setDescricao(itemEmEdicao.descricao || '');
      setTempoProducaoDias(itemEmEdicao.tempoProducaoDias);
      setPrecoReferencia(itemEmEdicao.precoReferencia);
      setImagemBase64(itemEmEdicao.imagemBase64);
    } else {
      setTitulo('');
      setCategoria(categoriaPadrao || categoriasSugeridas[0] || '');
      setDescricao('');
      setTempoProducaoDias(14);
      setPrecoReferencia(250);
      setImagemBase64('');
    }
  }, [itemEmEdicao, categoriaPadrao, categoriasSugeridas]);

  const processarArquivo = async (file: File | undefined) => {
    if (!file) return;
    setErroLocal(null);
    setComprimindo(true);
    try {
      const comp = await comprimirImagemNoNavegador(file, 1280, 0.7);
      if (comp.dataBase64.length > 750000) {
        setErroLocal('A foto comprimida ainda ficou muito pesada. Escolha outra imagem.');
        return;
      }
      setImagemBase64(comp.dataBase64);
    } catch (err) {
      setErroLocal(err instanceof Error ? err.message : 'Erro ao processar a foto.');
    } finally {
      setComprimindo(false);
    }
  };

  const handleSelecionarArquivo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    void processarArquivo(file);
  };

  const handleDropArquivo = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setArrastandoArquivo(false);
    const file = e.dataTransfer.files?.[0];
    void processarArquivo(file);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErroLocal(null);

    if (!imagemBase64) {
      setErroLocal('Selecione uma foto da peça para publicar no portfólio.');
      return;
    }

    const tituloLimpo = titulo.trim().slice(0, 80);
    if (tituloLimpo.length < 2) {
      setErroLocal('Informe o nome da peça com pelo menos 2 caracteres.');
      return;
    }

    const categoriaLimpa = (categoria.trim() || categoriaPadrao || 'Sob medida').slice(0, 40);
    if (categoriaLimpa.length < 2) {
      setErroLocal('Informe a categoria com pelo menos 2 caracteres.');
      return;
    }

    const prazoSeguro = Math.max(1, Math.min(365, Math.round(Number(tempoProducaoDias) || 14)));
    const precoSeguro = Math.max(0, Math.min(1000000, Number(precoReferencia) || 0));

    await aoSalvar({
      titulo: tituloLimpo,
      categoria: categoriaLimpa,
      descricao: descricao.trim().slice(0, 400),
      tempoProducaoDias: prazoSeguro,
      precoReferencia: precoSeguro,
      imagemBase64,
    });

    if (!itemEmEdicao) {
      setTitulo('');
      setDescricao('');
      setImagemBase64('');
    }
  };

  const erroExibir = erroLocal || erroExterno;
  const sugestoesUnicas = Array.from(
    new Set(categoriasSugeridas.map((c) => c.trim()).filter(Boolean))
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#2D254E]">
            {itemEmEdicao ? 'Editar peça do portfólio' : 'Adicionar peça ao portfólio'}
          </h2>
          <p className="text-xs text-[#728168] mt-0.5">
            Envie foto, título e descrição para exibir seu trabalho na página pública.
          </p>
        </div>
        {itemEmEdicao && aoCancelarEdicao && (
          <button
            type="button"
            onClick={aoCancelarEdicao}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#E4DFEC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Cancelar edição
          </button>
        )}
      </div>

      {mensagemSucesso && (
        <p className="text-xs bg-[#94D665]/25 border border-[#94D665] text-[#2D254E] px-3.5 py-2.5 rounded-lg">
          {mensagemSucesso}
        </p>
      )}

      {erroExibir && (
        <p className="text-xs bg-red-50 border border-red-200 text-red-700 px-3.5 py-2.5 rounded-lg">
          {erroExibir}
        </p>
      )}

      {/* Área de upload / pré-visualização da foto */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-[#728168]">
          Foto da peça *
        </span>
        {imagemBase64 ? (
          <div className="space-y-2.5">
            <div className="relative aspect-4/3 bg-[#F4F2F7] border border-[#E4DFEC] rounded-xl overflow-hidden">
              <img
                src={imagemBase64}
                alt={titulo || 'Pré-visualização da peça'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E4DFEC] bg-[#FAF9FC] text-xs font-medium text-[#2D254E] hover:bg-[#F4F2F7] whitespace-nowrap shrink-0 cursor-pointer">
                <ImagePlus className="w-3.5 h-3.5" />
                {comprimindo ? 'Comprimindo...' : 'Trocar foto'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={comprimindo || salvando}
                  onChange={handleSelecionarArquivo}
                  className="sr-only"
                />
              </label>
              <button
                type="button"
                disabled={salvando}
                onClick={() => setImagemBase64('')}
                className="text-xs text-[#728168] hover:text-red-600 cursor-pointer"
              >
                Remover foto
              </button>
            </div>
          </div>
        ) : (
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setArrastandoArquivo(true);
            }}
            onDragLeave={() => setArrastandoArquivo(false)}
            onDrop={handleDropArquivo}
            className={`flex flex-col items-center justify-center gap-2 border border-dashed rounded-xl px-4 py-7 text-center transition-colors cursor-pointer ${
              arrastandoArquivo
                ? 'border-[#D065D6] bg-[#D065D6]/5'
                : 'border-[#E4DFEC] bg-[#FAF9FC] hover:border-[#D065D6]'
            }`}
          >
            <ImagePlus className="w-6 h-6 text-[#2D254E]" />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-[#2D254E]">
                {comprimindo ? 'Comprimindo imagem...' : 'Clique para enviar ou arraste uma foto aqui'}
              </p>
              <p className="text-[11px] text-[#728168]">
                JPG, PNG ou WEBP · compressão automática para carregamento rápido
              </p>
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={comprimindo || salvando}
              onChange={handleSelecionarArquivo}
              className="sr-only"
            />
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <label className="block">
          <span className="block text-xs font-medium text-[#728168] mb-1">
            Título da peça *
          </span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={80}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Vaso em grés esmaltado"
            className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#728168] mb-1">
            Categoria *
          </span>
          <input
            type="text"
            required
            minLength={2}
            maxLength={40}
            list="portfolio-categorias-sugeridas"
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            placeholder="Ex.: Cerâmica autoral"
            className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
          />
          {sugestoesUnicas.length > 0 && (
            <datalist id="portfolio-categorias-sugeridas">
              {sugestoesUnicas.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          )}
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#728168] mb-1">
            Prazo médio de produção (dias)
          </span>
          <input
            type="number"
            min={1}
            max={365}
            value={tempoProducaoDias}
            onChange={(e) => setTempoProducaoDias(Number(e.target.value))}
            className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
          />
        </label>

        <label className="block">
          <span className="block text-xs font-medium text-[#728168] mb-1">
            Preço de referência (R$)
          </span>
          <input
            type="number"
            min={0}
            step="10"
            value={precoReferencia}
            onChange={(e) => setPrecoReferencia(Number(e.target.value))}
            className="w-full px-3.5 py-2 text-sm font-mono tabular-nums bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
          />
        </label>
      </div>

      <label className="block">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-xs font-medium text-[#728168]">
            Descrição da peça (materiais, medidas e acabamento)
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#728168]">
            {descricao.length}/400
          </span>
        </div>
        <textarea
          rows={3}
          maxLength={400}
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Descreva materiais usados, dimensões aproximadas e possibilidades de personalização..."
          className="w-full px-3.5 py-2 text-sm bg-[#FAF9FC] border border-[#E4DFEC] rounded-lg text-[#2D254E] focus:outline-none focus:border-[#D065D6]"
        />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={salvando || comprimindo}
          className="px-5 py-2.5 rounded-lg bg-[#2D254E] text-white text-sm font-semibold hover:bg-[#2D254E]/90 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {salvando
            ? itemEmEdicao
              ? 'Salvando alterações...'
              : 'Publicando...'
            : itemEmEdicao
              ? 'Salvar alterações'
              : 'Publicar no portfólio'}
        </button>
      </div>
    </form>
  );
}
