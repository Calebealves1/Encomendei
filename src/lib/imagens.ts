import {
  MAX_TAMANHO_ARQUIVO_ORIGINAL_BYTES,
  MAX_TAMANHO_IMAGEM_BYTES,
  TIPOS_IMAGEM_PERMITIDOS,
  estimarBytesBase64,
  type ImagemAnexadaPayload,
} from './regras';

function inferirMimeImagem(arquivo: File): string {
  const bruto = (arquivo.type || '').toLowerCase().trim();
  if (bruto === 'image/jpg') return 'image/jpeg';
  if ((TIPOS_IMAGEM_PERMITIDOS as readonly string[]).includes(bruto)) {
    return bruto;
  }
  const nome = (arquivo.name || '').toLowerCase();
  if (nome.endsWith('.jpg') || nome.endsWith('.jpeg')) return 'image/jpeg';
  if (nome.endsWith('.png')) return 'image/png';
  if (nome.endsWith('.webp')) return 'image/webp';
  return bruto;
}

/**
 * Opção B (sem Storage): comprime a imagem no navegador para no máximo 1280px,
 * qualidade 0.7 (cerca de 100–250 KB), gerando Data URL base64 validada.
 */
export async function comprimirImagemNoNavegador(
  arquivo: File,
  maxDimensao: number = 1280,
  qualidadeInicial: number = 0.7
): Promise<ImagemAnexadaPayload> {
  const mimeOrigem = inferirMimeImagem(arquivo);
  if (!(TIPOS_IMAGEM_PERMITIDOS as readonly string[]).includes(mimeOrigem)) {
    throw new Error('Formato não suportado. Envie JPG, PNG ou WEBP.');
  }
  if (arquivo.size > MAX_TAMANHO_ARQUIVO_ORIGINAL_BYTES) {
    throw new Error('O arquivo original excede 8 MB.');
  }

  const bitmapUrl = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => {
        reject(new Error('Tempo esgotado ao carregar a imagem selecionada.'));
      }, 15000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Não foi possível ler a imagem selecionada.'));
      };
      el.src = bitmapUrl;
    });

    if (!img.width || !img.height) {
      throw new Error('A imagem selecionada possui dimensões inválidas.');
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Seu navegador não suporta processamento de imagem.');
    }

    const tipoSaida = mimeOrigem === 'image/png' ? 'image/webp' : 'image/jpeg';
    const limitesDimensao = Array.from(
      new Set([maxDimensao, 960, 720, 512].filter((d) => d <= maxDimensao || d === maxDimensao))
    );

    let mimeFinal: string = tipoSaida;
    let dataBase64 = '';
    let bytes = 0;

    for (const limiteAtual of limitesDimensao) {
      const escala = Math.min(1, limiteAtual / Math.max(img.width, img.height));
      const largura = Math.max(1, Math.round(img.width * escala));
      const altura = Math.max(1, Math.round(img.height * escala));
      canvas.width = largura;
      canvas.height = altura;
      ctx.clearRect(0, 0, largura, altura);
      ctx.drawImage(img, 0, 0, largura, altura);

      let qualidade = qualidadeInicial;
      mimeFinal = tipoSaida;
      dataBase64 = canvas.toDataURL(tipoSaida, qualidade);

      // Fallback caso o navegador não gere webp
      if (tipoSaida === 'image/webp' && !dataBase64.startsWith('data:image/webp')) {
        mimeFinal = 'image/jpeg';
        dataBase64 = canvas.toDataURL('image/jpeg', qualidade);
      }

      bytes = estimarBytesBase64(dataBase64);
      while (bytes > MAX_TAMANHO_IMAGEM_BYTES && qualidade > 0.35) {
        qualidade = Math.max(0.3, qualidade - 0.1);
        dataBase64 = canvas.toDataURL(mimeFinal, qualidade);
        bytes = estimarBytesBase64(dataBase64);
      }

      if (bytes > 0 && bytes <= MAX_TAMANHO_IMAGEM_BYTES && dataBase64.length <= 750000) {
        break;
      }
    }

    if (bytes <= 0 || bytes > MAX_TAMANHO_IMAGEM_BYTES || dataBase64.length > 750000) {
      throw new Error('A imagem comprimida ainda ficou acima de 500 KB. Tente outra foto.');
    }

    const nomeSeguro = arquivo.name.trim().slice(0, 120) || 'referencia.jpg';

    return {
      nome: nomeSeguro,
      mimeType: mimeFinal,
      tamanhoBytes: bytes,
      dataBase64,
    };
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function formatarTamanhoBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}
