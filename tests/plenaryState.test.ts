import { describe, expect, it } from "vitest";
import {
  applyDirectorPatchToLedger,
  createInitialPlenaryLedger,
  sanitizeDirectorPatch,
  sanitizeOrchestratorPlan,
} from "../src/shared/plenaryState";

describe("Plenary State Engine & Organized Chaos Sanitizer", () => {
  it("applies director patches, updates dual cooldowns, emits inline act and suspends at 0% decoro", () => {
    const initial = createInitialPlenaryLedger();
    initial.meters.decoro = 15;

    const { ledger, createdAct } = applyDirectorPatchToLedger(
      initial,
      {
        meterDelta: {
          tumulto: 24,
          audienciaK: 30,
          custoBilhoes: 45,
          decoro: -25,
        },
        usedTropesByDeputy: [
          { deputyId: "bento", tropes: ["povo soviético"] },
          { deputyId: "clarice", tropes: ["ring light"] },
        ],
        newFacts: ["Vavá ameaçou votar às 3h"],
        headlineTicker: "CAOS TOTAL NA VOTAÇÃO DO ABORTO",
        suggestedMoves: [
          { label: "🔥 Apertar Vavá", prompt: "Cade o jabuti?", tone: "gasolina" },
          { label: "🪞 Cobrar Bento", prompt: "E Paris?", tone: "expor" },
          { label: "🤝 Negociar", prompt: "Fechamos relatoria?", tone: "acordo" },
        ],
        act: {
          type: "emenda_jabuti",
          authorId: "vava",
          titulo: "Emenda Jabuti do Rodeio",
          corpo: "Inclui R$ 12M pro rodeio do cunhado no artigo 4º.",
          rodape: "Aprovado no apagar das luzes.",
          valorTag: "R$ 12M",
        },
      },
      (id) => (id === "vava" ? "Dr. Vavá" : id)
    );

    expect(ledger.meters.decoro).toBe(0);
    expect(ledger.suspended).toBe(true);
    expect(ledger.meters.custoBilhoes).toBe(45);
    expect(ledger.cooldownByDeputy.bento).toContain("povo soviético");
    expect(ledger.roomCooldown).toContain("povo soviético");
    expect(ledger.roomCooldown).toContain("ring light");
    expect(createdAct).not.toBeNull();
    expect(createdAct?.authorName).toBe("Dr. Vavá");
    expect(ledger.acts).toHaveLength(1);
    expect(ledger.tickerText).toContain("CAOS TOTAL");
  });

  it("strips muted deputies, deduplicates consecutive speakers, and restricts muteTargetAfter to Vavá", () => {
    const plan = sanitizeOrchestratorPlan(
      {
        topicSummary: "Debate sobre Aborto",
        openingSfx: "gavel",
        beats: [
          {
            speakerId: "bento", // muted — must be stripped!
            moveType: "discurso",
            targetId: "plenario",
            dramaticCue: "Falar",
            maxChars: 180,
            muteTargetAfter: "",
          },
          {
            speakerId: "clarice",
            moveType: "discurso",
            targetId: "plenario",
            dramaticCue: "Atacar pauta",
            maxChars: 200,
            muteTargetAfter: "vava", // Clarice cannot mute — must be stripped!
          },
          {
            speakerId: "clarice", // duplicate consecutive — must be stripped!
            moveType: "aparte",
            targetId: "vava",
            dramaticCue: "Repetir",
            maxChars: 150,
            muteTargetAfter: "",
          },
          {
            speakerId: "vava",
            moveType: "corte_microfone",
            targetId: "clarice",
            dramaticCue: "Cortar áudio da Clarice",
            maxChars: 160,
            muteTargetAfter: "clarice",
          },
        ],
      },
      ["vava", "bento", "clarice"],
      ["bento"]
    );

    expect(plan.beats).toHaveLength(2);
    expect(plan.beats[0].speakerId).toBe("clarice");
    expect(plan.beats[0].muteTargetAfter).toBe("");
    expect(plan.beats[1].speakerId).toBe("vava");
    expect(plan.beats[1].muteTargetAfter).toBe("clarice");
  });

  it("prevents a deputy muted by Vavá on beat 0 from speaking on later beats of the same round", () => {
    const plan = sanitizeOrchestratorPlan(
      {
        topicSummary: "Debate quente",
        openingSfx: "gavel",
        beats: [
          {
            speakerId: "vava",
            moveType: "corte_microfone",
            targetId: "bento",
            dramaticCue: "Cortar áudio do Bento",
            stageEvent: "",
            maxChars: 170,
            muteTargetAfter: "bento",
          },
          {
            speakerId: "bento",
            moveType: "aparte",
            targetId: "vava",
            dramaticCue: "Tentar falar mutado",
            stageEvent: "",
            maxChars: 160,
            muteTargetAfter: "",
          },
          {
            speakerId: "clarice",
            moveType: "provocacao",
            targetId: "vava",
            dramaticCue: "Zombar do corte",
            stageEvent: "",
            maxChars: 170,
            muteTargetAfter: "",
          },
        ],
      },
      ["vava", "bento", "clarice", "jeremias"],
      []
    );

    expect(plan.beats.map((b) => b.speakerId)).toEqual(["vava", "clarice"]);
  });

  it("sanitizes malformed director output and scrubs English 'Visitor'", () => {
    const clean = sanitizeDirectorPatch(
      {
        meterDelta: { tumulto: 999, audienciaK: -99, custoBilhoes: 500, decoro: -100 },
        usedTropesByDeputy: [{ deputyId: "invalid", tropes: ["x"] }, { deputyId: "vava", tropes: ["jabuti"] }],
        newFacts: ["Visitor pressionou o plenário"],
        headlineTicker: "Visitor enfrenta Vavá",
        suggestedMoves: [],
        act: { type: "invalid_type", authorId: "unknown", titulo: "x", corpo: "y", rodape: "", valorTag: "" },
      },
      ["vava", "bento"]
    );

    expect(clean.meterDelta.tumulto).toBe(32);
    expect(clean.meterDelta.decoro).toBe(-30);
    expect(clean.usedTropesByDeputy).toEqual([{ deputyId: "vava", tropes: ["jabuti"] }]);
    expect(clean.newFacts[0]).toBe("Visitante pressionou o plenário");
    expect(clean.headlineTicker).toBe("Visitante enfrenta Vavá");
    expect(clean.act.type).toBe("none");
  });
});
