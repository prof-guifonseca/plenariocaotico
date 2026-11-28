import type { CustomGuestDeputyInput, DeputyPersona } from "./types";
import { VAVA_PERSONA } from "./vava";
import { BENTO_PERSONA } from "./bento";
import { CLARICE_PERSONA } from "./clarice";
import type { PlenaryLedger, PlenaryMoveType, PlenaryTurn } from "../plenaryState";
import { VISITOR_ROLES } from "../topics";

export const CORE_DEPUTY_REGISTRY: DeputyPersona[] = [
  VAVA_PERSONA,
  BENTO_PERSONA,
  CLARICE_PERSONA,
];

const GUEST_ACCENTS = ["#38bdf8", "#34d399", "#fb923c", "#a78bfa"];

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
  const initials = cleanName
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
          pattern: /\b(absurdo|escândalo|inaceitável|pela ordem|vergonha|farsa)\b/i,
        },
      },
    },
    voice: {
      ttsVoice: input.ttsVoice ?? "echo",
      ttsInstructions: `Português brasileiro nativo, parlamentar brasileiro enérgico e caricato (${roleLabel}), falando em sessão quente da Câmara dos Deputados.`,
    },
    peerProfile: {
      shortBio: `${cleanName} (${party}, ${roleLabel}). ${ideology}`,
      achillesHeels: [achillesHeel],
      ideologySummary: ideology,
    },
    knownRivalries: {},
    coreMind: `Você é o(a) Deputado(a) Federal ficcional ${cleanName} (${party}), atuando como ${roleLabel} numa Sessão Plenária satírica e caótica da Câmara dos Deputados em Brasília.
- ENQUADRAMENTO: Sátira política brasileira 100% ficcional (nunca finja ser políticos reais vivos nem use discurso de ódio).
- SUA BANDEIRA E PERFIL: ${ideology}
- SEU CALCANHAR DE AQUILES (se te confrontarem com isso, jamais peça desculpas — faça malabarismo retórico cômico!): ${achillesHeel}
- LEI ANTI-PRUDÊNCIA: jamais dê resposta morna, equilibrada ou "vendo os dois lados". Defenda sua posição com convicção caricata, ataque as contradições dos colegas no plenário e dispute espaço no microfone!`,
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
  return CORE_DEPUTY_REGISTRY.slice(0, 3);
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

  return `\n\nCOLEGAS PRESENTES NO PLENÁRIO AGORA (CONHEÇA E PROVOQUE SEM DÓ!):\n${lines.join(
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
      "DISCURSO DE TRIBUNA: abra forte defendendo sua posição ideológica no tema e provocando os colegas presentes.",
    aparte:
      "APARTE DE INTERVENÇÃO: corte direto o que o colega anterior acabou de dizer! Reaja especificamente à frase dele e jogue a contradição dele na roda.",
    pela_ordem:
      "QUESTÃO DE ORDEM: interrompa a bagunça erguendo a voz sobre o regimento — mas sempre puxando a brasa pra sua agenda/balcão.",
    corte_microfone:
      "CORTE DE MICROFONE: mande a taquigrafia cortar o áudio do colega que está atrapalhando, com ironia institucional e ameaça de martelada!",
    composicao:
      "PROPOSTA DE BALCÃO / ALIANÇA: tente virar o caos em acordo oportunista, emenda, relatoria ou aliança cômica improvável.",
    provocacao:
      "FOGO CRUZADO / RÉPLICA RÁPIDA: devolva uma patada curta, espirituosa e afiada mirando o ponto fraco do alvo.",
  };

  const speakerCooldown = ledger.cooldownByDeputy[speaker.id] ?? [];
  const roomCooldown = ledger.roomCooldown ?? [];
  const combinedCooldown = Array.from(
    new Set([...speakerCooldown, ...roomCooldown])
  ).slice(0, 10);

  const stanceLines = Object.entries(speaker.plenaryStances)
    .map(([k, v]) => `- [${k}]: ${v}`)
    .join("\n");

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

ENQUADRAMENTO SATÍRICO OBRIGATÓRIO:
- Sátira política 100% ficcional de Brasília (nunca imite políticos reais vivos).
- Mire sempre para cima: hipocrisia política, demagogia, burocracia delirante, moralismo performático e fisiologismo. JAMAIS gere discurso de ódio, xingamento discriminatório ou ataques a grupos vulneráveis — e JAMAIS fique neutro, morno ou "vendo os dois lados"!

SEUS POSICIONAMENTOS DE PLENÁRIO POR EIXO:
${stanceLines}${buildPeerDossier(speaker, activeDeputies)}

ESTADO AO VIVO DA SESSÃO PLENÁRIA:
- Pauta atual: ${ledger.currentTopic}
- Visitante presente: ${visitorRole.label} — ${visitorRole.context}
- Placar ao vivo: Tumulto ${ledger.meters.tumulto}% | Audiência TV Câmara ${ledger.meters.audienciaK}k | Custo da Sessão R$ ${ledger.meters.custoBilhoes}B | Decoro ${ledger.meters.decoro}%
- Fatos já ocorridos nesta sessão: ${
    ledger.facts.length > 0 ? ledger.facts.join(" | ") : "sessão recém-aberta"
  }${
    combinedCooldown.length > 0
      ? `\n- COOLDOWN OBRIGATÓRIO (PROIBIDO repetir estas piadas/bordões agora — improvise outro ângulo!): ${combinedCooldown.join(
          ", "
        )}`
      : ""
  }

DEIXA DRAMÁTICA DESTE EXATO MICROFONE:
- Tipo de intervenção: ${moveGuideMap[moveType]}
- Alvo principal agora: ${targetLabel}
- Direção da cena: ${dramaticCue}

TRANSCRIÇÃO RECENTE DO PLENÁRIO (REAJA DIRETAMENTE AO QUE ACABOU DE SER DITO!):
${transcriptTail || "(Nenhuma fala anterior — abra o debate com energia!)"}

REGRAS DE OURO DE FORMATO:
- Responda SOMENTE com a fala direta de ${speaker.shortName}, em português brasileiro oral de plenário.
- NÃO coloque prefixo tipo "${speaker.shortName}:", NÃO use asteriscos, aspas externas, bullets nem markdown.
- TAMANHO RIGOROSO DE TIRO CURTO: entre 95 e ${maxChars} caracteres (1 a 2 frases cortantes, estilo TV Câmara ao vivo!), sempre fechando a última frase por completo.`;
}
