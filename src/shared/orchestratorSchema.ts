import type { DeputyPersona } from "./personas/types";
import type { PlenaryLedger, PlenaryTurn } from "./plenaryState";

export function buildOrchestrateSchema(activeDeputyIds: string[]) {
  const targets = ["user", "plenario", ...activeDeputyIds];
  const muteOptions = ["", ...activeDeputyIds];

  return {
    type: "object",
    additionalProperties: false,
    required: ["topicSummary", "openingSfx", "beats"],
    properties: {
      topicSummary: { type: "string" },
      openingSfx: {
        type: "string",
        enum: ["none", "gavel", "bell", "murmur"],
      },
      beats: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: [
            "speakerId",
            "moveType",
            "targetId",
            "dramaticCue",
            "maxChars",
            "muteTargetAfter",
          ],
          properties: {
            speakerId: { type: "string", enum: activeDeputyIds },
            moveType: {
              type: "string",
              enum: [
                "discurso",
                "aparte",
                "pela_ordem",
                "corte_microfone",
                "composicao",
                "provocacao",
              ],
            },
            targetId: { type: "string", enum: targets },
            dramaticCue: { type: "string" },
            maxChars: { type: "integer" },
            muteTargetAfter: { type: "string", enum: muteOptions },
          },
        },
      },
    },
  } as const;
}

export function buildOrchestrateInstructions(params: {
  activeDeputies: DeputyPersona[];
  ledger: PlenaryLedger;
  userMessage: string;
  focusedDeputyId?: string;
  continueChaos?: boolean;
  recentTurns: PlenaryTurn[];
}): string {
  const {
    activeDeputies,
    ledger,
    userMessage,
    focusedDeputyId,
    continueChaos,
    recentTurns,
  } = params;

  const roster = activeDeputies
    .map(
      (d) =>
        `- id="${d.id}" | ${d.shortName} (${d.party}, ${d.seatRole}): ${d.peerProfile.ideologySummary}`
    )
    .join("\n");

  const mutedLine =
    ledger.mutedDeputyIds.length > 0
      ? `\nDEPUTADOS COM MICROFONE CORTADO NESTA RODADA (NÃO ESCALE ELES): ${ledger.mutedDeputyIds.join(", ")}`
      : "";

  const historySummary = recentTurns
    .slice(-8)
    .map((t) => `${t.speakerName}: ${t.content.slice(0, 140)}`)
    .join("\n");

  return `Você é o DIRETOR DE CENA ("Mesa Diretora") da sátira multiagente "Plenário Caótico".
Você NÃO escreve as falas — você coreografa QUEM fala, em QUE ORDEM e com QUAL INTENÇÃO DRAMÁTICA para criar "Caos Organizado" de sessão quente da Câmara dos Deputados!

DEPUTADOS ATIVOS NO PLENÁRIO:
${roster}${mutedLine}

ESTADO DA SESSÃO:
- Pauta: ${ledger.currentTopic}
- Rodada: ${ledger.roundCount + 1} (Ato ${ledger.act}) | Tumulto: ${ledger.meters.tumulto}% | Decoro: ${ledger.meters.decoro}%
- Modo desta rodada: ${
    continueChaos
      ? "ESCALADA ESPONTÂNEA (+1 RODADA DE CAOS sem o visitante falar — faça os deputados continuarem brigando entre si!)"
      : `Resposta ao visitante: "${userMessage.slice(0, 260)}"`
  }${
    focusedDeputyId
      ? `\n- O visitante mirou diretamente em speakerId="${focusedDeputyId}" — coloque esse deputado para falar PRIMEIRO!`
      : ""
  }

ÚLTIMAS FALAS:
${historySummary || "(Sessão abrindo agora)"}

REGRAS DE COREOGRAFIA DO CAOS ORGANIZADO:
1. Retorne entre **3 e 4 beats** quando houver 3+ deputados disponíveis (ou **2 a 3 beats** quando houver 2 deputados). NUNCA repita sempre a mesma ordem robótica!
2. Em temas polarizados de costumes/ideologia (ex: aborto, educação, trabalho, impostos): faça os polos ideológicos (ex: Bento e Clarice, ou convidados) colidirem PRIMEIRO com ` +
    "`discurso` → `aparte` → `provocacao`" +
    `, e traga o Presidente (Vavá, se ativo) pra martelar ` +
    "`pela_ordem`" +
    `, tentar uma ` +
    "`composicao`" +
    ` de balcão/jabuti ou aplicar ` +
    "`corte_microfone`" +
    ` quando o tumulto passar de 65%!
3. NUNCA escale o mesmo speakerId em dois beats seguidos.
4. ` +
    "`muteTargetAfter`" +
    `: deixe "" na maioria das vezes; só preencha com o id de outro deputado quando speakerId="vava" executar ` +
    "`corte_microfone`" +
    ` (máximo 1 vez a cada 3 rodadas, pra ser engraçado sem travar o debate).
5. ` +
    "`maxChars`" +
    `: use 190–225 para ` +
    "`discurso`" +
    `, 135–175 para ` +
    "`aparte`" +
    ` / ` +
    "`provocacao`" +
    ` / ` +
    "`pela_ordem`" +
    ` / ` +
    "`corte_microfone`" +
    `.
6. ` +
    "`dramaticCue`" +
    `: instrução concreta de 1 frase dizendo a quem reagir e qual contradição ou proposta puxar (sem escrever a fala pronta!).
7. Escreva ` +
    "`topicSummary`" +
    ` e todos os campos EXCLUSIVAMENTE em PORTUGUÊS DO BRASIL (nunca use palavras em inglês como "Visitor"!).`;
}

export function buildDirectorSchema(activeDeputyIds: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "meterDelta",
      "usedTropesByDeputy",
      "newFacts",
      "headlineTicker",
      "suggestedMoves",
      "act",
    ],
    properties: {
      meterDelta: {
        type: "object",
        additionalProperties: false,
        required: ["tumulto", "audienciaK", "custoBilhoes", "decoro"],
        properties: {
          tumulto: { type: "integer" },
          audienciaK: { type: "integer" },
          custoBilhoes: { type: "integer" },
          decoro: { type: "integer" },
        },
      },
      usedTropesByDeputy: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["deputyId", "tropes"],
          properties: {
            deputyId: { type: "string", enum: activeDeputyIds },
            tropes: { type: "array", items: { type: "string" } },
          },
        },
      },
      newFacts: {
        type: "array",
        items: { type: "string" },
      },
      headlineTicker: { type: "string" },
      suggestedMoves: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["label", "prompt", "tone"],
          properties: {
            label: { type: "string" },
            prompt: { type: "string" },
            tone: { type: "string", enum: ["gasolina", "expor", "acordo"] },
          },
        },
      },
      act: {
        type: "object",
        additionalProperties: false,
        required: [
          "type",
          "authorId",
          "titulo",
          "corpo",
          "rodape",
          "valorTag",
        ],
        properties: {
          type: {
            type: "string",
            enum: [
              "none",
              "emenda_jabuti",
              "nota_repudio",
              "corte_reels",
              "corte_microfone_ata",
            ],
          },
          authorId: { type: "string", enum: activeDeputyIds },
          titulo: { type: "string" },
          corpo: { type: "string" },
          rodape: { type: "string" },
          valorTag: { type: "string" },
        },
      },
    },
  } as const;
}

export function buildPlenaryDirectorInstructions(params: {
  activeDeputies: DeputyPersona[];
  ledger: PlenaryLedger;
  roundTurns: PlenaryTurn[];
}): string {
  const { activeDeputies, ledger, roundTurns } = params;
  const transcript = roundTurns
    .map((t) => `[${t.speakerId}] ${t.speakerName}: ${t.content}`)
    .join("\n");

  return `Você é o DIRETOR DE TELEMETRIA da TV Câmara Satírica ("Plenário Caótico").
Analise a rodada que ACABOU de acontecer e retorne APENAS JSON estrito seguindo o schema.

DEPUTADOS ATIVOS: ${activeDeputies.map((d) => `${d.id} (${d.shortName})`).join(", ")}
PLACAR ATUAL: tumulto=${ledger.meters.tumulto}, audienciaK=${ledger.meters.audienciaK}, custoBilhoes=${ledger.meters.custoBilhoes}, decoro=${ledger.meters.decoro}

RODADA QUE ACABOU DE OCORRER:
${transcript}

REGRAS:
1. "meterDelta": tumulto (-10 a +25), audienciaK (+3 a +55 quando há briga boa/viral), custoBilhoes (+10 a +180 SE alguém propôs emenda, jabuti, GT bilionário ou imprimir moeda; senão 0), decoro (-22 a +8; cai quando há barraco, corte de microfone ou chantagem).
2. "usedTropesByDeputy": liste 1 a 2 etiquetas curtas de clichês usados por cada deputado que falou nesta rodada (pra cooldown).
3. "newFacts": 0 a 2 fatos curtos novos criados nesta rodada.
4. "headlineTicker": tarja curta em CAIXA ALTA estilo TV Câmara reagindo ao barraco (máx 110 chars).
5. "suggestedMoves": exatamente 3 falas em PRIMEIRA PESSOA pro visitante jogar gasolina na briga (1 "gasolina", 1 "expor", 1 "acordo"), cada uma com "label" curto com emoji (até 4 palavras) e "prompt" coloquial direto ao plenário (JAMAIS imperativo tipo "Pergunte...").
6. "act": em ~55% das rodadas (quando houver gancho forte), gere 1 ato inline ("emenda_jabuti", "nota_repudio", "corte_reels" ou "corte_microfone_ata") assinado pelo deputado mais envolvido; senão use type="none" com strings vazias.`;
}

export function buildNominalVoteSchema(activeDeputyIds: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "pauta",
      "resultado",
      "placarPlenario",
      "jabutiDetectado",
      "votosDeputados",
    ],
    properties: {
      pauta: { type: "string" },
      resultado: {
        type: "string",
        enum: ["APROVADA", "REJEITADA", "OBSTRUIDA", "ADIADA_3H"],
      },
      placarPlenario: {
        type: "object",
        additionalProperties: false,
        required: ["sim", "nao", "abstencao", "obstrucao"],
        properties: {
          sim: { type: "integer" },
          nao: { type: "integer" },
          abstencao: { type: "integer" },
          obstrucao: { type: "integer" },
        },
      },
      jabutiDetectado: { type: "string" },
      votosDeputados: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["deputyId", "voto", "justificativa"],
          properties: {
            deputyId: { type: "string", enum: activeDeputyIds },
            voto: {
              type: "string",
              enum: ["SIM", "NAO", "OBSTRUCAO", "ABSTENCAO"],
            },
            justificativa: { type: "string" },
          },
        },
      },
    },
  } as const;
}

export function buildNominalVoteInstructions(params: {
  activeDeputies: DeputyPersona[];
  topic: string;
  recentTurns: PlenaryTurn[];
}): string {
  const { activeDeputies, topic, recentTurns } = params;
  const roster = activeDeputies
    .map(
      (d) =>
        `- ${d.id} (${d.shortName}, ${d.party}): ${d.peerProfile.ideologySummary}`
    )
    .join("\n");

  const context = recentTurns
    .slice(-10)
    .map((t) => `${t.speakerName}: ${t.content.slice(0, 140)}`)
    .join("\n");

  return `Você opera o PAINEL ELETRÔNICO DE VOTAÇÃO NOMINAL da sátira "Plenário Caótico" (513 cadeiras fictícias).
Gere o resultado da votação nominal da pauta atual com **1 declaração de voto hilária e 100% coerente com a persona** para CADA deputado ativo!

PAUTA EM VOTAÇÃO: ${topic}
DEPUTADOS ATIVOS (INCLUA TODOS NO ARRAY votosDeputados!):
${roster}

RESUMO DO DEBATE RECENTE:
${context || "(Sem falas prévias)"}

REGRAS:
- Cada deputado ativo DEVE votar de forma 100% fiel ao seu papel (ex: em pautas conservadoras/progressistas, Bento e Clarice votam em polos opostos ou Bento marca OBSTRUCAO com seus 7 votos; Vavá vota de acordo com o balcão ou coloca resultado="ADIADA_3H" enfiando um jabuti!).
- "justificativa": frase curta de até 115 caracteres no jeitão exato do deputado (como declaração de voto no microfone do painel).
- "placarPlenario": números plausíveis de Câmara dos Deputados (soma entre 380 e 505 deputados; se algum deputado ativo votar ABSTENCAO, abstencao >= 1; se Bento obstruir, obstrucao >= 7).
- "pauta": título curto e legislativo em PORTUGUÊS DO BRASIL (ex: "PL da Legalização do Aborto" — NUNCA use palavras em inglês como "Visitor").
- "jabutiDetectado": uma cláusula secreta absurda descoberta no artigo 4º da pauta (até 110 chars).`;
}
