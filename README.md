# Encomendei — Plataforma de Encomendas e Orçamentos Sob Medida

Aplicação web responsiva (React + TypeScript + Vite + Tailwind CSS + Firebase/Firestore + Funções Serverless Vercel) para MEIs e artesãos que trabalham sob encomenda (costura, crochê, impressão 3D, calçados artesanais, cerâmica e oficinas autorais).

Cada artesão possui uma página pública (`/a/:slug`) com portfólio e formulário de orçamento, além de painel Kanban, calculadora de precificação versionada e modelo freemium sem comissão sobre vendas. Toda negociação e envio de orçamento ocorrem **fora do sistema** — o Encomendei nunca envia mensagens nem redireciona para WhatsApp ou e-mail.

---

## Rastreabilidade das Regras de Negócio (`RN01`–`RN11`)

| Regra | Descrição oficial resumida | Arquivo | Função / Símbolo principal |
| :--- | :--- | :--- | :--- |
| **RN01** | Plano Free: 10 pedidos/mês (status `Novo` ou posterior, incluindo `Recusado`, `Sem retorno` e `Cancelado`). Zera no dia 1º (`America/Bahia`). Premium ilimitado. | `src/lib/regras.ts` | `LIMITE_PEDIDOS_FREE`, `obterMesReferenciaBahia`, `contarPedidosRegistradosNoMes`, `verificarLimitePlano` |
| **RN02** | Preço: mão de obra = horas × valor/hora; materiais = Σ(qtd × unitário); base = mão de obra + materiais; calculado = base × (1 + margem%/100); final = ajustado (com justificativa obrigatória) ou calculado. Sinal é apenas informativo. | `src/lib/regras.ts` / `src/components/CalculadoraOrcamento.tsx` | `calcularOrcamentoArtesanal`, `CalculadoraOrcamento` |
| **RN03** | Comunicação 100% externa: sem envio de mensagens, links `wa.me`/`mailto` ou redirecionamentos. Status só vai para `Orçamento Enviado` ao mover o card. | `src/lib/regras.ts` / `src/components/ModalDetalhePedido.tsx` | `AVISO_CONTROLE_MANUAL`, `alterarStatus` |
| **RN04** | Máquina de estados exata; transições inválidas exibem `"Esta mudança de status não é permitida"`. | `src/lib/regras.ts` / `firestore.rules` | `TRANSICOES_RN04`, `podeTransicionarStatus`, `isValidStatusTransition` |
| **RN05** | Sem comissão sobre vendas; apenas assinatura (`Free` gratuito / `Premium` R$ 19,00/mês). | `src/lib/regras.ts` | `PRECO_PREMIUM_MENSAL`, `PLANOS` |
| **RN06** | Limite atingido bloqueia novos pedidos; visitante vê `"Este artesão não está recebendo novos pedidos no momento"`; artesão vê aviso com opção de migrar para o Premium. | `src/lib/regras.ts` / `src/pages/PaginaPublicaArtesao.tsx` / `src/pages/PainelArtesao.tsx` | `MENSAGEM_LIMITE_PUBLICO`, `verificarLimitePlano` |
| **RN07** | Orçamento enviado tem validade de 7 dias; após expirar sem resposta vai automaticamente para `Sem retorno`. | `src/lib/regras.ts` / `src/pages/PainelArtesao.tsx` | `DIAS_VALIDADE_ORCAMENTO`, `estaOrcamentoExpirado`, `diasRestantesValidade` |
| **RN08** | Cancelamento manual antes de `Entregue`, com motivo obrigatório; estado final. | `src/pages/PainelArtesao.tsx` / `src/components/ModalDetalhePedido.tsx` / `firestore.rules` | `executarMudancaStatus`, `alterarStatus` |
| **RN09** | Resultado da negociação (`Aprovado` ou `Recusado`) registrado manualmente pelo artesão no Kanban. | `src/pages/PainelArtesao.tsx` / `src/components/ModalDetalhePedido.tsx` | `obterTransicoesManuais`, `executarMudancaStatus` |
| **RN10** | Alteração de preço permitida apenas em `Novo`, `Orçamento Enviado` e `Sem retorno` com histórico de versões; bloqueada após `Aprovado`. | `src/lib/regras.ts` / `src/components/ModalDetalhePedido.tsx` | `podeEditarPreco`, `proximaVersaoOrcamento`, `salvarNovaVersaoOrcamento` |
| **RN11** | Pedidos encerrados (`Entregue`, `Recusado`, `Cancelado`) nunca reabrem; ação `"Criar novo pedido a partir deste"` replica em `Novo` e consome cota. | `src/pages/PainelArtesao.tsx` | `ehStatusTerminal`, `handleClonarPedido` |

---

## Regras Técnicas (fora do documento de negócio)

- **`RT-SLUG`**: Validação e reserva única de URL pública (`/a/:slug`) na coleção `/slugs/{slug}`, com bloqueio de nomes reservados e imutabilidade de sobrescrita (`validarSlug`, `normalizarSlug` em `src/lib/regras.ts`).
- **`RT-LGPD`**: Consentimento explícito obrigatório com carimbo de data (`request.time`) e versão da política (`1.0`) no envio do pedido público (`validarConsentimentoLgpd` em `src/lib/regras.ts`, página `/privacidade`).
- **`RT-IMAGENS`**: Máximo de **3 imagens por pedido** (`MAX_IMAGENS_POR_PEDIDO = 3`) nos formatos `JPG`, `PNG` ou `WEBP`, comprimidas no navegador para até 1280 px e 500 KB (`validarListaImagensPedido` em `src/lib/regras.ts` e `comprimirImagemNoNavegador` em `src/lib/imagens.ts`).
- **`RT-EXPURGO`**: Rotina de expurgo LGPD para pedidos encerrados há mais de 12 meses (`estaElegivelParaExpurgo` em `src/lib/regras.ts`), anonimizando dados pessoais e removendo imagens anexadas via cron diário (`/api/cron/expurgo`) ou verificação manual no painel.

---

## Endpoints e Estrutura do Projeto

- `/src` — Front-end React + TypeScript + Vite + Tailwind CSS + React Router
  - `/src/lib/firebase.ts` — Inicialização do Firebase Web SDK (`Auth` + `Firestore` com `firestoreDatabaseId`)
  - `/src/lib/regras.ts` — Regras puras `RN01`–`RN11`, regras técnicas `RT-*`, validação de contato único (`telefone`, `email`, `rede_social`) e calculadora
  - `/src/lib/imagens.ts` — Compressão de imagens no navegador
- `/api` — Funções Serverless
  - `POST /api/criar-pedido` — Valida campos, contato único, consentimento LGPD, até 3 imagens e cota mensal (`America/Bahia`) em transação
  - `GET /api/pagina/[slug]` — Retorna perfil público (sem PII) e portfólio do ateliê
  - `POST /api/excluir-conta` — Verifica token Bearer e exclui conta, portfólio, pedidos, modelos e usuário no Firebase Auth
  - `GET /api/cron/expurgo` — Rotina diária LGPD (`RT-EXPURGO`) para anonimizar pedidos encerrados há mais de 12 meses
- `firestore.rules`, `firestore.indexes.json` e `firebase-blueprint.json` — Esquema, regras de segurança e índices compostos do Cloud Firestore
- `vercel.json` — Rewrites de SPA e agendamento do cron diário (`/api/cron/expurgo`)

---

## Variáveis de Ambiente

Consulte `.env.example`:

- **Runtime / Servidor (nunca expor com `VITE_`)**:
  - `GEMINI_API_KEY` (opcional, runtime AI Studio)
  - `APP_URL`
  - `FIREBASE_PROJECT_ID`
  - `FIREBASE_CLIENT_EMAIL`
  - `FIREBASE_PRIVATE_KEY`
  - `FIREBASE_DATABASE_ID`
  - `CRON_SECRET` (segredo de autorização para `GET /api/cron/expurgo`)
- **Front-end público (`VITE_FIREBASE_*` — opcional quando `firebase-applet-config.json` está presente)**:
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_DATABASE_ID`

---

## Testes e Deploy

1. **Testes unitários e verificação de tipos**:
   ```bash
   npm run lint
   npm test
   npx eslint firestore.rules
   npm run build
   ```
2. **Deploy das regras e índices no Firebase**:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes
   ```
3. **Deploy na Vercel**: importe o repositório com preset **Vite**, configure as variáveis acima no painel do projeto e publique.
