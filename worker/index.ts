import { Hono } from "hono";
import {
  CORE_DEPUTY_REGISTRY,
  VALID_TTS_VOICES,
  buildPlenarySpeakerInstructions,
  getDeputyById,
  inferDeputyMood,
  normalizeGuestId,
  resolveActiveDeputies,
  sanitizeInlineData,
} from "../src/shared/personas/registry";
import type {
  CustomGuestDeputyInput,
  DeputyPersona,
  TtsVoiceName,
} from "../src/shared/personas/types";
import {
  clamp,
  createInitialPlenaryLedger,
  sanitizeDirectorPatch,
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

const MAX_JSON_BODY_BYTES = 32_768;
const UPSTREAM_TIMEOUT_MS = 25_000;

const rateLimitStore = new Map<string, { count: number; resetAt: number }>();

export function resetRateLimitStore(): void {
  rateLimitStore.clear();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getClientKey(request: Request, bucket: string): string {
  // Prefer trusted Cloudflare edge IP; never trust spoofable X-Forwarded-For
  const ip = request.headers.get("CF-Connecting-IP") || "local";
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
    rateLimitStore.delete(key);
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    if (rateLimitStore.size > 2000) {
      for (const [k, v] of rateLimitStore.entries()) {
        if (now >= v.resetAt) rateLimitStore.delete(k);
      }
      // Hard FIFO cap if >2000 active IPs within same window
      while (rateLimitStore.size > 2000) {
        const oldestKey = rateLimitStore.keys().next().value;
        if (!oldestKey) break;
        rateLimitStore.delete(oldestKey);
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

async function sha256Bytes(input: string): Promise<Uint8Array> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return new Uint8Array(digest);
}

function constantTimeBytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function verifyAccessCode(
  provided: unknown,
  expected: string | undefined
): Promise<boolean> {
  const cleanExpected = expected?.trim() ?? "";
  if (!cleanExpected) return true;
  if (typeof provided !== "string" || provided.trim().length === 0) {
    return false;
  }
  const [a, b] = await Promise.all([
    sha256Bytes(provided.trim()),
    sha256Bytes(cleanExpected),
  ]);
  return constantTimeBytesEqual(a, b);
}

function extractAccessCodeFromRequest(
  request: Request,
  body?: Record<string, unknown>
): string {
  const headerCode = request.headers.get("X-Access-Code");
  if (headerCode) return headerCode;
  const auth = request.headers.get("Authorization");
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  if (body && typeof body.accessCode === "string") {
    return body.accessCode;
  }
  return "";
}

function buildUpstreamSignal(requestSignal: AbortSignal): AbortSignal {
  if (typeof AbortSignal !== "undefined" && "any" in AbortSignal && "timeout" in AbortSignal) {
    return AbortSignal.any([requestSignal, AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)]);
  }
  return requestSignal;
}

// Global security headers + same-origin CSRF + JSON content-type & size cap + optional ACCESS_CODE gate
app.use("*", async (c, next) => {
  const path = new URL(c.req.url).pathname;
  const applySecurityHeaders = () => {
    c.header("X-Content-Type-Options", "nosniff");
    c.header("X-Frame-Options", "DENY");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");
    c.header(
      "Permissions-Policy",
      "camera=(), geolocation=(), microphone=(self)"
    );
    if (path.startsWith("/api/")) {
      c.header("Cache-Control", "no-store");
    }
  };

  applySecurityHeaders();

  if (path.startsWith("/api/") && c.req.method === "POST") {
    // Same-origin CSRF guard when browser sends Origin header
    const origin = c.req.header("Origin");
    if (origin) {
      const reqOrigin = new URL(c.req.url).origin;
      if (origin !== reqOrigin) {
        return c.json({ error: "Origem não autorizada." }, 403);
      }
    }

    // Require application/json on all JSON routes (blocks CORS-preflight-free text/plain CSRF)
    if (path !== "/api/plenary/transcribe") {
      const contentType = (c.req.header("Content-Type") || "").toLowerCase();
      if (!contentType.startsWith("application/json")) {
        return c.json(
          { error: "Content-Type deve ser application/json." },
          415
        );
      }
      const contentLength = Number(c.req.header("Content-Length") || "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
        return c.json({ error: "Payload muito grande (máx 32 KB)." }, 413);
      }
    }
  }

  await next();
  applySecurityHeaders();
});

// Optional ACCESS_CODE enforcement on all /api/plenary/* routes when ACCESS_CODE secret is configured
app.use("/api/plenary/*", async (c, next) => {
  if (c.env.ACCESS_CODE?.trim()) {
    const provided = extractAccessCodeFromRequest(c.req.raw);
    const ok = await verifyAccessCode(provided, c.env.ACCESS_CODE);
    if (!ok) {
      return c.json({ error: "Senha do Plenário inválida ou ausente." }, 401);
    }
  }
  await next();
});

async function readSafeJson(
  request: Request
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; status: 400 | 413 }> {
  try {
    const raw = await request.text();
    if (raw.length > MAX_JSON_BODY_BYTES) {
      return { ok: false, status: 413 };
    }
    if (!raw.trim()) return { ok: true, data: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, status: 400 };
    }
    return { ok: true, data: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400 };
  }
}

function sanitizeCustomGuests(raw: unknown): CustomGuestDeputyInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 3)
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object")
    )
    .map((g, idx) => {
      const name = sanitizeInlineData(g.name, 48) || "Dep. Convidado";
      const slug = name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "_")
        .slice(0, 16);
      const rawVoice = typeof g.ttsVoice === "string" ? g.ttsVoice : "";
      const ttsVoice: TtsVoiceName | undefined = VALID_TTS_VOICES.has(
        rawVoice as TtsVoiceName
      )
        ? (rawVoice as TtsVoiceName)
        : undefined;
      return {
        id: normalizeGuestId(g.id, `${slug || "dep"}_${idx + 1}`),
        name,
        party: sanitizeInlineData(g.party, 14).toUpperCase() || "IND/BR",
        roleLabel: sanitizeInlineData(g.roleLabel, 32) || "Convidado",
        ideology:
          sanitizeInlineData(g.ideology, 260) ||
          "Parlamentar satírico em plenário.",
        achillesHeel:
          sanitizeInlineData(g.achillesHeel, 180) ||
          "Gastos suspeitos de gabinete.",
        accentHex:
          typeof g.accentHex === "string" &&
          /^#[0-9a-f]{6}$/i.test(g.accentHex)
            ? g.accentHex
            : undefined,
        ttsVoice,
      };
    });
}

function sanitizeTurns(raw: unknown, limit = 16): PlenaryTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-limit)
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item && typeof item === "object")
    )
    .map((t, idx) => ({
      id: typeof t.id === "string" ? t.id.slice(0, 48) : `t-${idx}`,
      speakerId:
        typeof t.speakerId === "string"
          ? t.speakerId.replace(/[^a-z0-9_]/gi, "").slice(0, 32)
          : "user",
      speakerName: sanitizeInlineData(t.speakerName, 48) || "Visitante",
      party:
        typeof t.party === "string"
          ? sanitizeInlineData(t.party, 16)
          : undefined,
      content: sanitizeInlineData(t.content, 500),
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

  // Support up to 7 active deputies (4 core + 3 custom guests)
  const activeDeputyIds = Array.isArray(obj.activeDeputyIds)
    ? Array.from(
        new Set(
          obj.activeDeputyIds
            .slice(0, 7)
            .filter((x): x is string => typeof x === "string")
            .map((x) => x.replace(/[^a-z0-9_]/gi, "").slice(0, 32))
            .filter(Boolean)
        )
      )
    : base.activeDeputyIds;

  const customGuests = sanitizeCustomGuests(obj.customGuests);
  const validDeputyIdSet = new Set([
    ...CORE_DEPUTY_REGISTRY.map((d) => d.id),
    ...customGuests.map((g) => g.id || ""),
  ]);

  const mutedDeputyIds = Array.isArray(obj.mutedDeputyIds)
    ? obj.mutedDeputyIds
        .slice(0, 6)
        .filter((x): x is string => typeof x === "string" && validDeputyIdSet.has(x))
    : [];

  const facts = Array.isArray(obj.facts)
    ? obj.facts
        .slice(-8)
        .map((x) => sanitizeInlineData(x, 110))
        .filter(Boolean)
    : [];

  const roomCooldown = Array.isArray(obj.roomCooldown)
    ? obj.roomCooldown
        .slice(0, 8)
        .map((x) => sanitizeInlineData(x, 40))
        .filter(Boolean)
    : [];

  const cooldownByDeputy: Record<string, string[]> = {};
  if (obj.cooldownByDeputy && typeof obj.cooldownByDeputy === "object") {
    for (const [k, v] of Object.entries(
      obj.cooldownByDeputy as Record<string, unknown>
    ).slice(0, 8)) {
      if (!validDeputyIdSet.has(k) || !Array.isArray(v)) continue;
      cooldownByDeputy[k] = v
        .slice(0, 6)
        .map((x) => sanitizeInlineData(x, 40))
        .filter(Boolean);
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

  const voteCount = Array.isArray(obj.votes) ? clamp(obj.votes.length, 0, 50) : 0;

  return {
    ...base,
    sessionId:
      typeof obj.sessionId === "string" && obj.sessionId.trim()
        ? sanitizeInlineData(obj.sessionId, 32)
        : base.sessionId,
    visitorRoleId: roleId,
    currentTopic:
      sanitizeInlineData(obj.currentTopic, 120) || base.currentTopic,
    roundCount,
    act: roundCount >= 5 ? 3 : roundCount >= 2 ? 2 : 1,
    madrugadaMode: Boolean(obj.madrugadaMode),
    meters: {
      tumulto: clamp(
        typeof metersRaw.tumulto === "number"
          ? metersRaw.tumulto
          : base.meters.tumulto,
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
        typeof metersRaw.decoro === "number"
          ? metersRaw.decoro
          : base.meters.decoro,
        0,
        100
      ),
    },
    activeDeputyIds:
      activeDeputyIds.length >= 2 ? activeDeputyIds : base.activeDeputyIds,
    customGuests,
    mutedDeputyIds,
    facts,
    cooldownByDeputy,
    roomCooldown,
    votes: Array.from({ length: voteCount }) as unknown as NominalVoteRecord[],
    tickerText: sanitizeInlineData(obj.tickerText, 130) || base.tickerText,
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
    requiresAccessCode: Boolean(c.env.ACCESS_CODE?.trim()),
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

app.post("/api/auth/verify", async (c) => {
  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const provided = extractAccessCodeFromRequest(c.req.raw, parsed.data);
  const ok = await verifyAccessCode(provided, c.env.ACCESS_CODE);
  if (!ok) {
    return c.json({ ok: false, error: "Senha do Plenário inválida." }, 401);
  }
  return c.json({ ok: true });
});

app.post("/api/plenary/orchestrate", async (c) => {
  const rl = checkRateLimit(c.req.raw, "orchestrate", 30, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json(
      { error: "Plenário superlotado! Aguarde alguns segundos antes da próxima rodada." },
      429
    );
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada no servidor." }, 500);
  }

  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const body = parsed.data;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 10);
  const userMessage = sanitizeInlineData(body.userMessage, 420);
  const continueChaos = Boolean(body.continueChaos);
  const focusedDeputyId =
    typeof body.focusedDeputyId === "string" && body.focusedDeputyId.trim()
      ? body.focusedDeputyId.replace(/[^a-z0-9_]/gi, "").slice(0, 32)
      : undefined;

  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const activeIds = activeDeputies.map((d) => d.id);
  const safeFocusedId =
    focusedDeputyId && activeIds.includes(focusedDeputyId)
      ? focusedDeputyId
      : undefined;
  const orchestratorModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  try {
    const raw = await callStructuredJson({
      apiKey,
      model: orchestratorModel,
      instructions: buildOrchestrateInstructions({
        activeDeputies,
        ledger,
        userMessage,
        focusedDeputyId: safeFocusedId,
        continueChaos,
        recentTurns,
      }),
      userInput: continueChaos
        ? "Gere a próxima sequência de 3 a 4 turnos escalando o debate entre os deputados ativos."
        : `Nova intervenção do visitante: ${userMessage || "Pauta aberta no plenário!"}`,
      schemaName: "plenary_orchestrate_plan",
      schema: buildOrchestrateSchema(activeIds) as unknown as Record<string, unknown>,
      maxOutputTokens: 1050,
      signal: buildUpstreamSignal(c.req.raw.signal),
    });

    const plan = sanitizeOrchestratorPlan(raw, activeIds, ledger.mutedDeputyIds);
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
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Limite temporário de falas atingido." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const body = parsed.data;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 14);
  const speakerId =
    typeof body.speakerId === "string"
      ? body.speakerId.replace(/[^a-z0-9_]/gi, "").slice(0, 32)
      : "";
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
      ? body.targetId.replace(/[^a-z0-9_]/gi, "").slice(0, 32)
      : "plenario";
  const dramaticCue =
    sanitizeInlineData(body.dramaticCue, 180) ||
    "Defenda sua posição no plenário reagindo à última fala.";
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
    return c.json({ error: "Deputado desconhecido ou inativo." }, 400);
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
  const upstreamSignal = buildUpstreamSignal(c.req.raw.signal);
  const prefixRe = new RegExp(`^${escapeRegExp(speaker.shortName)}\\s*:\\s*`, "i");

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

  const runFallbackCall = async (): Promise<string> => {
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
      signal: upstreamSignal,
    }).catch(() => null);

    if (!retryRes?.ok) return "";
    const retryJson = (await retryRes.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    return stripOuterQuotes(extractResponseText(retryJson))
      .replace(prefixRe, "")
      .trim();
  };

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
    signal: upstreamSignal,
  }).catch((err) => {
    console.error("[speak] primary fetch error:", err);
    return null;
  });

  // Fallback gracefully if primary model returns 5xx/429 or network error
  if (!upstream || !upstream.ok || !upstream.body) {
    if (upstream && !upstream.ok) {
      const errBody = await upstream.text().catch(() => "");
      console.error(`[speak] primary HTTP ${upstream.status}:`, errBody.slice(0, 240));
    }
    const rescued = !c.req.raw.signal.aborted ? await runFallbackCall() : "";
    if (!rescued) {
      return c.json(
        { error: "O microfone do plenário chiou temporariamente. Tente novamente!" },
        upstream?.status === 429 ? 429 : 502
      );
    }
    const mood = inferDeputyMood(speaker, rescued, moveType);
    const enc = new TextEncoder();
    const single = `data: ${JSON.stringify({ replace: rescued })}\n\ndata: ${JSON.stringify({
      done: true,
      text: rescued,
      mood,
      speakerId: speaker.id,
    })}\n\n`;
    return new Response(enc.encode(single), {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
      },
    });
  }

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream({
    async start(controller) {
      let buffer = "";
      let fullText = "";
      let closed = false;
      let upstreamFailed = false;

      const safeEmit = (payload: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      const safeClose = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // already closed/cancelled
        }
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
            if (
              evt.type === "response.output_text.delta" &&
              typeof evt.delta === "string"
            ) {
              fullText += evt.delta;
              safeEmit({ delta: evt.delta });
            } else if (
              evt.type === "response.output_text.done" &&
              typeof evt.text === "string" &&
              fullText.length === 0
            ) {
              fullText = evt.text;
              safeEmit({ delta: evt.text });
            } else if (
              evt.type === "response.failed" ||
              evt.type === "error"
            ) {
              upstreamFailed = true;
            }
          } catch {
            // ignore keepalive comments
          }
        }
      };

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer = (buffer + decoder.decode(value, { stream: true })).replace(
            /\r\n/g,
            "\n"
          );
          let sep = buffer.indexOf("\n\n");
          while (sep !== -1) {
            const block = buffer.slice(0, sep);
            buffer = buffer.slice(sep + 2);
            processBlock(block);
            sep = buffer.indexOf("\n\n");
          }
        }
        buffer = (buffer + decoder.decode()).replace(/\r\n/g, "\n");
        if (buffer.trim()) {
          processBlock(buffer);
        }

        let cleaned = stripOuterQuotes(fullText).replace(prefixRe, "");

        // Guard against rare mid-sentence truncation while allowing valid endings like ")"
        if (cleaned.length >= 90 && !/[.!?…”")]$/.test(cleaned)) {
          const lastStop = Math.max(
            cleaned.lastIndexOf("!"),
            cleaned.lastIndexOf("?"),
            cleaned.lastIndexOf(".")
          );
          if (lastStop >= 65) {
            cleaned = cleaned.slice(0, lastStop + 1).trim();
          }
        }

        // Automatic fast in-character retry if primary emitted empty/too-short text or failed
        if ((cleaned.length < 15 || upstreamFailed) && !c.req.raw.signal.aborted) {
          const retried = await runFallbackCall();
          if (retried.length >= 12) {
            cleaned = retried;
            // Use `replace` so client replaces any partial stub cleanly instead of concatenating
            safeEmit({ replace: retried });
          } else if (upstreamFailed && cleaned.length < 15) {
            safeEmit({
              error: "Falha momentânea no microfone do plenário.",
            });
            return;
          }
        }

        const mood = inferDeputyMood(speaker, cleaned, moveType);
        safeEmit({ done: true, text: cleaned, mood, speakerId: speaker.id });
      } catch (err) {
        console.error("[speak] stream error:", err);
        safeEmit({
          error: "A transmissão do microfone foi interrompida.",
        });
      } finally {
        safeClose();
      }
    },
    cancel() {
      return reader.cancel().catch(() => {});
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
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Rate limit do diretor." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const body = parsed.data;
  const ledger = sanitizeLedger(body.ledger);
  const roundTurns = sanitizeTurns(body.roundTurns, 8);
  const activeDeputies = resolveActiveDeputies(
    ledger.activeDeputyIds,
    ledger.customGuests
  );
  const activeIds = activeDeputies.map((d) => d.id);
  const orchestratorModel = c.env.OPENAI_ORCHESTRATOR_MODEL || "gpt-5.4-mini";

  // Keep suggestedMoves empty on fallback so client retains current contextual chips!
  const fallbackPatch: PlenaryDirectorPatch = {
    meterDelta: { tumulto: 8, audienciaK: 9, custoBilhoes: 0, decoro: -5 },
    usedTropesByDeputy: [],
    newFacts: [],
    headlineTicker: "",
    suggestedMoves: [],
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
    const raw = await callStructuredJson({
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
      signal: buildUpstreamSignal(c.req.raw.signal),
    });

    return c.json(sanitizeDirectorPatch(raw, activeIds));
  } catch (err) {
    console.error("[director] fallback:", err);
    return c.json(fallbackPatch);
  }
});

app.post("/api/plenary/vote", async (c) => {
  const rl = checkRateLimit(c.req.raw, "vote", 20, 60_000);
  if (!rl.allowed) {
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json(
      { error: "Painel eletrônico em resfriamento. Tente em segundos." },
      429
    );
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const body = parsed.data;
  const ledger = sanitizeLedger(body.ledger);
  const recentTurns = sanitizeTurns(body.recentTurns, 12);
  const topic =
    sanitizeInlineData(body.topic, 120) || ledger.currentTopic;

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
      signal: buildUpstreamSignal(c.req.raw.signal),
    })) as {
      pauta?: string;
      resultado?: NominalVoteRecord["resultado"];
      placarPlenario?: Partial<NominalVoteRecord["placarPlenario"]>;
      jabutiDetectado?: string;
      votosDeputados?: Array<{
        deputyId: string;
        voto: VoteChoice;
        justificativa: string;
      }>;
    };

    const rawList = Array.isArray(raw?.votosDeputados) ? raw.votosDeputados : [];
    const byId = new Map(rawList.map((v) => [v.deputyId, v]));
    const VALID_VOTES = new Set<VoteChoice>([
      "SIM",
      "NAO",
      "OBSTRUCAO",
      "ABSTENCAO",
    ]);

    const fullVotes = activeDeputies.map((dep) => {
      const found = byId.get(dep.id);
      const voto: VoteChoice =
        found && VALID_VOTES.has(found.voto)
          ? found.voto
          : dep.id === "bento"
          ? "OBSTRUCAO"
          : "SIM";
      return {
        deputyId: dep.id,
        deputyName: dep.shortName,
        party: dep.party,
        accentHex: dep.theme.accentHex,
        voto,
        justificativa:
          sanitizeInlineData(found?.justificativa, 140) ||
          "Voto registrado sob protesto no painel eletrônico!",
      };
    });

    const simMin = fullVotes.filter((v) => v.voto === "SIM").length;
    const naoMin = fullVotes.filter((v) => v.voto === "NAO").length;
    const absMin = fullVotes.filter((v) => v.voto === "ABSTENCAO").length;
    const obsMin = fullVotes.some(
      (v) => v.deputyId === "bento" && v.voto === "OBSTRUCAO"
    )
      ? Math.max(7, fullVotes.filter((v) => v.voto === "OBSTRUCAO").length)
      : fullVotes.filter((v) => v.voto === "OBSTRUCAO").length;

    let sim = Math.max(simMin, clamp(raw.placarPlenario?.sim ?? 238, 0, 410));
    let nao = Math.max(naoMin, clamp(raw.placarPlenario?.nao ?? 189, 0, 410));
    let abstencao = Math.max(
      absMin,
      clamp(raw.placarPlenario?.abstencao ?? 18, 0, 90)
    );
    let obstrucao = Math.max(
      obsMin,
      clamp(raw.placarPlenario?.obstrucao ?? 7, 0, 90)
    );

    // Enforce authentic 513-seat Chamber ceiling
    const sum = sim + nao + abstencao + obstrucao;
    if (sum > 513) {
      const fixedMins = simMin + naoMin + absMin + obsMin;
      const budget = Math.max(0, 513 - fixedMins);
      const excessPool = Math.max(1, sum - fixedMins);
      const scale = budget / excessPool;
      sim = simMin + Math.floor((sim - simMin) * scale);
      nao = naoMin + Math.floor((nao - naoMin) * scale);
      abstencao = absMin + Math.floor((abstencao - absMin) * scale);
      obstrucao = obsMin + Math.floor((obstrucao - obsMin) * scale);
    }

    const VALID_RESULTS = new Set<NominalVoteRecord["resultado"]>([
      "APROVADA",
      "REJEITADA",
      "OBSTRUIDA",
      "ADIADA_3H",
    ]);
    let resultado: NominalVoteRecord["resultado"] =
      raw.resultado && VALID_RESULTS.has(raw.resultado)
        ? raw.resultado
        : "ADIADA_3H";
    if (resultado === "APROVADA" && nao > sim) {
      resultado = "REJEITADA";
    } else if (resultado === "REJEITADA" && sim > nao) {
      resultado = "APROVADA";
    }

    const year = new Date().getFullYear();
    const voteSeq = 100 + ledger.roundCount * 7 + ledger.votes.length;

    const record: NominalVoteRecord = {
      id: `VOT-${Date.now().toString(36).toUpperCase()}-${voteSeq}`,
      pauta: (sanitizeInlineData(raw.pauta, 110) || topic)
        .replace(/\bVisitor\b/gi, "Visitante")
        .slice(0, 110),
      numeroSessao: `SES-${voteSeq}/${year}`,
      placarPlenario: { sim, nao, abstencao, obstrucao },
      resultado,
      jabutiDetectado: (
        sanitizeInlineData(raw.jabutiDetectado, 140) ||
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
    c.header("Retry-After", String(rl.retryAfterSec));
    return c.json({ error: "Limite de áudio TTS atingido." }, 429);
  }

  const apiKey = c.env.OPENAI_API_KEY;
  if (!apiKey) {
    return c.json({ error: "OPENAI_API_KEY não configurada." }, 500);
  }

  const parsed = await readSafeJson(c.req.raw);
  if (!parsed.ok) {
    return c.json({ error: "Payload inválido." }, parsed.status);
  }
  const body = parsed.data;
  const text = sanitizeInlineData(body.text, 380);
  const speakerId =
    typeof body.speakerId === "string"
      ? body.speakerId.replace(/[^a-z0-9_]/gi, "").slice(0, 32)
      : "vava";
  const customGuests = sanitizeCustomGuests(body.customGuests);

  if (!text) {
    return c.json({ error: "Texto vazio para TTS." }, 400);
  }

  const allDeputies = resolveActiveDeputies(
    [
      ...CORE_DEPUTY_REGISTRY.map((d) => d.id),
      ...customGuests.map((g) => g.id || ""),
    ],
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
    signal: buildUpstreamSignal(c.req.raw.signal),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    console.error(`[tts] OpenAI HTTP ${res.status}:`, err.slice(0, 200));
    return c.json(
      { error: "Falha temporária no áudio da TV Câmara." },
      res.status === 429 ? 429 : 502
    );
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
    c.header("Retry-After", String(rl.retryAfterSec));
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
  outForm.append(
    "model",
    c.env.OPENAI_TRANSCRIBE_MODEL || "gpt-4o-mini-transcribe"
  );
  outForm.append("language", "pt");

  const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: outForm,
    signal: buildUpstreamSignal(c.req.raw.signal),
  });

  if (!res.ok) {
    const err = await res.text().catch(() => "");
    console.error(`[transcribe] OpenAI HTTP ${res.status}:`, err.slice(0, 200));
    return c.json(
      { error: "Não foi possível transcrever o áudio da tribuna." },
      res.status === 429 ? 429 : 502
    );
  }

  const data = (await res.json()) as { text?: string };
  return c.json({ text: (data.text || "").trim() });
});

app.all("*", async (c) => {
  if (c.env.ASSETS) {
    const res = await c.env.ASSETS.fetch(c.req.raw);
    const path = new URL(c.req.url).pathname;
    if (path.startsWith("/avatars/")) {
      const headers = new Headers(res.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      return new Response(res.body, {
        status: res.status,
        statusText: res.statusText,
        headers,
      });
    }
    return res;
  }
  return c.text("Not Found", 404);
});

export default app;
