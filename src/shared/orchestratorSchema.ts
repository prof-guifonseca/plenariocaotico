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
        enum: ["none", "gavel", "bell", "murmur", "whistle", "crowd"],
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
            "stageEvent",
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
            stageEvent: { type: "string" },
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

  return `Você é o SHOWRUNNER DE COMÉDIA ("Mesa Diretora") da sátira política multiagente "Plenário Caótico" (estilo Porta dos Fundos / TV Câmara às 3h da manhã!).
Você NÃO escreve as falas — você coreografa uma sequência HILÁRIA e CAÓTICA de **3 a 4 turnos** onde os deputados se interrompem, se traem, disputam câmera e expõem as hipocrisias uns dos outros!

DEPUTADOS ATIVOS NO PLENÁRIO:
${roster}${mutedLine}

ESTADO DA SESSÃO:
- Pauta: ${ledger.currentTopic}
- Clima: ${
    ledger.madrugadaMode
      ? "🌙 MODO 3H DA MANHÃ (BAIXARIA PARLAMENTAR MÁXIMA — escale 4 beats explosivos, alianças tóxicas, chantagem ao vivo e rubricas hilárias!)"
      : "📺 TV Câmara Ao Vivo (Caos Organizado — 3 a 4 beats rápidos e afiados)"
  }
- Rodada: ${ledger.roundCount + 1} (Ato ${ledger.act}) | Tumulto: ${ledger.meters.tumulto}% | Decoro: ${ledger.meters.decoro}%
- Gatilho: ${
    continueChaos
      ? "ESCALADA ESPONTÂNEA (+1 RODADA DE CAOS sem o visitante falar — faça os deputados se engalfinharem entre si!)"
      : `Nova fala do visitante: "${userMessage.slice(0, 260)}"`
  }${
    focusedDeputyId
      ? `\n- O visitante mirou diretamente em speakerId="${focusedDeputyId}" — coloque esse deputado PRIMEIRO!`
      : ""
  }

ÚLTIMAS FALAS:
${historySummary || "(Sessão abrindo agora)"}

PADRÕES DE COMÉDIA QUE FUNCIONAM COMO OURO (VARIE ENTRE AS RODADAS!):
- **Confronto Ideológico + Aliança Tóxica:** Bento lança proposta burocrática delirante → Clarice corta com deboche doce + Escola de Frankfurt → Cabo Jeremias concorda 1 segundo contra Bento e logo briga com Clarice por câmera/protagonismo → Vavá martela tentando comprar o Cabo com estande de tiro em Goiás e enfiar jabuti!
- **Suborno ao Vivo na Tribuna:** Cabo Jeremias banca o xerife incorruptível no megafone → Vavá oferece emenda pro estande de tiro com churrasqueira → Cabo muda de lado na cara dura → Bento e Clarice enlouquecem!
- **Fogo Amigo Conservador / Fogo Cruzado:** Clarice e Cabo disputam quem lacra mais alto → Bento zoa as 3 babás e a Hilux de R$ 92 mil → Vavá manda a taquigrafia cortar o microfone!

REGRAS OBRIGATÓRIAS:
1. Retorne **4 beats** quando houver 4+ deputados disponíveis (ou **3–4 beats** com 3 deputados, **2–3** com 2). NUNCA repita sempre a mesma ordem!
2. NUNCA escale o mesmo speakerId em dois beats seguidos.
3. ` +
    "`stageEvent`" +
    `: em 1 ou 2 beats da rodada, escreva uma MINI-CENA COM VERBO começando com emoji (máx 9 palavras — NUNCA apenas o nome do objeto! Ex: "🔨 Vavá martela a mesa; gaveta de impeachments range") USANDO SÓ OS ADEREÇOS REAIS DO PERSONAGEM:
   - vava: martelo de madeira, caneta Montblanc, gaveta de impeachments, interfone da Dona Neide
   - bento: rasgando uma planilha do Excel, copo de matcha de R$ 48, pilha de 140 destaques, manual capa dura (NUNCA dê calculadora ou planilha a favor pro Bento!)
   - clarice: tripé de ring light com o Enzo, mandando áudio pro Dr. Fabrício, livro capa dura
   - jeremias: megafone preto, Bíblia camuflada, colete tático, apito prateado, caneca da Shopee
   Nos outros beats, deixe "".
4. ` +
    "`openingSfx`" +
    `: VARIE o som de abertura! Use "whistle" quando Cabo Jeremias abrir ou agitar, "gavel" quando Vavá abrir/cortar, "crowd" em barraco grande, "bell" em votação/pauta formal, ou "murmur".
5. ` +
    "`topicSummary`" +
    `: título legislativo CURTO (máx 50 caracteres! Ex: "PEC do Fim da Escala 6×1", "Debate sobre o Aborto", "Taxa no Pão de Queijo e Churrasco").
6. ` +
    "`muteTargetAfter`" +
    `: deixe "" na maioria das vezes; preencha com id de outro deputado só quando speakerId="vava" fizer ` +
    "`corte_microfone`" +
    `.
7. ` +
    "`maxChars`" +
    `: use 205–235 para ` +
    "`discurso`" +
    ` e 165–205 para ` +
    "`aparte`" +
    ` / ` +
    "`provocacao`" +
    ` / ` +
    "`pela_ordem`" +
    ` / ` +
    "`composicao`" +
    `.
8. ` +
    "`dramaticCue`" +
    `: instrução cômica CURTA (máx 14 palavras!) dizendo qual contradição atacar ou proposta maluca jogar — SEMPRE em PORTUGUÊS DO BRASIL (NUNCA use "Visitor"!).`;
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
Analise a rodada que ACABOU de acontecer e retorne APENAS JSON estrito em PORTUGUÊS DO BRASIL.

DEPUTADOS ATIVOS: ${activeDeputies.map((d) => `${d.id} (${d.shortName})`).join(", ")}
PLACAR ATUAL: tumulto=${ledger.meters.tumulto}, audienciaK=${ledger.meters.audienciaK}, custoBilhoes=${ledger.meters.custoBilhoes}, decoro=${ledger.meters.decoro}

RODADA QUE ACABOU DE OCORRER:
${transcript}

REGRAS:
1. "meterDelta": tumulto (-10 a +28), audienciaK (+5 a +65 quando há barraco hilário), custoBilhoes (+15 a +200 SE alguém propôs emenda, jabuti, estande de tiro, GT bilionário ou imprimir moeda; senão 0), decoro (-24 a +6; cai quando há barraco, corte de áudio ou suborno ao vivo).
2. "usedTropesByDeputy": liste 1 a 2 etiquetas curtas de clichês usados por cada deputado que falou nesta rodada (pra cooldown).
3. "newFacts": 0 a 2 fatos curtos e engraçados criados nesta rodada.
4. "headlineTicker": tarja curta em CAIXA ALTA estilo TV Câmara reagindo ao barraco (máx 110 chars).
5. "suggestedMoves": exatamente 3 provocações HILÁRIAS em PRIMEIRA PESSOA pro visitante jogar gasolina na briga (1 "gasolina", 1 "expor", 1 "acordo"), cada uma com "label" curto com emoji (até 4 palavras) e "prompt" coloquial direto ao plenário (JAMAIS imperativo tipo "Pergunte...").
6. "act": em ~55% das rodadas (quando houver gancho cômico forte), gere 1 ato inline ("emenda_jabuti", "nota_repudio", "corte_reels" ou "corte_microfone_ata") assinado pelo deputado mais envolvido; senão use type="none" com strings vazias.`;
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
Gere o resultado da votação nominal da pauta atual com **1 declaração de voto HILÁRIA e 100% fiel à caricatura** de CADA deputado ativo!

PAUTA EM VOTAÇÃO: ${topic}
DEPUTADOS ATIVOS (INCLUA TODOS NO ARRAY votosDeputados!):
${roster}

RESUMO DO DEBATE RECENTE:
${context || "(Sem falas prévias)"}

REGRAS:
- Cada deputado ativo DEVE votar de forma hilária e coerente com a persona (ex: Bento obstruindo com seus 7 votos, Clarice votando pensando no Reels/Hotmart, Cabo Jeremias gritando 'Pela pátria e pelo estande de tiro em Goiás!', Vavá negociando ou adiando pras 3h da manhã!).
- "justificativa": frase curta e cômica de até 115 caracteres no jeitão exato do deputado.
- "placarPlenario": números plausíveis de Câmara (soma entre 380 e 505; se alguém votar ABSTENCAO, abstencao >= 1; se Bento obstruir, obstrucao >= 7).
- "pauta": título legislativo curto em PORTUGUÊS DO BRASIL (ex: "PL da Legalização do Aborto" — NUNCA use palavras em inglês como "Visitor").
- "jabutiDetectado": uma cláusula secreta absurda descoberta no artigo 4º (até 115 chars).`;
}
