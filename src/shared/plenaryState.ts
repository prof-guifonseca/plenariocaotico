import type { CustomGuestDeputyInput } from "./personas/types";
import type { VisitorRoleId } from "./topics";

export type PlenaryMoveType =
  | "discurso"
  | "aparte"
  | "pela_ordem"
  | "corte_microfone"
  | "composicao"
  | "provocacao";

export type VoteChoice = "SIM" | "NAO" | "OBSTRUCAO" | "ABSTENCAO";

export interface PlenaryTurn {
  id: string;
  speakerId: string; // "user" | "mesa" | deputy id
  speakerName: string;
  party?: string;
  moveType?: PlenaryMoveType;
  targetId?: string;
  mood?: string;
  /** Optional broadcast stenographer stage-direction banner shown right before this speech */
  stageEvent?: string;
  content: string;
  createdAt: number;
  streaming?: boolean;
  interrupted?: boolean;
  actId?: string;
  voteId?: string;
}

export interface PlenaryMeters {
  tumulto: number;
  audienciaK: number;
  custoBilhoes: number;
  decoro: number;
}

export interface SuggestedIntervention {
  label: string;
  prompt: string;
  tone: "gasolina" | "expor" | "acordo";
}

export type PlenaryActType =
  | "emenda_jabuti"
  | "nota_repudio"
  | "corte_reels"
  | "corte_microfone_ata";

export interface PlenaryAct {
  id: string;
  type: PlenaryActType;
  authorId: string;
  authorName: string;
  protocolo: string;
  titulo: string;
  corpo: string;
  rodape: string;
  valorTag: string;
  createdAt: number;
}

export interface DeputyVoteEntry {
  deputyId: string;
  deputyName: string;
  party: string;
  accentHex: string;
  voto: VoteChoice;
  justificativa: string;
}

export interface NominalVoteRecord {
  id: string;
  pauta: string;
  numeroSessao: string;
  placarPlenario: {
    sim: number;
    nao: number;
    abstencao: number;
    obstrucao: number;
  };
  resultado: "APROVADA" | "REJEITADA" | "OBSTRUIDA" | "ADIADA_3H";
  jabutiDetectado: string;
  votosDeputados: DeputyVoteEntry[];
  createdAt: number;
}

export interface PlenaryLedger {
  sessionId: string;
  visitorRoleId: VisitorRoleId;
  currentTopic: string;
  roundCount: number;
  act: 1 | 2 | 3;
  madrugadaMode: boolean;
  meters: PlenaryMeters;
  activeDeputyIds: string[];
  customGuests: CustomGuestDeputyInput[];
  mutedDeputyIds: string[];
  facts: string[];
  cooldownByDeputy: Record<string, string[]>;
  roomCooldown: string[];
  acts: PlenaryAct[];
  votes: NominalVoteRecord[];
  suggestedMoves: SuggestedIntervention[];
  tickerText: string;
  suspended: boolean;
}

export interface OrchestratorBeat {
  speakerId: string;
  moveType: PlenaryMoveType;
  targetId: string;
  dramaticCue: string;
  stageEvent: string;
  maxChars: number;
  muteTargetAfter?: string;
}

export interface OrchestratorPlan {
  topicSummary: string;
  openingSfx: "none" | "gavel" | "bell" | "murmur" | "whistle" | "crowd";
  beats: OrchestratorBeat[];
}

export interface PlenaryDirectorPatch {
  meterDelta: {
    tumulto: number;
    audienciaK: number;
    custoBilhoes: number;
    decoro: number;
  };
  usedTropesByDeputy: Array<{ deputyId: string; tropes: string[] }>;
  newFacts: string[];
  headlineTicker: string;
  suggestedMoves: SuggestedIntervention[];
  act: {
    type: "none" | PlenaryActType;
    authorId: string;
    titulo: string;
    corpo: string;
    rodape: string;
    valorTag: string;
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function computePlenaryAct(roundCount: number): 1 | 2 | 3 {
  if (roundCount >= 5) return 3;
  if (roundCount >= 2) return 2;
  return 1;
}

export function createInitialPlenaryLedger(
  visitorRoleId: VisitorRoleId = "cidadao",
  activeDeputyIds: string[] = ["vava", "bento", "clarice", "jeremias"],
  customGuests: CustomGuestDeputyInput[] = [],
  madrugadaMode = false
): PlenaryLedger {
  return {
    sessionId: `SES-${Date.now().toString(36).toUpperCase()}`,
    visitorRoleId,
    currentTopic: "Pauta Aberta — Sessão Extraordinária do Quarteto Caótico",
    roundCount: 0,
    act: 1,
    madrugadaMode,
    meters: {
      tumulto: madrugadaMode ? 52 : 30,
      audienciaK: 18,
      custoBilhoes: 0,
      decoro: madrugadaMode ? 68 : 86,
    },
    activeDeputyIds: [...activeDeputyIds],
    customGuests: [...customGuests],
    mutedDeputyIds: [],
    facts: [],
    cooldownByDeputy: {},
    roomCooldown: [],
    acts: [],
    votes: [],
    suggestedMoves: [
      {
        label: "⚖️ Jogar Aborto",
        prompt:
          "Senhores deputados, qual é a posição real de vocês sobre a legalização do aborto no Brasil? Quero ouvir o quarteto sem fugir!",
        tone: "gasolina",
      },
      {
        label: "🧀 Taxa no Churrasco",
        prompt:
          "Vazou que vão taxar o pão de queijo e a cerveja do churrasco pra reformar o plenário! Quem assinou esse absurdo?!",
        tone: "expor",
      },
      {
        label: "🌙 Fatura de Todos",
        prompt:
          "Vazou tudo: R$ 92 mil de gasolina na Hilux, executiva pra Paris, 3 babás em SC e rodeio de R$ 4 milhões! Se expliquem agora!",
        tone: "acordo",
      },
    ],
    tickerText:
      "AO VIVO · QUARTETO CAÓTICO EM PLENÁRIO: VAVÁ NO MARTELO, BENTO EM OBSTRUÇÃO, CLARICE NO RING LIGHT E CABO JEREMIAS NO MEGAFONE",
    suspended: false,
  };
}

export function applyDirectorPatchToLedger(
  ledger: PlenaryLedger,
  patch: PlenaryDirectorPatch,
  authorNameLookup: (id: string) => string
): { ledger: PlenaryLedger; createdAct: PlenaryAct | null } {
  const nextRound = ledger.roundCount + 1;
  const tumulto = clamp(
    ledger.meters.tumulto + clamp(patch.meterDelta.tumulto, -20, 32),
    0,
    100
  );
  const audienciaK = clamp(
    ledger.meters.audienciaK + clamp(patch.meterDelta.audienciaK, -10, 75),
    4,
    999
  );
  const custoBilhoes = clamp(
    ledger.meters.custoBilhoes + clamp(patch.meterDelta.custoBilhoes, 0, 250),
    0,
    9999
  );
  const decoro = clamp(
    ledger.meters.decoro + clamp(patch.meterDelta.decoro, -30, 16),
    0,
    100
  );

  const nextCooldownByDeputy: Record<string, string[]> = {
    ...ledger.cooldownByDeputy,
  };
  const roomAdditions: string[] = [];

  for (const entry of patch.usedTropesByDeputy) {
    const clean = entry.tropes
      .map((t) => t.trim().slice(0, 36))
      .filter(Boolean);
    if (clean.length === 0) continue;
    const prev = nextCooldownByDeputy[entry.deputyId] ?? [];
    nextCooldownByDeputy[entry.deputyId] = Array.from(
      new Set([...clean, ...prev])
    ).slice(0, 6);
    roomAdditions.push(...clean);
  }

  const nextRoomCooldown = Array.from(
    new Set([...roomAdditions, ...ledger.roomCooldown])
  ).slice(0, 6);

  const nextFacts = Array.from(
    new Set([
      ...ledger.facts,
      ...patch.newFacts.map((f) => f.trim().slice(0, 110)).filter(Boolean),
    ])
  ).slice(-8);

  let createdAct: PlenaryAct | null = null;
  const nextActs = [...ledger.acts];
  if (patch.act.type !== "none" && patch.act.titulo.trim()) {
    const lastAct = ledger.acts[0];
    if (!lastAct || lastAct.type !== patch.act.type || nextRound >= 3) {
      createdAct = {
        id: `ACT-${Date.now().toString(36).toUpperCase()}-${nextActs.length + 1}`,
        type: patch.act.type,
        authorId: patch.act.authorId,
        authorName: authorNameLookup(patch.act.authorId),
        protocolo: `PL-${2026}-${String(104 + nextActs.length * 17)}`,
        titulo: patch.act.titulo.trim().slice(0, 96),
        corpo: patch.act.corpo.trim().slice(0, 280),
        rodape: patch.act.rodape.trim().slice(0, 140),
        valorTag: patch.act.valorTag.trim().slice(0, 48),
        createdAt: Date.now(),
      };
      nextActs.unshift(createdAct);
    }
  }

  const validSuggestions = patch.suggestedMoves
    .filter((m) => m.label.trim() && m.prompt.trim())
    .slice(0, 3);

  return {
    createdAct,
    ledger: {
      ...ledger,
      roundCount: nextRound,
      act: computePlenaryAct(nextRound),
      meters: { tumulto, audienciaK, custoBilhoes, decoro },
      facts: nextFacts,
      cooldownByDeputy: nextCooldownByDeputy,
      roomCooldown: nextRoomCooldown,
      acts: nextActs.slice(0, 18),
      suggestedMoves:
        validSuggestions.length === 3 ? validSuggestions : ledger.suggestedMoves,
      tickerText: patch.headlineTicker.trim()
        ? patch.headlineTicker.trim().toUpperCase().slice(0, 130)
        : ledger.tickerText,
      suspended: decoro <= 0,
    },
  };
}

export function sanitizeOrchestratorPlan(
  raw: unknown,
  activeDeputyIds: string[],
  mutedDeputyIds: string[] = []
): OrchestratorPlan {
  const validSet = new Set(activeDeputyIds);
  const mutedSet = new Set(mutedDeputyIds);
  const available = activeDeputyIds.filter((id) => !mutedSet.has(id));
  const fallbackPool = available.length > 0 ? available : activeDeputyIds;

  const fallbackPlan: OrchestratorPlan = {
    topicSummary: "Debate explosivo em plenário",
    openingSfx: "gavel",
    beats: fallbackPool.slice(0, 4).map((id, idx) => ({
      speakerId: id,
      moveType:
        idx === 0
          ? "discurso"
          : idx === 1
          ? "aparte"
          : idx === 2
          ? "provocacao"
          : "pela_ordem",
      targetId: idx === 0 ? "user" : fallbackPool[idx - 1] ?? "plenario",
      dramaticCue:
        idx === 0
          ? "Abra forte com exagero cômico e provoque os colegas."
          : "Pegue um gancho direto da fala anterior e devolva uma patada hilária.",
      stageEvent: "",
      maxChars: idx === 0 ? 215 : 185,
      muteTargetAfter: "",
    })),
  };

  if (!raw || typeof raw !== "object") return fallbackPlan;
  const obj = raw as Record<string, unknown>;
  const rawBeats = Array.isArray(obj.beats) ? obj.beats : [];

  const VALID_MOVES = new Set<PlenaryMoveType>([
    "discurso",
    "aparte",
    "pela_ordem",
    "corte_microfone",
    "composicao",
    "provocacao",
  ]);

  const beats: OrchestratorBeat[] = [];
  for (const item of rawBeats.slice(0, 4)) {
    if (!item || typeof item !== "object") continue;
    const b = item as Record<string, unknown>;
    const speakerId = typeof b.speakerId === "string" ? b.speakerId : "";
    if (!validSet.has(speakerId) || mutedSet.has(speakerId)) continue;
    if (beats.length > 0 && beats[beats.length - 1].speakerId === speakerId) {
      continue;
    }
    const moveType: PlenaryMoveType =
      typeof b.moveType === "string" &&
      VALID_MOVES.has(b.moveType as PlenaryMoveType)
        ? (b.moveType as PlenaryMoveType)
        : "aparte";
    const targetId =
      typeof b.targetId === "string" &&
      (b.targetId === "user" ||
        b.targetId === "plenario" ||
        validSet.has(b.targetId))
        ? b.targetId
        : "plenario";
    const dramaticCue =
      typeof b.dramaticCue === "string" && b.dramaticCue.trim()
        ? b.dramaticCue.trim().slice(0, 190)
        : "Reaja com exagero cômico ao colega anterior.";
    const stageEvent =
      typeof b.stageEvent === "string" && b.stageEvent.trim()
        ? b.stageEvent.trim().slice(0, 115)
        : "";
    const maxChars = clamp(
      typeof b.maxChars === "number" ? b.maxChars : 195,
      125,
      245
    );
    const muteTargetAfter =
      typeof b.muteTargetAfter === "string" &&
      validSet.has(b.muteTargetAfter) &&
      b.muteTargetAfter !== speakerId &&
      speakerId === "vava"
        ? b.muteTargetAfter
        : "";

    beats.push({
      speakerId,
      moveType,
      targetId,
      dramaticCue,
      stageEvent,
      maxChars,
      muteTargetAfter,
    });
  }

  if (beats.length < 2) return fallbackPlan;

  const openingSfx =
    obj.openingSfx === "gavel" ||
    obj.openingSfx === "bell" ||
    obj.openingSfx === "murmur" ||
    obj.openingSfx === "whistle" ||
    obj.openingSfx === "crowd"
      ? obj.openingSfx
      : "none";

  return {
    topicSummary:
      typeof obj.topicSummary === "string" && obj.topicSummary.trim()
        ? obj.topicSummary.trim().replace(/\bVisitor\b/gi, "Visitante").slice(0, 96)
        : fallbackPlan.topicSummary,
    openingSfx,
    beats,
  };
}
