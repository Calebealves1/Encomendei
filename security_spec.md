# Especificação de Segurança — Encomendei

## 1. Invariantes de Dados
1. **Isolamento de PII**: Dados de contato do artesão (`email`, `telefone`) e dados do cliente nos pedidos (`clienteNome`, `clienteEmail`, `clienteWhatsApp`) residem exclusivamente em `/artesaos/{uid}` e `/artesaos/{uid}/pedidos/{pedidoId}` (leitura restrita a `request.auth.uid == uid`). `/perfisPublicos/{uid}` nunca contém PII.
2. **Criação pública validada, limite mensal (RN01/RN06) e leitura privada**: Clientes sem conta só podem criar documentos em `/artesaos/{uid}/pedidos/{pedidoId}` (com `status: "Novo"`, `consentimentoLgpd: true`, timestamps `request.time`, vitrine `ativo == true && aceitandoPedidos == true` e cota mensal Free `< 10`), incrementando atomicamente `pedidosNoMes` em `/perfisPublicos/{uid}` e anexando `/imagens` e evento inicial `criacao` no mesmo lote atômico (`existsAfter`/`getAfter`). Leitura, listagem e alteração de pedidos permanecem estritamente bloqueadas para clientes públicos.
3. **Campos protegidos de plano e cota**: O artesão autenticado não pode alterar `plano`, `aceitandoPedidos`, `uso` ou `mesReferencia` em `/artesaos/{uid}`, nem `aceitandoPedidos` ou `plano` (nem reduzir `pedidosNoMes`) em `/perfisPublicos/{uid}`.
4. **Unicidade e imutabilidade de slug**: `/slugs/{slug}` não permite `update`, não aceita slugs reservados e exige `!exists(/slugs/$(slug))` na criação com `uid == request.auth.uid`.
5. **Máquina de estados, travamento de preço e motivo de cancelamento (RN07–RN11)**: Mudanças de status em pedidos só permitem transições válidas (`Novo -> Orçamento Enviado | Cancelado`, `Orçamento Enviado -> Aprovado | Recusado | Sem retorno | Cancelado`, `Sem retorno -> Orçamento Enviado | Aprovado | Recusado | Cancelado`, `Aprovado -> Em Produção | Cancelado`, `Em Produção -> Pronto | Cancelado`, `Pronto -> Entregue | Cancelado`). Cancelamento exige `motivoCancelamento`. Preço (`orcamentoAtual`) só pode ser alterado em `Novo`, `Orçamento Enviado` ou `Sem retorno`. Pedidos em estado terminal (`Entregue`, `Recusado`, `Cancelado`) nunca são reabertos; replicação via `pedidoOrigemId` cria um novo pedido em `Novo` respeitando a cota mensal.
6. **Imutabilidade de auditoria e versões**: `/historico/{eventoId}` e `/orcamentos/{orcamentoId}` são estritamente append-only (somente criação pelo dono; `update` e `delete` sempre negados enquanto a conta existir).

## 2. Payloads "Dirty Dozen" (Devem resultar em PERMISSION_DENIED)
1. **Auto-promoção de plano**: `update` em `/artesaos/{uid}` alterando `plano: "premium"`.
2. **Manipulação de cota**: `update` em `/artesaos/{uid}` alterando `uso: 0` ou `aceitandoPedidos: true`.
3. **Reabertura de limite público**: `update` em `/perfisPublicos/{uid}` alterando `aceitandoPedidos: true` após bloqueio.
4. **Criação de pedido inválido ou sem consentimento LGPD**: `create` em `/artesaos/{uid}/pedidos/ped-1` com `status: "Aprovado"`, `consentimentoLgpd: false`, ou com cota mensal Free já em 10 pedidos.
5. **Salto de estado no Kanban**: `update` em `/artesaos/{uid}/pedidos/{id}` mudando `status` de `"Novo"` diretamente para `"Entregue"`.
6. **Alteração após estado terminal ou preço após aprovação (RN10)**: `update` em `/artesaos/{uid}/pedidos/{id}` quando `resource.data.status == "Entregue"`, ou alterando `orcamentoAtual` quando `resource.data.status == "Aprovado"`.
7. **Edição ou exclusão de histórico**: `update` ou `delete` em `/artesaos/{uid}/pedidos/{id}/historico/{evId}`.
8. **Edição de versão de orçamento**: `update` em `/artesaos/{uid}/pedidos/{id}/orcamentos/{orcId}`.
9. **Sequestro ou sobrescrita de slug**: `create` ou `update` em `/slugs/ceramica-maria` pertencente a outro usuário.
10. **Leitura de pedidos de outro artesão**: `get` ou `list` em `/artesaos/{outroUid}/pedidos` autenticado como `uidA`.
11. **Shadow Field Injection**: `create` ou `update` em `/perfisPublicos/{uid}` injetando campo não autorizado `isVerified: true`.
12. **Timestamp falsificado e ID gigante**: `create` em `/artesaos/{uid}` com `criadoEm` no passado ou `uid` com mais de 128 caracteres.
