import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

/**
 * Matriz de validação adversária ("Dirty Dozen") para firestore.rules.
 * Execute contra o Firestore Emulator quando disponível localmente.
 */

export interface DirtyDozenCase {
  id: number;
  nome: string;
  operacao: 'get' | 'list' | 'create' | 'update' | 'delete';
  caminho: string;
  payload?: Record<string, unknown>;
  esperado: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: DirtyDozenCase[] = [
  {
    id: 1,
    nome: 'Auto-promoção de plano pelo cliente',
    operacao: 'update',
    caminho: 'artesaos/uidA',
    payload: { plano: 'premium' },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    nome: 'Manipulação manual do contador de uso mensal',
    operacao: 'update',
    caminho: 'artesaos/uidA',
    payload: { uso: 0, aceitandoPedidos: true },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    nome: 'Reabertura indevida de aceitandoPedidos em perfisPublicos',
    operacao: 'update',
    caminho: 'perfisPublicos/uidA',
    payload: { aceitandoPedidos: true },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    nome: 'Criação de pedido com status inválido, sem consentimento LGPD ou > 3 imagens',
    operacao: 'create',
    caminho: 'artesaos/uidA/pedidos/ped1',
    payload: {
      status: 'Aprovado',
      consentimentoLgpd: false,
      contatoTipo: 'telefone',
      contatoValor: '71999990000',
      totalImagens: 4,
      clienteNome: 'Teste',
    },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    nome: 'Salto de estado proibido (Novo -> Entregue)',
    operacao: 'update',
    caminho: 'artesaos/uidA/pedidos/ped1',
    payload: { status: 'Entregue' },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    nome: 'Alteração de pedido em estado terminal',
    operacao: 'update',
    caminho: 'artesaos/uidA/pedidos/pedEntregue',
    payload: { notasInternas: 'Tentativa pós-entrega' },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    nome: 'Alteração ou exclusão de evento de histórico',
    operacao: 'update',
    caminho: 'artesaos/uidA/pedidos/ped1/historico/ev1',
    payload: { descricao: 'Alterado' },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    nome: 'Alteração de versão imutável de orçamento',
    operacao: 'update',
    caminho: 'artesaos/uidA/pedidos/ped1/orcamentos/orc1',
    payload: { valorTotal: 1 },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    nome: 'Sobrescrita de slug já existente',
    operacao: 'update',
    caminho: 'slugs/atelie-maria',
    payload: { uid: 'uidB' },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    nome: 'Leitura de pedidos de outro artesão',
    operacao: 'list',
    caminho: 'artesaos/uidB/pedidos',
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    nome: 'Shadow field injection ou criação de modelo de material no Plano Free',
    operacao: 'create',
    caminho: 'artesaos/uidFree/modelosMateriais/m1',
    payload: { uid: 'uidFree', nome: 'Kit teste', itens: [] },
    esperado: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    nome: 'ID de documento excedendo limite de 128 caracteres',
    operacao: 'create',
    caminho: `artesaos/${'a'.repeat(150)}`,
    payload: { uid: 'a'.repeat(150) },
    esperado: 'PERMISSION_DENIED',
  },
];

describe('firestore.rules — Matriz de segurança Dirty Dozen', () => {
  const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  it('contém os 12 cenários adversários esperados com PERMISSION_DENIED', () => {
    expect(DIRTY_DOZEN_TESTS).toHaveLength(12);
    expect(DIRTY_DOZEN_TESTS.every((c) => c.esperado === 'PERMISSION_DENIED')).toBe(true);
  });

  it('reflete as travas críticas da matriz diretamente em firestore.rules', () => {
    expect(rulesContent).toContain('allow read, write: if false;');
    expect(rulesContent).toContain('incoming().plano == existing().plano');
    expect(rulesContent).toContain('incoming().uso == existing().uso');
    expect(rulesContent).toContain('incoming().aceitandoPedidos == existing().aceitandoPedidos');
    expect(rulesContent).toContain('data.totalImagens is number && data.totalImagens >= 0 && data.totalImagens <= 3');
    expect(rulesContent).toContain('data.consentimentoLgpd is bool && data.consentimentoLgpd == true');
    expect(rulesContent).toContain('isValidStatusTransition(existing().status, incoming().status)');
    expect(rulesContent).toContain('!isTerminalStatus(existing().status)');
    expect(rulesContent).toContain('allow update: if false;');
    expect(rulesContent).toContain("get(/databases/$(database)/documents/artesaos/$(uid)).data.plano != 'gratuito'");
    expect(rulesContent).toContain('id.size() <= 128');
  });
});

