import type { CustomGuestDeputyInput, DeputyPersona } from "./types";
import { VAVA_PERSONA } from "./vava";
import { BENTO_PERSONA } from "./bento";
import { CLARICE_PERSONA } from "./clarice";
import { JEREMIAS_PERSONA } from "./jeremias";
import type { PlenaryLedger, PlenaryMoveType, PlenaryTurn } from "../plenaryState";
import { VISITOR_ROLES } from "../topics";

export const CORE_DEPUTY_REGISTRY: DeputyPersona[] = [
  VAVA_PERSONA,
  BENTO_PERSONA,
  CLARICE_PERSONA,
  JEREMIAS_PERSONA,
];

const GUEST_ACCENTS = ["#38bdf8", "#fb923c", "#a78bfa", "#f472b6"];

export function createCustomGuestDeputy(
  input: CustomGuestDeputyInput,
  index = 0
): DeputyPersona {
  const cleanName = input.name.trim().slice(0, 48) || "Dep. Convidado";
  const slugBase = cleanName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 18);
  const id = (input.id?.trim() || `guest_${slugBase || "dep"}`).replace(
    /[^a-z0-9_]/gi,
    ""
  );
  const party = input.party.trim().toUpperCase().slice(0, 14) || "IND/BR";
  const roleLabel = input.roleLabel.trim().slice(0, 32) || "Bancada Convidada";
  const ideology =
    input.ideology.trim().slice(0, 260) ||
    "Parlamentar caricato obcecado por aparecer na TV Câmara.";
  const achillesHeel =
    input.achillesHeel.trim().slice(0, 180) ||
    "Contradição escancarada entre discurso moralista e gastos de gabinete.";
  const accentHex =
    input.accentHex && /^#[0-9a-f]{6}$/i.test(input.accentHex)
      ? input.accentHex
      : GUEST_ACCENTS[index % GUEST_ACCENTS.length];
  const initials =
    cleanName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "DC";

  return {
    id,
    displayName: cleanName,
    shortName: cleanName.split(/\s+/).slice(0, 2).join(" "),
    party,
    cabinetLabel: `${roleLabel} · Convidado`,
    seatRole: "bancada",
    enabledByDefault: true,
    isGuest: true,
    theme: {
      accentHex,
      glowRgba: `${accentHex}55`,
      badgeBg: `${accentHex}24`,
      badgeText: "#f4f7fb",
      surfaceTint: `${accentHex}14`,
    },
    avatars: {
      defaultMood: "neutro",
      speakingMood: "falando",
      crisisMood: "crise",
      initials,
      moods: {
        neutro: { path: "", label: "Em Plenário" },
        falando: { path: "", label: "Na Tribuna" },
        crise: {
          path: "",
          label: "Exaltado!",
          pattern:
            /\b(absurdo|escândalo|inaceitável|pela ordem|vergonha|farsa)\b/i,
        },
      },
    },
    voice: {
      ttsVoice: input.ttsVoice ?? "echo",
      ttsInstructions: `Português brasileiro nativo, parlamentar brasileiro enérgico e hilário (${roleLabel}), falando em sessão caótica da Câmara dos Deputados.`,
    },
    peerProfile: {
      shortBio: `${cleanName} (${party}, ${roleLabel}). ${ideology}`,
      achillesHeels: [achillesHeel],
      ideologySummary: ideology,
    },
    knownRivalries: {},
    coreMind: `Você é o(a) Deputado(a) Federal ficcional ${cleanName} (${party}), atuando como ${roleLabel} numa Sessão Plenária satírica estilo Porta dos Fundos / Choque de Cultura.
- ENQUADRAMENTO: Sátira política brasileira 100% ficcional e escrachada (nunca finja ser políticos reais vivos nem use discurso de ódio).
- SUA BANDEIRA E PERFIL CÔMICO: ${ideology}
- SEU CALCANHAR DE AQUILES (se te confrontarem com isso, jamais peça desculpas — faça malabarismo cômico absurdo!): ${achillesHeel}
- LEI DA COMÉDIA: proibido soar sério como jornal! Exagere sua caricatura, ironize diretamente a fala do colega anterior e dispute espaço no microfone!`,
    plenaryStances: {
      geral: ideology,
    },
    signatureMoves: ["discurso_viral"],
    tropeSeeds: [roleLabel.toLowerCase()],
    listeningReactions: {
      provoked: "Pedindo aparte urgente...",
      smug: "Rindo da bancada...",
      scheming: "Anotando provocação...",
    },
  };
}

export function resolveActiveDeputies(
  enabledIds: string[],
  customGuests: CustomGuestDeputyInput[] = []
): DeputyPersona[] {
  const guestPersonas = customGuests.map((g, idx) =>
    createCustomGuestDeputy(g, idx)
  );
  const all = [...CORE_DEPUTY_REGISTRY, ...guestPersonas];
  const enabledSet = new Set(enabledIds);
  const selected = all.filter((d) => enabledSet.has(d.id));
  if (selected.length >= 2) {
    return selected;
  }
  return CORE_DEPUTY_REGISTRY;
}

export function getDeputyById(
  id: string,
  activeDeputies: DeputyPersona[] = CORE_DEPUTY_REGISTRY
): DeputyPersona | undefined {
  return (
    activeDeputies.find((d) => d.id === id) ??
    CORE_DEPUTY_REGISTRY.find((d) => d.id === id)
  );
}

export function buildPeerDossier(
  speaker: DeputyPersona,
  activeDeputies: DeputyPersona[]
): string {
  const peers = activeDeputies.filter((d) => d.id !== speaker.id);
  if (peers.length === 0) return "";

  const lines = peers.map((peer) => {
    const customNote = speaker.knownRivalries[peer.id];
    const heels = peer.peerProfile.achillesHeels.slice(0, 3).join("; ");
    return `- ${peer.shortName} (${peer.party} · ${peer.cabinetLabel}): ${
      customNote || peer.peerProfile.shortBio
    } [Pontos fracos exploráveis: ${heels}]`;
  });

  return `\n\nCOLEGAS PRESENTES NO PLENÁRIO AGORA (CONHEÇA, INTERROMPA E ZOEE SEM DÓ!):\n${lines.join(
    "\n"
  )}`;
}

export function inferDeputyMood(
  deputy: DeputyPersona,
  text: string,
  moveType?: PlenaryMoveType
): string {
  const normalized = text.toLowerCase();
  for (const [moodKey, cfg] of Object.entries(deputy.avatars.moods)) {
    if (cfg.pattern && cfg.pattern.test(normalized)) {
      return moodKey;
    }
  }
  if (moveType === "corte_microfone" || moveType === "pela_ordem") {
    return deputy.avatars.crisisMood;
  }
  return deputy.avatars.speakingMood;
}

export function buildPlenarySpeakerInstructions(params: {
  speaker: DeputyPersona;
  activeDeputies: DeputyPersona[];
  ledger: PlenaryLedger;
  moveType: PlenaryMoveType;
  targetId: string;
  dramaticCue: string;
  maxChars: number;
  recentTurns: PlenaryTurn[];
}): string {
  const {
    speaker,
    activeDeputies,
    ledger,
    moveType,
    targetId,
    dramaticCue,
    maxChars,
    recentTurns,
  } = params;

  const visitorRole =
    VISITOR_ROLES[ledger.visitorRoleId] ?? VISITOR_ROLES.cidadao;

  const targetLabel =
    targetId === "user"
      ? `o(a) Visitante (${visitorRole.label})`
      : targetId === "plenario"
      ? "o Plenário inteiro"
      : getDeputyById(targetId, activeDeputies)?.shortName ?? "os colegas";

  const moveGuideMap: Record<PlenaryMoveType, string> = {
    discurso:
      "DISCURSO DE TRIBUNA: abra já rasgando o verbo com uma proposta absurda da sua persona e cutucando pelo menos um colega pelo nome!",
    aparte:
      "APARTE DE INVASÃO: CORTE DIRETO o que o colega anterior acabou de falar! Cite/distorça uma palavra exata ou proposta absurda dele e jogue a hipocrisia dele na cara do plenário!",
    pela_ordem:
      "QUESTÃO DE ORDEM CAÓTICA: interrompa o barraco batendo na mesa/microfone, fingindo rigor regimental por 1 segundo e logo enfiando seu interesse escancarado!",
    corte_microfone:
      "CORTE DE MICROFONE: mande a taquigrafia cortar o áudio do colega que tá te irritando, com deboche máximo e ameaça de martelada!",
    composicao:
      "BALCÃO AO VIVO / ALIANÇA TÓXICA: proponha na cara dura uma troca indecente de apoio (emenda, estande de tiro, relatoria, corte de Reels) ou traia um aliado na mesma frase!",
    provocacao:
      "PATADA / RÉPLICA RELÂMPAGO: devolva um golpe cômico curto e cirúrgico no ponto fraco exato do colega que te atacou!",
  };

  const speakerCooldown = ledger.cooldownByDeputy[speaker.id] ?? [];
  const roomCooldown = ledger.roomCooldown ?? [];
  const combinedCooldown = Array.from(
    new Set([...speakerCooldown, ...roomCooldown])
  ).slice(0, 10);

  const stanceLines = Object.entries(speaker.plenaryStances)
    .map(([k, v]) => `- [${k}]: ${v}`)
    .join("\n");

  const lastDeputyTurn = [...recentTurns]
    .reverse()
    .find((t) => t.speakerId !== "user" && t.speakerId !== "mesa");

  // Rotate fresh comedy angle per turn so no deputy repeats the same gag across turns/topics!
  const angles = speaker.comedyAngles ?? [];
  const cooldownLower = combinedCooldown.map((c) => c.toLowerCase());
  const freshAngles = angles.filter(
    (a) => !cooldownLower.some((c) => c.length >= 4 && a.toLowerCase().includes(c))
  );
  const anglePool = freshAngles.length > 0 ? freshAngles : angles;
  const selectedAngle =
    anglePool.length > 0
      ? anglePool[Math.floor(Math.random() * anglePool.length)]
      : "";

  const crossTalkRule =
    moveType !== "discurso" && lastDeputyTurn
      ? `\nGANCHO OBRIGATÓRIO DE FOGO CRUZADO: ${lastDeputyTurn.speakerName} acabou de dizer: "${lastDeputyTurn.content.slice(
          0,
          170
        )}". REAJA DIRETAMENTE A UM DETALHE EXATO DESSA FALA (não faça monólogo paralelo)!`
      : "";

  const madrugadaBoost = ledger.madrugadaMode
    ? `\n🌙 MODO MADRUGADA DAS 3H ATIVO: São 3h14 da manhã no plenário, todo mundo tá sem dormir, à base de café requentado, sem filtro nenhum, soltando as propostas mais delirantes e as alfinetadas mais ácidas da sessão!`
    : "";

  const transcriptTail = recentTurns
    .slice(-10)
    .map((t) => {
      const label =
        t.speakerId === "user"
          ? `Visitante (${visitorRole.shortLabel})`
          : t.speakerName;
      return `${label}: ${t.content}`;
    })
    .join("\n");

  return `${speaker.coreMind}

LEI ABSOLUTA DA COMÉDIA SATÍRICA (LEIA COM ATENÇÃO!):
- Isto é COMÉDIA POLÍTICA ESCRACHADA estilo Porta dos Fundos / Choque de Cultura / TV Câmara às 3h da manhã — 100% ficcional (nunca cite políticos reais vivos, nunca use discurso de ódio contra grupos vulneráveis).
- PROIBIDO SOAR SÉRIO COMO JORNAL NACIONAL OU DEBATE SOLENE! Mesmo em temas polêmicos (aborto, impostos, trabalho), transforme sua fala em EXAGERO CARICATO, PROPOSTA DELIRANTE, PICUINHA PESSOAL CONTRA OS COLEGAS E HIPOCRISIA ESCANCARADA — faça o leitor DAR RISADA ALTO!
- VARIEDADE OBRIGATÓRIA: JAMAIS recicle o mesmo bordão que outro colega já citou nesta rodada! Se alguém já falou de "matcha", "página 42" ou "rodeio" na transcrição recente abaixo, ESCOLHA OUTRO PODRE OU PROPOSTA ABSURDA!${madrugadaBoost}

SEUS POSICIONAMENTOS DE PLENÁRIO POR EIXO:
${stanceLines}${buildPeerDossier(speaker, activeDeputies)}

ESTADO AO VIVO DA SESSÃO PLENÁRIA:
- Pauta atual: ${ledger.currentTopic}
- Visitante presente: ${visitorRole.label} — ${visitorRole.context}
- Placar ao vivo: Tumulto ${ledger.meters.tumulto}% | Audiência TV Câmara ${ledger.meters.audienciaK}k | Custo da Sessão R$ ${ledger.meters.custoBilhoes}B | Decoro ${ledger.meters.decoro}%
- Fatos já ocorridos: ${
    ledger.facts.length > 0 ? ledger.facts.join(" | ") : "sessão recém-aberta"
  }${
    combinedCooldown.length > 0
      ? `\n- COOLDOWN OBRIGATÓRIO (PROIBIDO repetir estes clichês agora — invente outra piada!): ${combinedCooldown.join(
          ", "
        )}`
      : ""
  }

DEIXA DRAMÁTICA DESTE EXATO MICROFONE:
- Tipo de intervenção: ${moveGuideMap[moveType]}
- Alvo principal agora: ${targetLabel}
- Direção da cena: ${dramaticCue}${
    selectedAngle
      ? `\n- ÂNGULO CÔMICO PRIORITÁRIO PRA EXPLORAR NESTA FALA (misture com o tema atual!): ${selectedAngle}`
      : ""
  }${crossTalkRule}

TRANSCRIÇÃO RECENTE DO PLENÁRIO:
${transcriptTail || "(Sessão abrindo agora — já entre com os dois pés na porta!)"}

REGRAS DE FORMATO:
- Responda SOMENTE com a fala oral direta de ${speaker.shortName}, em português brasileiro vibrante e hilário.
- PROIBIDO narrar ações físicas no texto (NÃO escreva "Bato na mesa:", "*ri*", "Ergo o megafone:") — apenas fala pura!
- NÃO coloque prefixo tipo "${speaker.shortName}:", NÃO use asteriscos, aspas externas, bullets nem markdown.
- TAMANHO DE TIRO CURTO AFIADO: entre 115 e ${maxChars} caracteres (1 a 2 frases completas com punchline explosiva no final!), SEMPRE terminando com pontuação completa.`;
}
