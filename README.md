# Plenário Caótico — TV Câmara Satírica (Multiagente)

Aplicação web multiagente que reúne o **Quarteto Caótico da Câmara** em uma Sessão Plenária ao vivo não roteirizada — com **Caos Organizado**, votação nominal em painel eletrônico, SFX de plenário, modo de rádio falado (TTS), **Modo 3h da Manhã** e **arquitetura 100% plugável** para adicionar novas personas ao debate.

## Deputados Incluídos no Quarteto Caótico
- **Dr. Valdemar "Vavá" Braga (`PMD/DF`)** — Presidente da Câmara / Centrão Raiz Analógico ([Gabinete Solo](https://gabinetedovava.pages.dev))
- **Prof. Bento Meirelles (`PSA/RJ`)** — Líder da Minoria (7 votos) / Esquerda Acadêmica & YouTube ([Gabinete Solo](https://gabinetedobento.pages.dev))
- **Dep. Prof.ª Clarice "Clá" Alencar (`PFM/SC`)** — Frente da Família & Costumes / Paradoxo Tradwife ([Gabinete Solo](https://gabinetedaclarice.pages.dev))
- **Dep. Cabo Jeremias "Tático" Santana (`PBP/GO`)** — Bancada Tática & Profética / Colete por cima do terno, Bíblia camuflada, URSAL & Shopee Tático!

## Como Adicionar uma Nova Persona Permanente (Plug-and-Play)
1. Crie um arquivo `src/shared/personas/novoDeputado.ts` implementando a interface `DeputyPersona` (`src/shared/personas/types.ts`), preenchendo `peerProfile` (`shortBio` + `achillesHeels`), `coreMind`, `plenaryStances`, `theme` e `voice`.
2. Registre a nova persona no array `CORE_DEPUTY_REGISTRY` em `src/shared/personas/registry.ts`.
3. Opcionalmente, adicione os retratos em `public/avatars/`.

Os colegas já existentes passam a reconhecer automaticamente o novo deputado (incluindo seus pontos fracos!), os schemas JSON do Orquestrador/Diretor/Votação se atualizam sozinhos e o palco TV Câmara adapta as câmeras automaticamente. Também é possível testar novas personas direto pela UI clicando em **👥 Bancada → Inserir Nova Persona**.

## Scripts
```bash
npm run dev          # Desenvolvimento local com Vite + Cloudflare Worker
npm run check        # Typecheck estrito (tsc --noEmit)
npm test             # Suíte Vitest (registry extensível, estado e Worker)
npm run build:pages  # Gera dist/pages/ (client + _worker.js)
```
