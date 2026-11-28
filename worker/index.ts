import { Hono } from "hono";
import {
  CORE_DEPUTY_REGISTRY,
  buildPlenarySpeakerInstructions,
  getDeputyById,
  inferDeputyMood,
  resolveActiveDeputies,
} from "../src/shared/personas/registry";
import type { CustomGuestDeputyInput, DeputyPersona } from "../src/shared/personas/types";
import {
  clamp,
  createInitialPlenaryLedger,
  sanitizeOrchestratorPlan,
  type NominalVoteRecord,
  type PlenaryDirectorPatch,
  type PlenaryLedger,
  type PlenaryMoveType,
  type PlenaryTurn,
  type VoteChoice,
} from "../src/shared/plenaryState";
import {
  buildDirectorSchema,
  buildNominalVoteInstructions,
  buildNominalVoteSchema,
  buildOrchestrateInstructions,
  buildOrchestrateSchema,
  buildPlenaryDirectorInstructions,
} from "../src/shared/orchestratorSchema";

const app = new Hono<{ Bindings: Env }>();

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

function getClientKey(request: Request, bucket: string): string {
  const ip =
    request.headers.get("CF-Connecting-IP") ||
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ||
    "local";
  return `${bucket}:${ip}`;
}

function checkRateLimit(
  request: Request,
  bucket: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const key = getClientKey(request, bucket);
  const existing = rateLimitStore.get(key);

  if (!existing || now >= existing.resetAt) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    if (rateLimitStore.size > 2000) {
      for (const [k, v] of rateLimitStore.entries()) {
        if (now >= v.resetAt) rateLimitStore.delete(k);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  if (existing.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function sanitizeCustomGuests(raw: unknown): CustomGuestDeputyInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .slice(0, 3)
    .map((g) => ({
      id: typeof g.id === "string" ? g.id.slice(0, 28) : undefined,
      name: typeof g.name === "string" ? g.name.slice(0, 48) : "Dep. Convidado",
      party: typeof g.party === "string" ? g.party.slice(0, 14) : "IND/BR",
      roleLabel: typeof g.roleLabel === "string" ? g.roleLabel.slice(0, 32) : "Convidado",
      ideology:
        typeof g.ideology === "string"
          ? g.ideology.slice(0, 260)
          : "Parlamentar satírico em plenário.",
      achillesHeel:
        typeof g.achillesHeel === "string"
          ? g.achillesHeel.slice(0, 180)
          : "Gastos suspeitos de gabinete.",
      accentHex: typeof g.accentHex === "string" ? g.accentHex.slice(0, 10) : undefined,
      ttsVoice: typeof g.ttsVoice === "string" ? (g.ttsVoice as CustomGuestDeputyInput["ttsVoice"]) : undefined,
    }));
}

function sanitizeTurns(raw: unknown, limit = 16): PlenaryTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .slice(-limit)
    .map((t, idx) => ({
      id: typeof t.id === "string" ? t.id.slice(0, 48) : `t-${idx}`,
      speakerId: typeof t.speakerId === "string" ? t.speakerId.slice(0, 32) : "user",
      speakerName: typeof t.speakerName === "string" ? t.speakerName.slice(0, 48) : "Visitante",
      party: typeof t.party === "string" ? t.party.slice(0, 16) : undefined,
      content: typeof t.content === "string" ? t.content.trim().slice(0, 500) : "",
      createdAt: typeof t.createdAt === "number" ? t.createdAt : Date.now(),
    }))
    .filter((t) => t.content.length > 0);
}

function sanitizeLedger(raw: unknown): PlenaryLedger {
  const base = createInitialPlenaryLedger();
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const metersRaw =
    obj.meters && typeof obj.meters === "object"
      ? (obj.meters as Record<string, unknown>)
      : {};

  const activeDeputyIds = Array.isArray(obj.activeDeputyIds)
    ? obj.activeDeputyIds.filter((x): x is string => typeof x === "string").slice(0, 6)
    : base.activeDeputyIds;

  const customGuests = sanitizeCustomGuests(obj.customGuests);

  const mutedDeputyIds = Array.isArray(obj.mutedDeputyIds)
    ? obj.mutedDeputyIds.filter((x): x is string => typeof x === "string").slice(0, 4)
    : [];

  const facts = Array.isArray(obj.facts)
    ? obj.facts.filter((x): x is string => typeof x === "string").slice(-8)
    : [];

  const roomCooldown = Array.isArray(obj.roomCooldown)
    ? obj.roomCooldown.filter((x): x is string => typeof x === "string").slice(0, 8)
    : [];

  const cooldownByDeputy: Record<string, string[]> = {};
  if (obj.cooldownByDeputy && typeof obj.cooldownByDeputy === "object") {
    for (const [k, v] of Object.entries(obj.cooldownByDeputy as Record<string, unknown>)) {
      if (Array.isArray(v)) {
        cooldownByDeputy[k] = v
          .filter((x): x is string => typeof x === "string")
          .slice(0, 6);
      }
    }
  }

  const roleId =
    obj.visitorRoleId === "jornalista" ||
    obj.visitorRoleId === "relator" ||
    obj.visitorRoleId === "governo"
      ? obj.visitorRoleId
      : "cidadao";

  const roundCount = clamp(
    typeof obj.roundCount === "number" ? obj.roundCount : 0,
    0,
    99
  );

  return {
    ...base,
    visitorRoleId: roleId,
    currentTopic:
      typeof obj.currentTopic === "string" && obj.currentTopic.trim()
        ? obj.currentTopic.trim().slice(0, 120)
        : base.currentTopic,
    roundCount,
    act: roundCount >= 5 ? 3 : roundCount >= 2 ? 2 : 1,
    madrugadaMode: Boolean(obj.madrugadaMode),
    meters: {
      tumulto: clamp(
        typeof metersRaw.tumulto === "number" ? metersRaw.tumulto : base.meters.tumulto,
        0,
        100
      ),
      audienciaK: clamp(
        typeof metersRaw.audienciaK === "number"
          ? metersRaw.audienciaK
          : base.meters.audienciaK,
        4,
        999
      ),
      custoBilhoes: clamp(
        typeof metersRaw.custoBilhoes === "number"
          ? metersRaw.custoBilhoes
          : base.meters.custoBilhoes,
        0,
        9999
      ),
      decoro: clamp(
        typeof metersRaw.decoro === "number" ? metersRaw.decoro : base.meters.decoro,
        0,
        100
      ),
    },
    activeDeputyIds: activeDeputyIds.length >= 2 ? activeDeputyIds : base.activeDeputyIds,
    customGuests,
    mutedDeputyIds,
    facts,
    cooldownByDeputy,
    roomCooldown,
    tickerText:
      typeof obj.tickerText === "string" && obj.tickerText.trim()
        ? obj.tickerText.trim().slice(0, 130)
        : base.tickerText,
    suspended: Boolean(obj.suspended),
  };
}

function extractResponseText(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const output = payload.output;
  if (Array.isArray(output)) {
    const parts: string[] = [];
    for (const item of output) {
      if (!item || typeof item !== "object") continue;
      const content = (item as { content?: unknown }).content;
      if (!Array.isArray(content)) continue;
      for (const part of content) {
        if (
          part &&
          typeof part === "object" &&
          typeof (part as { text?: unknown }).text === "string"
        ) {
          parts.push((part as { text: string }).text);
        }
      }
    }
    return parts.join("").trim();
  }
  return "";
}

async function callStructuredJson(params: {
  apiKey: string;
  model: string;
  instructions: string;
  userInput: string;
  schemaName: string;
  schema: Record<string, unknown>;
  maxOutputTokens: number;
  signal?: AbortSignal;
}): Promise<unknown> {
  const body: Record<string, unknown> = {
    model: params.model,
    instructions: params.instructions,
    input: params.userInput,
    max_output_tokens: params.maxOutputTokens,
    text: {
      format: {
        type: "json_schema",
        name: params.schemaName,
        strict: true,
        schema: params.schema,
      },
    },
  };

  if (/^gpt-5\.4/i.test(params.model)) {
    body.reasoning = { effort: "none" };
  } else if (/^gpt-5/i.test(params.model) || /^gpt-6/i.test(params.model)) {
    body.reasoning = { effort: "minimal" };
  }

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: params.signal,
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`OpenAI structured error (${res.status}): ${errText.slice(0, 220)}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const rawText = extractResponseText(data);
  if (!rawText) {
    throw new Error("OpenAI returned empty structured JSON");
  }
  return JSON.parse(rawText);
}

app.get("/api/health", (c) => {
  return c.json({
    ok: true,
    service: "plenariocaotico",
    models: {
      text: c.env.OPENAI_TEXT_MODEL || "gpt-6-luna",
      orchestrator: c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini",
      tts: c.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts",
      transcribe: c.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe",
    },
    registeredDeputies: CORE_DEPUTY_REGISTRY.map((d) => ({
      id: d.id,
      shortName: d.shortName,
      party: d.party,
      seatRole: d.seatRole,
    })),
  });
});

app.post("/api/plenary/orchestrate", async (c) => {
  const rl = checkRateLimit(c.req.raw, "orchestrate", 30, 60_000);
  if (!rl.allowed) {
    return c.json(
      { error: "Plenário superlotado! Aguarde alguns segundos antes da próxima rodada." },
      429
    );
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada no servidor." }, 500);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 10);
  const userMessage =
    typeof body.userMessage === "string" ? body.userMessage.trim().slice(0, 420) : "";
  const continueChaos = Boolean(body.continueChaos);
  const focusedDeputyId =
    typeof body.focusedDeputyId === "string" && body.focusedDeputyId.trim()
      ? body.focusedDeputyId.trim()
      : undefined;

  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const activeIds = activeDeputies.map((d) => d.id);
  const orchestratorModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  try {
    const raw = await callStructuredJson({
      apiKey,
      model: orchestratorModel,
      instructions: buildOrchestrateInstructions({
        activeDeputies,
        ledger,
        userMessage,
        focusedDeputyId,
        continueChaos,
        recentTurns,
      }),
      userInput: continueChaos
        ? "Gere a próxima sequência de 3 a 4 turnos escalando o debate entre os deputados ativos."
        : `Nova intervenção do visitante: ${userMessage || "Pauta aberta no plenário!"}`,
      schemaName: "plenary_orchestrate_plan",
      schema: buildOrchestrateSchema(activeIds) as unknown as Record<string, unknown>,
      maxOutputTokens: 1050,
    });

    const plan = sanitizeOrchestratorPlan(raw, activeIds, ledger.mutedDeputyIds);
    plan.topicSummary = plan.topicSummary.replace(/\bVisitor\b/gi, "Visitante");
    return c.json(plan);
  } catch (err) {
    console.error("[orchestrate] fallback:", err);
    const fallback = sanitizeOrchestratorPlan(null, activeIds, ledger.mutedDeputyIds);
    return c.json(fallback);
  }
});

app.post("/api/plenary/speak", async (c) => {
  const rl = checkRateLimit(c.req.raw, "speak", 90, 60_000);
  if (!rl.allowed) {
    return c.json({ error: "Limite temporário de falas atingido." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 14);
  const speakerId = typeof body.speakerId === "string" ? body.speakerId.trim() : "";
  const moveType: PlenaryMoveType =
    body.moveType === "discurso" ||
    body.moveType === "aparte" ||
    body.moveType === "pela_ordem" ||
    body.moveType === "corte_microfone" ||
    body.moveType === "composicao" ||
    body.moveType === "provocacao"
      ? body.moveType
      : "aparte";
  const targetId =
    typeof body.targetId === "string" && body.targetId.trim()
      ? body.targetId.trim()
      : "plenario";
  const dramaticCue =
    typeof body.dramaticCue === "string" && body.dramaticCue.trim()
      ? body.dramaticCue.trim().slice(0, 200)
      : "Defenda sua posição no plenário reagindo à última fala.";
  const maxChars = clamp(
    typeof body.maxChars === "number" ? body.maxChars : 195,
    115,
    260
  );

  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const speaker: DeputyPersona | undefined = getDeputyById(speakerId, activeDeputies);
  if (!speaker) {
    return c.json({ error: `Deputado desconhecido: ${speakerId}` }, 400);
  }

  const instructions = buildPlenarySpeakerInstructions({
    speaker,
    activeDeputies,
    ledger,
    moveType,
    targetId,
    dramaticCue,
    maxChars,
    recentTurns,
  });

  const textModel = c.env.OPENAI_TEXT_MODEL || "gpt-6-luna";
  const fallbackModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  const upstream = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: textModel,
      instructions,
      input: `Fale agora como ${speaker.shortName} (${speaker.party}) no microfone do plenário.`,
      stream: true,
      max_output_tokens: 1200,
    }),
    signal: c.req.raw.signal,
  });

  if (!upstream.ok || !upstream.body) {
    const errBody = await upstream.text().catch(() => "");
    return c.json(
      { error: `Falha no microfone do plenário (${upstream.status}): ${errBody.slice(0, 160)}` },
      502
    );
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstream.body!.getReader();
      let buffer = "";
      let fullText = "";

      const emit = (payload: Record<string, unknown>) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };

      const processBlock = (block: string) => {
        const lines = block.split("\n");
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith("data:")) continue;
          const payloadStr = line.slice(5).trim();
          if (!payloadStr || payloadStr === "[DONE]") continue;
          try {
            const evt = JSON.parse(payloadStr) as {
              type?: string;
              delta?: string;
              text?: string;
            };
            if (evt.type === "response.output_text.delta" && typeof evt.delta === "string") {
              fullText += evt.delta;
              emit({ delta: evt.delta });
            } else if (
              evt.type === "response.output_text.done" &&
              typeof evt.text === "string" &&
              fullText.length === 0
            ) {
              fullText = evt.text;
              emit({ delta: evt.text });
            }
          } catch {
            // ignore non-JSON keepalives
          }
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
          let sep = buffer.indexOf("\n\n");
          while (sep !== -1) {
            const block = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            processBlock(block);
            sep = buffer.indexOf("\n\n");
          }
        }
        if (buffer.trim()) {
          processBlock(buffer);
        }

        const stripOuterQuotes = (raw: string): string => {
          const s = raw.trim();
          if (
            (s.startsWith('"') && s.endsWith('"') && s.indexOf('"', 1) === s.length - 1) ||
            (s.startsWith("“") && s.endsWith("”") && s.indexOf("”", 1) === s.length - 1)
          ) {
            return s.slice(1, -1).trim();
          }
          return s;
        };

        let cleaned = stripOuterQuotes(fullText).replace(
          new RegExp(`^${speaker.shortName}\\s*:\\s*`, "i"),
          ""
        );

        // Guard against rare mid-sentence truncation: trim cleanly to last complete sentence if long enough
        if (cleaned.length >= 90 && !/[.!?…”"]$/.test(cleaned)) {
          const lastStop = Math.max(
            cleaned.lastIndexOf("!"),
            cleaned.lastIndexOf("?"),
            cleaned.lastIndexOf(".")
          );
          if (lastStop >= 65) {
            cleaned = cleaned.slice(0, lastStop + 1).trim();
          }
        }

        // Automatic fast in-character retry if primary reasoning model emitted empty/too-short text
        if (cleaned.length < 15 && !c.req.raw.signal.aborted) {
          const retryBody: Record<string, unknown> = {
            model: fallbackModel,
            instructions,
            input: `Responda agora em 1 ou 2 frases curtas e completas no papel de ${speaker.shortName} (${speaker.party}).`,
            max_output_tokens: 320,
          };
          if (/^gpt-5\.4/i.test(fallbackModel)) {
            retryBody.reasoning = { effort: "none" };
          }
          const retryRes = await fetch("https://api.openai.com/v1/responses", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(retryBody),
            signal: c.req.raw.signal,
          }).catch(() => null);

          if (retryRes?.ok) {
            const retryJson = (await retryRes.json().catch(() => ({}))) as Record<
              string,
              unknown
            >;
            const retried = stripOuterQuotes(extractResponseText(retryJson))
              .replace(new RegExp(`^${speaker.shortName}\\s*:\\s*`, "i"), "")
              .trim();
            if (retried.length >= 12) {
              cleaned = retried;
              emit({ delta: retried });
            }
          }
        }

        const mood = inferDeputyMood(speaker, cleaned, moveType);
        emit({ done: true, text: cleaned, mood, speakerId: speaker.id });
      } catch (err) {
        emit({
          error: err instanceof Error ? err.message : "Erro ao transmitir fala",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
});

app.post("/api/plenary/director", async (c) => {
  const rl = checkRateLimit(c.req.raw, "director", 35, 60_000);
  if (!rl.allowed) {
    return c.json({ error: "Rate limit do diretor." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ledger = sanitizeLedger(body.ledger);
  const roundTurns = sanitizeTurns(body.roundTurns, 8);
  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const activeIds = activeDeputies.map((d) => d.id);
  const orchestratorModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  const fallbackPatch: PlenaryDirectorPatch = {
    meterDelta: { tumulto: 8, audienciaK: 9, custoBilhoes: 0, decoro: -5 },
    usedTropesByDeputy: [],
    newFacts: [],
    headlineTicker: "",
    suggestedMoves: ledger.suggestedMoves,
    act: {
      type: "none",
      authorId: activeIds[0] ?? "vava",
      titulo: "",
      corpo: "",
      rodape: "",
      valorTag: "",
    },
  };

  try {
    const raw = (await callStructuredJson({
      apiKey,
      model: orchestratorModel,
      instructions: buildPlenaryDirectorInstructions({
        activeDeputies,
        ledger,
        roundTurns,
      }),
      userInput: "Avalie a rodada e retorne o JSON de telemetria e sugestões.",
      schemaName: "plenary_director_patch",
      schema: buildDirectorSchema(activeIds) as unknown as Record<string, unknown>,
      maxOutputTokens: 950,
    })) as PlenaryDirectorPatch;

    return c.json(raw);
  } catch (err) {
    console.error("[director] fallback:", err);
    return c.json(fallbackPatch);
  }
});

app.post("/api/plenary/vote", async (c) => {
  const rl = checkRateLimit(c.req.raw, "vote", 20, 60_000);
  if (!rl.allowed) {
    return c.json({ error: "Painel eletrônico em resfriamento. Tente em segundos." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 12);
  const topic =
    typeof body.topic === "string" && body.topic.trim()
      ? body.topic.trim().slice(0, 120)
      : ledger.currentTopic;

  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const activeIds = activeDeputies.map((d) => d.id);
  const orchestratorModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  try {
    const raw = (await callStructuredJson({
      apiKey,
      model: orchestratorModel,
      instructions: buildNominalVoteInstructions({
        activeDeputies,
        topic,
        recentTurns,
      }),
      userInput: `Abra o painel eletrônico agora para votar: "${topic}"`,
      schemaName: "plenary_nominal_vote",
      schema: buildNominalVoteSchema(activeIds) as unknown as Record<string, unknown>,
      maxOutputTokens: 950,
    })) as {
      pauta: string;
      resultado: NominalVoteRecord["resultado"];
      placarPlenario: NominalVoteRecord["placarPlenario"];
      jabutiDetectado: string;
      votosDeputados: Array<{
        deputyId: string;
        voto: VoteChoice;
        justificativa: string;
      }>;
    };

    const byId = new Map(raw.votosDeputados.map((v) => [v.deputyId, v]));
    const fullVotes = activeDeputies.map((dep) => {
      const found = byId.get(dep.id);
      return {
        deputyId: dep.id,
        deputyName: dep.shortName,
        party: dep.party,
        accentHex: dep.theme.accentHex,
        voto: found?.voto ?? (dep.id === "bento" ? "OBSTRUCAO" : "SIM"),
        justificativa:
          found?.justificativa?.trim().slice(0, 140) ||
          "Voto registrado sob protesto no painel eletrônico!",
      };
    });

    const simMin = fullVotes.filter((v) => v.voto === "SIM").length;
    const naoMin = fullVotes.filter((v) => v.voto === "NAO").length;
    const absMin = fullVotes.filter((v) => v.voto === "ABSTENCAO").length;
    const obsMin =
      fullVotes.some((v) => v.deputyId === "bento" && v.voto === "OBSTRUCAO")
        ? Math.max(7, fullVotes.filter((v) => v.voto === "OBSTRUCAO").length)
        : fullVotes.filter((v) => v.voto === "OBSTRUCAO").length;

    const record: NominalVoteRecord = {
      id: `VOT-${Date.now().toString(36).toUpperCase()}`,
      pauta: (raw.pauta || topic)
        .replace(/\bVisitor\b/gi, "Visitante")
        .slice(0, 110),
      numeroSessao: `SES-${100 + ledger.roundCount * 7}/2026`,
      placarPlenario: {
        sim: Math.max(simMin, clamp(raw.placarPlenario?.sim ?? 238, 0, 410)),
        nao: Math.max(naoMin, clamp(raw.placarPlenario?.nao ?? 189, 0, 410)),
        abstencao: Math.max(
          absMin,
          clamp(raw.placarPlenario?.abstencao ?? 18, 0, 90)
        ),
        obstrucao: Math.max(
          obsMin,
          clamp(raw.placarPlenario?.obstrucao ?? 7, 0, 90)
        ),
      },
      resultado: raw.resultado || "ADIADA_3H",
      jabutiDetectado: (
        raw.jabutiDetectado ||
        "Art. 4º-B: Emenda secreta garantindo camarote VIP pro rodeio do cunhado."
      )
        .replace(/\bVisitor\b/gi, "Visitante")
        .slice(0, 140),
      votosDeputados: fullVotes,
      createdAt: Date.now(),
    };

    return c.json(record);
  } catch (err) {
    console.error("[vote] error:", err);
    return c.json(
      { error: "O painel eletrônico travou durante a obstrução. Tente novamente!" },
      502
    );
  }
});

app.post("/api/plenary/tts", async (c) => {
  const rl = checkRateLimit(c.req.raw, "tts", 60, 60_000);
  if (!rl.allowed) {
    return c.json({ error: "Limite de áudio TTS atingido." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const text = typeof body.text === "string" ? body.text.trim().slice(0, 380) : "";
  const speakerId = typeof body.speakerId === "string" ? body.speakerId.trim() : "vava";
  const customGuests = sanitizeCustomGuests(body.customGuests);

  if (!text) {
    return c.json({ error: "Texto vazio para TTS." }, 400);
  }

  const allDeputies = resolveActiveDeputies(
    [...CORE_DEPUTY_REGISTRY.map((d) => d.id), ...customGuests.map((g) => g.id || "")],
    customGuests
  );
  const deputy = getDeputyById(speakerId, allDeputies) ?? CORE_DEPUTY_REGISTRY[0];
  const ttsModel = c.env.OPENAI_TTS_MODEL || "gpt-4o-mini-tts";

  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: ttsModel,
      voice: deputy.voice.ttsVoice,
      instructions: deputy.voice.ttsInstructions,
      input: text,
      response_format: "mp3",
    }),
    signal: c.req.raw.signal,
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    return c.json({ error: `TTS falhou (${res.status}): ${err.slice(0, 140)}` }, 502);
  }

  return new Response(res.body, {
    headers: {
      "Content-Type": "audio/mpeg",
      "Cache-Control": "no-store",
    },
  });
});

app.post("/api/plenary/transcribe", async (c) => {
  const rl = checkRateLimit(c.req.raw, "transcribe", 25, 60_000);
  if (!rl.allowed) {
    return c.json({ error: "Limite de microfone atingido." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const form = await c.req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > 8 * 1024 * 1024) {
    return c.json({ error: "Áudio inválido ou grande demais (máx 8MB)." }, 400);
  }

  const outForm = new FormData();
  outForm.append("file", file, file.name || "tribuna.webm");
  outForm.append("model", c.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe");
  outForm.append("language", "pt");

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: outForm,
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    return c.json({ error: `Transcrição falhou (${res.status}): ${err.slice(0, 140)}` }, 502);
  }

  const data = (await res.json()) as { text?: string };
  return c.json({ text: (data.text || "").trim() });
});

app.all("*", async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.text("Not Found", 404);
});

export default app;
