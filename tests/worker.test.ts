import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app, { resetRateLimitStore } from "../worker/index";

const MOCK_ENV = {
  OPENAI_API_KEY: "test-key",
  OPENAI_TEXT_MODEL: "gpt-6-luna",
  OPENAI_ORCHESTRATOR_MODEL: "gpt-5.4-mini",
  OPENAI_TTS_MODEL: "gpt-4o-mini-tts",
  OPENAI_TRANSCRIBE_MODEL: "gpt-4o-mini-transcribe",
};

describe("Plenário Caótico Cloudflare Worker API", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("GET /api/health reports models and registered deputies", async () => {
    const res = await app.request("/api/health", {}, MOCK_ENV);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      models: Record<string, string>;
      registeredDeputies: Array<{ id: string }>;
    };
    expect(data.ok).toBe(true);
    expect(data.models.text).toBe("gpt-6-luna");
    expect(data.models.orchestrator).toBe("gpt-5.4-mini");
    expect(data.registeredDeputies.map((d) => d.id)).toEqual([
      "vava",
      "bento",
      "clarice",
      "jeremias",
    ]);
  });

  it("POST /api/plenary/orchestrate uses gpt-5.4-mini with reasoning=none and supports a 4th guest deputy", async () => {
    const mockFetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            topicSummary: "Debate sobre Aborto",
            openingSfx: "gavel",
            beats: [
              {
                speakerId: "bento",
                moveType: "discurso",
                targetId: "plenario",
                dramaticCue: "Defender autonomia corporal.",
                stageEvent: "🧾 Bento rasga uma planilha do Excel",
                maxChars: 200,
                muteTargetAfter: "",
              },
              {
                speakerId: "clarice",
                moveType: "aparte",
                targetId: "bento",
                dramaticCue: "Rebater Bento pela Escola de Frankfurt.",
                stageEvent: "",
                maxChars: 170,
                muteTargetAfter: "",
              },
              {
                speakerId: "guest_fl",
                moveType: "provocacao",
                targetId: "bento",
                dramaticCue: "Cobrar quanto custa o GT na planilha.",
                stageEvent: "",
                maxChars: 155,
                muteTargetAfter: "",
              },
            ],
          }),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await app.request(
      "/api/plenary/orchestrate",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: "Qual a posição sobre aborto?",
          ledger: {
            activeDeputyIds: ["vava", "bento", "clarice", "guest_fl"],
            customGuests: [
              {
                id: "guest_fl",
                name: "Dep. Faria Lima",
                party: "PNL/SP",
                roleLabel: "Planilha",
                ideology: "Privatizar tudo.",
                achillesHeel: "Fundo eleitoral.",
              },
            ],
          },
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const plan = (await res.json()) as { beats: Array<{ speakerId: string }> };
    expect(plan.beats.map((b) => b.speakerId)).toEqual([
      "bento",
      "clarice",
      "guest_fl",
    ]);

    const sentBody = JSON.parse(
      String(mockFetch.mock.calls[0]?.[1]?.body ?? "{}")
    ) as { model: string; reasoning?: { effort: string } };
    expect(sentBody.model).toBe("gpt-5.4-mini");
    expect(sentBody.reasoning?.effort).toBe("none");
  });

  it("POST /api/plenary/speak parses CRLF SSE chunks cleanly and flushes final mood", async () => {
    const encoder = new TextEncoder();
    const ssePayload =
      'data: {"type":"response.output_text.delta","delta":"Pela ordem, "}\r\n\r\n' +
      'data: {"type":"response.output_text.delta","delta":"corta o áudio dele, taquigrafia!"}';

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(ssePayload));
            controller.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      )
    );

    const res = await app.request(
      "/api/plenary/speak",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          speakerId: "vava",
          moveType: "corte_microfone",
          targetId: "bento",
          dramaticCue: "Mandar cortar o áudio",
          maxChars: 160,
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).toContain("Pela ordem, ");
    expect(rawText).toContain("corta o áudio dele, taquigrafia!");
    expect(rawText).toContain('"mood":"crise"');
    expect(rawText).toContain('"done":true');
  });

  it("POST /api/plenary/vote returns votes for all active deputies including guests", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            pauta: "PEC da Escala 6x1",
            resultado: "ADIADA_3H",
            placarPlenario: { sim: 220, nao: 195, abstencao: 14, obstrucao: 7 },
            jabutiDetectado: "Art. 4º libera rodeio isento de imposto.",
            votosDeputados: [
              { deputyId: "vava", voto: "SIM", justificativa: "Com jabuti no art. 4º!" },
              { deputyId: "bento", voto: "OBSTRUCAO", justificativa: "Queremos escala 2x5!" },
            ],
          }),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await app.request(
      "/api/plenary/vote",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "PEC da Escala 6x1",
          ledger: { activeDeputyIds: ["vava", "bento", "clarice"] },
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const record = (await res.json()) as {
      votosDeputados: Array<{ deputyId: string }>;
      placarPlenario: { sim: number; nao: number; obstrucao: number; abstencao: number };
    };
    // Even if model omitted Clarice, worker backfills every active deputy!
    expect(record.votosDeputados.map((v) => v.deputyId)).toEqual([
      "vava",
      "bento",
      "clarice",
    ]);
    expect(record.placarPlenario.obstrucao).toBeGreaterThanOrEqual(7);
  });

  it("POST /api/plenary/vote enforces tally consistency when active deputy abstains & sanitizes English 'Visitor'", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          output_text: JSON.stringify({
            pauta: "Visitor cobra posição sobre aborto",
            resultado: "REJEITADA",
            placarPlenario: { sim: 164, nao: 297, abstencao: 0, obstrucao: 0 },
            jabutiDetectado: "Art. 4º proíbe cortar microfone do rodeio.",
            votosDeputados: [
              { deputyId: "vava", voto: "ABSTENCAO", justificativa: "Só voto com relatoria!" },
              { deputyId: "bento", voto: "SIM", justificativa: "Autonomia!" },
              { deputyId: "clarice", voto: "NAO", justificativa: "Família tradicional!" },
            ],
          }),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );

    const res = await app.request(
      "/api/plenary/vote",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topic: "Aborto",
          ledger: { activeDeputyIds: ["vava", "bento", "clarice"] },
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const record = (await res.json()) as {
      pauta: string;
      placarPlenario: { abstencao: number };
    };
    expect(record.pauta).not.toContain("Visitor");
    expect(record.pauta).toContain("Visitante");
    expect(record.placarPlenario.abstencao).toBeGreaterThanOrEqual(1);
  });

  it("POST /api/plenary/speak retries automatically with fallback model if primary stream emits empty text", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          new ReadableStream({
            start(controller) {
              controller.close();
            },
          }),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            output_text:
              "Ai, meu bem, esse discurso de DCE não engana ninguém aqui no plenário!",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const res = await app.request(
      "/api/plenary/speak",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          speakerId: "clarice",
          moveType: "aparte",
          targetId: "bento",
          dramaticCue: "Rebater Bento",
          maxChars: 165,
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).toContain("discurso de DCE");
    expect(text).toContain('"done":true');
  });

  it("POST /api/plenary/speak preserves inline quoted callbacks without stripping opening quote", async () => {
    const encoder = new TextEncoder();
    const ssePayload =
      'data: {"type":"response.output_text.delta","delta":"“R$ 6 milhões”, Cabo? Isso é festa com dinheiro público!"}\n\n';

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(encoder.encode(ssePayload));
            controller.close();
          },
        }),
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      )
    );

    const res = await app.request(
      "/api/plenary/speak",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          speakerId: "clarice",
          moveType: "aparte",
          targetId: "jeremias",
          dramaticCue: "Ironizar a emenda do Cabo",
          maxChars: 180,
        }),
      },
      MOCK_ENV
    );

    expect(res.status).toBe(200);
    const rawText = await res.text();
    expect(rawText).toContain("“R$ 6 milhões”, Cabo?");
  });

  it("POST /api/plenary/tts validates empty text and streams audio/mpeg", async () => {
    const badRes = await app.request(
      "/api/plenary/tts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speakerId: "clarice", text: "" }),
      },
      MOCK_ENV
    );
    expect(badRes.status).toBe(400);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "audio/mpeg" },
      })
    );

    const okRes = await app.request(
      "/api/plenary/tts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ speakerId: "clarice", text: "Ai, meu bem!" }),
      },
      MOCK_ENV
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("Content-Type")).toContain("audio/mpeg");
  });
});
