import { describe, expect, it } from "vitest";
import {
  CORE_DEPUTY_REGISTRY,
  buildPeerDossier,
  buildPlenarySpeakerInstructions,
  createCustomGuestDeputy,
  inferDeputyMood,
  resolveActiveDeputies,
} from "../src/shared/personas/registry";
import {
  buildDirectorSchema,
  buildNominalVoteSchema,
  buildOrchestrateSchema,
} from "../src/shared/orchestratorSchema";
import { createInitialPlenaryLedger } from "../src/shared/plenaryState";

describe("Pluggable Deputy Registry & Persona Lapidação", () => {
  it("loads Vavá, Bento and Clarice with mutual cross-rivalries and costumes/aborto stances", () => {
    expect(CORE_DEPUTY_REGISTRY.map((d) => d.id)).toEqual([
      "vava",
      "bento",
      "clarice",
    ]);

    const [vava, bento, clarice] = CORE_DEPUTY_REGISTRY;
    expect(vava.knownRivalries.bento).toContain("7 votos");
    expect(vava.knownRivalries.clarice).toContain("Hotmart");
    expect(bento.knownRivalries.clarice).toContain("3 babás");
    expect(bento.knownRivalries.vava).toContain("rodeio");
    expect(clarice.knownRivalries.bento).toContain("matcha");
    expect(clarice.knownRivalries.vava).toContain("Centrão");

    expect(vava.plenaryStances.costumes_aborto).toContain("jabuti");
    expect(bento.plenaryStances.costumes_aborto).toContain("autoridade absoluta");
    expect(clarice.plenaryStances.costumes_aborto).toContain("Escola de Frankfurt");

    // Vavá stays 100% analog (no sci-fi mentions)
    expect(vava.coreMind).not.toMatch(/quântico|órbita|chip cerebral/i);
  });

  it("plugs a 4th custom deputy dynamically into peer dossiers and JSON schemas without touching core code", () => {
    const guestInput = {
      id: "guest_farialima",
      name: "Dep. Enzo Faria Lima",
      party: "PNL/SP",
      roleLabel: "Bancada da Planilha",
      ideology: "Quer privatizar até o ar condicionado da Câmara.",
      achillesHeel: "Recebeu R$ 8M de fundo eleitoral público.",
    };

    const guest = createCustomGuestDeputy(guestInput, 0);
    expect(guest.id).toBe("guest_farialima");
    expect(guest.isGuest).toBe(true);

    const active = resolveActiveDeputies(
      ["vava", "bento", "clarice", "guest_farialima"],
      [guestInput]
    );
    expect(active).toHaveLength(4);

    // Existing deputies automatically learn about the 4th deputy's Achilles heel!
    const vavaDossier = buildPeerDossier(active[0], active);
    expect(vavaDossier).toContain("Dep. Enzo");
    expect(vavaDossier).toContain("fundo eleitoral público");

    // And the 4th deputy automatically learns about Vavá, Bento and Clarice!
    const guestDossier = buildPeerDossier(active[3], active);
    expect(guestDossier).toContain("Dr. Vavá");
    expect(guestDossier).toContain("Prof. Bento");
    expect(guestDossier).toContain("Dep. Clarice");

    // Dynamic schemas include the 4th deputy ID cleanly
    const ids = active.map((d) => d.id);
    const orchSchema = buildOrchestrateSchema(ids);
    expect(orchSchema.properties.beats.items.properties.speakerId.enum).toContain(
      "guest_farialima"
    );
    const dirSchema = buildDirectorSchema(ids);
    expect(dirSchema.properties.act.properties.authorId.enum).toContain(
      "guest_farialima"
    );
    const voteSchema = buildNominalVoteSchema(ids);
    expect(
      voteSchema.properties.votosDeputados.items.properties.deputyId.enum
    ).toContain("guest_farialima");
  });

  it("infers moods accurately from satirical plenary speeches", () => {
    const [vava, bento, clarice] = CORE_DEPUTY_REGISTRY;
    expect(
      inferDeputyMood(vava, "Corta o áudio dele, taquigrafia! Pela ordem!")
    ).toBe("crise");
    expect(
      inferDeputyMood(vava, "Vamos fazer uma composição e enfiar um jabuti.")
    ).toBe("acordo");
    expect(
      inferDeputyMood(bento, "O matcha de 48 reais na executiva pra Paris é descanso laboral.")
    ).toBe("matcha");
    expect(
      inferDeputyMood(bento, "Nós, o povo soviético, vamos estatizar na canetada!")
    ).toBe("live");
    expect(
      inferDeputyMood(clarice, "Enzo, corta esse trecho pro Reels agora!")
    ).toBe("reels");
    expect(
      inferDeputyMood(clarice, "Cupom FAMILIA10 na Hotmart, 12x de R$ 197!")
    ).toBe("livro");
  });

  it("injects dual cooldown (per-deputy + room-wide) and transcript into speaker instructions", () => {
    const [vava, bento, clarice] = CORE_DEPUTY_REGISTRY;
    const ledger = createInitialPlenaryLedger("jornalista");
    ledger.cooldownByDeputy.bento = ["matcha de 48 reais"];
    ledger.roomCooldown = ["Escola de Frankfurt"];

    const prompt = buildPlenarySpeakerInstructions({
      speaker: bento,
      activeDeputies: [vava, bento, clarice],
      ledger,
      moveType: "aparte",
      targetId: "clarice",
      dramaticCue: "Rebata a fala anterior da Clarice sobre família.",
      maxChars: 170,
      recentTurns: [
        {
          id: "t1",
          speakerId: "clarice",
          speakerName: "Dep. Clarice",
          content: "Isso é cartilha de Davos contra a família!",
          createdAt: Date.now(),
        },
      ],
    });

    expect(prompt).toContain("matcha de 48 reais");
    expect(prompt).toContain("Escola de Frankfurt");
    expect(prompt).toContain("Isso é cartilha de Davos");
    expect(prompt).toContain("Jornalista da TV Câmara");
    expect(prompt).toContain("entre 95 e 170 caracteres");
  });
});
