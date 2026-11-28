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

describe("Pluggable Deputy Registry & Quarteto Caótico", () => {
  it("loads Vavá, Bento, Clarice and Cabo Jeremias with 4-way cross-rivalries and comedy angle decks", () => {
    expect(CORE_DEPUTY_REGISTRY.map((d) => d.id)).toEqual([
      "vava",
      "bento",
      "clarice",
      "jeremias",
    ]);

    const [vava, bento, clarice, jeremias] = CORE_DEPUTY_REGISTRY;
    expect(vava.knownRivalries.bento).toContain("7 votos");
    expect(vava.knownRivalries.clarice).toContain("Hotmart");
    expect(vava.knownRivalries.jeremias).toContain("estande de tiro");
    expect(bento.knownRivalries.clarice).toContain("3 babás");
    expect(bento.knownRivalries.jeremias).toContain("Shopee");
    expect(clarice.knownRivalries.bento).toContain("matcha");
    expect(clarice.knownRivalries.jeremias).toContain("megafone");
    expect(jeremias.knownRivalries.bento).toContain("URSAL");
    expect(jeremias.knownRivalries.clarice).toContain("ALIANÇA TÓXICA");

    for (const dep of CORE_DEPUTY_REGISTRY) {
      expect(dep.comedyAngles?.length ?? 0).toBeGreaterThanOrEqual(6);
    }

    expect(vava.coreMind).not.toMatch(/quântico|órbita|chip cerebral/i);
  });

  it("plugs a 5th custom deputy dynamically into peer dossiers and JSON schemas without touching core code", () => {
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
      ["vava", "bento", "clarice", "jeremias", "guest_farialima"],
      [guestInput]
    );
    expect(active).toHaveLength(5);

    const vavaDossier = buildPeerDossier(active[0], active);
    expect(vavaDossier).toContain("Dep. Enzo");
    expect(vavaDossier).toContain("fundo eleitoral público");

    const guestDossier = buildPeerDossier(active[4], active);
    expect(guestDossier).toContain("Dr. Vavá");
    expect(guestDossier).toContain("Prof. Bento");
    expect(guestDossier).toContain("Dep. Clarice");
    expect(guestDossier).toContain("Cabo Jeremias");

    const ids = active.map((d) => d.id);
    const orchSchema = buildOrchestrateSchema(ids);
    expect(orchSchema.properties.beats.items.properties.speakerId.enum).toContain(
      "guest_farialima"
    );
    expect(orchSchema.properties.beats.items.required).toContain("stageEvent");
    const dirSchema = buildDirectorSchema(ids);
    expect(dirSchema.properties.act.properties.authorId.enum).toContain(
      "guest_farialima"
    );
    const voteSchema = buildNominalVoteSchema(ids);
    expect(
      voteSchema.properties.votosDeputados.items.properties.deputyId.enum
    ).toContain("guest_farialima");
  });

  it("infers moods accurately across all 4 deputies including Cabo Jeremias", () => {
    const [vava, bento, clarice, jeremias] = CORE_DEPUTY_REGISTRY;
    expect(
      inferDeputyMood(vava, "Corta o áudio dele, taquigrafia! Pela ordem!")
    ).toBe("crise");
    expect(
      inferDeputyMood(vava, "Vamos fazer uma composição e enfiar um jabuti.")
    ).toBe("acordo");
    expect(
      inferDeputyMood(
        bento,
        "O matcha de 48 reais na executiva pra Paris é descanso laboral."
      )
    ).toBe("matcha");
    expect(
      inferDeputyMood(
        bento,
        "Nós, o povo soviético, vamos estatizar na canetada!"
      )
    ).toBe("live");
    expect(
      inferDeputyMood(clarice, "Enzo, corta esse trecho pro Reels agora!")
    ).toBe("reels");
    expect(
      inferDeputyMood(clarice, "Cupom FAMILIA10 na Hotmart, 12x de R$ 197!")
    ).toBe("livro");
    expect(
      inferDeputyMood(jeremias, "GLÓRIA! Isso é complô da URSAL com chip no PIX!")
    ).toBe("profecia");
    expect(
      inferDeputyMood(jeremias, "Caneca camuflada na Shopee com cupom CAVEIRA10!")
    ).toBe("live");
    expect(
      inferDeputyMood(jeremias, "Paga 30 flexões na rampa no Padrão Caveira!")
    ).toBe("crise");
  });

  it("injects dual cooldown, madrugadaMode boost, cross-talk hook and comedy angle into speaker instructions", () => {
    const ledger = createInitialPlenaryLedger(
      "jornalista",
      ["vava", "bento", "clarice", "jeremias"],
      [],
      true
    );
    ledger.cooldownByDeputy.bento = ["matcha de 48 reais"];
    ledger.roomCooldown = ["Escola de Frankfurt"];

    const prompt = buildPlenarySpeakerInstructions({
      speaker: CORE_DEPUTY_REGISTRY[1],
      activeDeputies: CORE_DEPUTY_REGISTRY,
      ledger,
      moveType: "aparte",
      targetId: "clarice",
      dramaticCue: "Rebata a fala anterior da Clarice.",
      maxChars: 190,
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
    expect(prompt).toContain("MODO MADRUGADA DAS 3H ATIVO");
    expect(prompt).toContain("GANCHO OBRIGATÓRIO DE FOGO CRUZADO");
    expect(prompt).toContain("ÂNGULO CÔMICO PRIORITÁRIO");
  });
});
