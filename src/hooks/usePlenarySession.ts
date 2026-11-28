import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CORE_DEPUTY_REGISTRY,
  getDeputyById,
  inferDeputyMood,
  resolveActiveDeputies,
} from "../shared/personas/registry";
import type { CustomGuestDeputyInput, DeputyPersona } from "../shared/personas/types";
import {
  applyDirectorPatchToLedger,
  createInitialPlenaryLedger,
  type NominalVoteRecord,
  type OrchestratorPlan,
  type PlenaryAct,
  type PlenaryDirectorPatch,
  type PlenaryLedger,
  type PlenaryTurn,
} from "../shared/plenaryState";
import {
  INITIAL_OPENING_TURNS,
  VISITOR_ROLES,
  type VisitorRoleId,
} from "../shared/topics";
import { plenarySfx } from "../audio/plenarySfx";

const STORAGE_KEY = "plenariocaotico_v2_state";

interface PersistedBench {
  visitorRoleId: VisitorRoleId;
  activeDeputyIds: string[];
  customGuests: CustomGuestDeputyInput[];
  madrugadaMode?: boolean;
}

function loadPersistedBench(): PersistedBench {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        visitorRoleId: "cidadao",
        activeDeputyIds: CORE_DEPUTY_REGISTRY.map((d) => d.id),
        customGuests: [],
        madrugadaMode: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedBench>;
    return {
      visitorRoleId:
        parsed.visitorRoleId && parsed.visitorRoleId in VISITOR_ROLES
          ? parsed.visitorRoleId
          : "cidadao",
      activeDeputyIds:
        Array.isArray(parsed.activeDeputyIds) && parsed.activeDeputyIds.length >= 2
          ? parsed.activeDeputyIds
          : CORE_DEPUTY_REGISTRY.map((d) => d.id),
      customGuests: Array.isArray(parsed.customGuests) ? parsed.customGuests : [],
      madrugadaMode: Boolean(parsed.madrugadaMode),
    };
  } catch {
    return {
      visitorRoleId: "cidadao",
      activeDeputyIds: CORE_DEPUTY_REGISTRY.map((d) => d.id),
      customGuests: [],
      madrugadaMode: false,
    };
  }
}

function buildOpeningTurns(activeDeputies: DeputyPersona[]): PlenaryTurn[] {
  const activeSet = new Set(activeDeputies.map((d) => d.id));
  const filtered = INITIAL_OPENING_TURNS.filter((t) => activeSet.has(t.speakerId));
  const now = Date.now();
  const baseTurns: PlenaryTurn[] = filtered.map((t, i) => ({
    id: `open-${i}-${now}`,
    speakerId: t.speakerId,
    speakerName: t.speakerName,
    party: t.party,
    moveType: t.moveType,
    mood: t.mood,
    content: t.content,
    createdAt: now + i * 100,
  }));

  const guestDeputies = activeDeputies.filter((d) => d.isGuest);
  guestDeputies.forEach((g, idx) => {
    baseTurns.push({
      id: `open-guest-${g.id}-${now + idx}`,
      speakerId: g.id,
      speakerName: g.shortName,
      party: g.party,
      moveType: "discurso",
      mood: g.avatars.defaultMood,
      content: `${g.shortName} (${g.party}) presente em plenário! Pode mandar a pauta que eu já cheguei com discurso afiado.`,
      createdAt: now + 400 + idx * 100,
    });
  });

  return baseTurns;
}

export function usePlenarySession() {
  const initialBench = useMemo(() => loadPersistedBench(), []);
  const [ledger, setLedger] = useState<PlenaryLedger>(() =>
    createInitialPlenaryLedger(
      initialBench.visitorRoleId,
      initialBench.activeDeputyIds,
      initialBench.customGuests,
      Boolean(initialBench.madrugadaMode)
    )
  );

  const activeDeputies = useMemo(
    () => resolveActiveDeputies(ledger.activeDeputyIds, ledger.customGuests),
    [ledger.activeDeputyIds, ledger.customGuests]
  );

  const [turns, setTurns] = useState<PlenaryTurn[]>(() =>
    buildOpeningTurns(
      resolveActiveDeputies(
        initialBench.activeDeputyIds,
        initialBench.customGuests
      )
    )
  );

  const [moodByDeputy, setMoodByDeputy] = useState<Record<string, string>>({});
  const [reactionByDeputy, setReactionByDeputy] = useState<Record<string, string>>({});
  const [speakingDeputyId, setSpeakingDeputyId] = useState<string | null>(null);
  const [queuedSpeakerLabel, setQueuedSpeakerLabel] = useState<string>("");
  const [isRunningRound, setIsRunningRound] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [audioRadioEnabled, setAudioRadioEnabled] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [focusedDeputyId, setFocusedDeputyId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const ledgerRef = useRef(ledger);
  const turnsRef = useRef(turns);
  const audioRadioRef = useRef(audioRadioEnabled);

  useEffect(() => {
    ledgerRef.current = ledger;
  }, [ledger]);
  useEffect(() => {
    turnsRef.current = turns;
  }, [turns]);
  useEffect(() => {
    audioRadioRef.current = audioRadioEnabled;
  }, [audioRadioEnabled]);

  useEffect(() => {
    try {
      const payload: PersistedBench = {
        visitorRoleId: ledger.visitorRoleId,
        activeDeputyIds: ledger.activeDeputyIds,
        customGuests: ledger.customGuests,
        madrugadaMode: ledger.madrugadaMode,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore private storage quota
    }
  }, [
    ledger.visitorRoleId,
    ledger.activeDeputyIds,
    ledger.customGuests,
    ledger.madrugadaMode,
  ]);

  const stopActiveAudio = useCallback(() => {
    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = "";
      activeAudioRef.current = null;
    }
  }, []);

  const interruptRound = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    stopActiveAudio();
    setSpeakingDeputyId(null);
    setQueuedSpeakerLabel("");
    setIsRunningRound(false);
    setReactionByDeputy({});
    setTurns((prev) =>
      prev.map((t) =>
        t.streaming ? { ...t, streaming: false, interrupted: true } : t
      )
    );
  }, [stopActiveAudio]);

  const playDeputyTts = useCallback(
    async (
      speakerId: string,
      text: string,
      customGuests: CustomGuestDeputyInput[],
      signal: AbortSignal
    ): Promise<void> => {
      if (!audioRadioRef.current || !text.trim() || signal.aborted) return;
      try {
        const res = await fetch("/api/plenary/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ speakerId, text, customGuests }),
          signal,
        });
        if (!res.ok || signal.aborted) return;
        const blob = await res.blob();
        if (signal.aborted) return;
        const url = URL.createObjectURL(blob);
        await new Promise<void>((resolve) => {
          const audio = new Audio(url);
          activeAudioRef.current = audio;
          const cleanup = () => {
            URL.revokeObjectURL(url);
            if (activeAudioRef.current === audio) {
              activeAudioRef.current = null;
            }
            resolve();
          };
          audio.onended = cleanup;
          audio.onerror = cleanup;
          signal.addEventListener(
            "abort",
            () => {
              audio.pause();
              cleanup();
            },
            { once: true }
          );
          audio.play().catch(cleanup);
        });
      } catch {
        // graceful fallback if audio blocked or aborted
      }
    },
    []
  );

  const runPlenaryRound = useCallback(
    async (options: {
      userMessage?: string;
      topicTitle?: string;
      continueChaos?: boolean;
    }) => {
      const trimmed = options.userMessage?.trim() ?? "";
      const continueChaos = Boolean(options.continueChaos);
      if (!continueChaos && !trimmed) return;

      // Interrupt any ongoing burst cleanly so user immediately takes the floor!
      if (abortRef.current) {
        interruptRound();
      }

      setErrorBanner(null);
      const controller = new AbortController();
      abortRef.current = controller;
      setIsRunningRound(true);

      const currentLedger = ledgerRef.current;
      const currentDeputies = resolveActiveDeputies(
        currentLedger.activeDeputyIds,
        currentLedger.customGuests
      );
      const visitorRole =
        VISITOR_ROLES[currentLedger.visitorRoleId] ?? VISITOR_ROLES.cidadao;

      let workingTurns = [...turnsRef.current];
      const roundCollectedTurns: PlenaryTurn[] = [];

      if (!continueChaos && trimmed) {
        const userTurn: PlenaryTurn = {
          id: `usr-${Date.now().toString(36)}`,
          speakerId: "user",
          speakerName: `Você (${visitorRole.shortLabel})`,
          content: trimmed,
          createdAt: Date.now(),
        };
        workingTurns = [...workingTurns, userTurn];
        roundCollectedTurns.push(userTurn);
        setTurns(workingTurns);
      }

      const nextTopic =
        options.topicTitle?.trim() ||
        (!continueChaos && trimmed && currentLedger.roundCount === 0
          ? trimmed.slice(0, 96)
          : currentLedger.currentTopic);

      if (nextTopic !== currentLedger.currentTopic) {
        setLedger((prev) => ({ ...prev, currentTopic: nextTopic, suspended: false }));
      }

      setQueuedSpeakerLabel("Mesa Diretora organizando os microfones...");

      try {
        const orchRes = await fetch("/api/plenary/orchestrate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ledger: { ...currentLedger, currentTopic: nextTopic },
            userMessage: trimmed,
            continueChaos,
            focusedDeputyId,
            recentTurns: workingTurns.slice(-10),
          }),
          signal: controller.signal,
        });

        if (!orchRes.ok) {
          const errJson = (await orchRes.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errJson.error || "Mesa Diretora não respondeu.");
        }

        const plan = (await orchRes.json()) as OrchestratorPlan;
        if (controller.signal.aborted) return;

        if (plan.topicSummary && !options.topicTitle && !continueChaos) {
          setLedger((prev) => ({
            ...prev,
            currentTopic:
              prev.roundCount === 0 ? plan.topicSummary : prev.currentTopic,
          }));
        }

        if (plan.openingSfx === "gavel") plenarySfx.playGavel();
        else if (plan.openingSfx === "bell") plenarySfx.playVotingBell();
        else if (plan.openingSfx === "whistle") plenarySfx.playWhistle();
        else if (plan.openingSfx === "crowd") plenarySfx.playCrowdReact();
        else if (plan.openingSfx === "murmur") plenarySfx.playMurmur();

        // Clear focused target once honored
        if (focusedDeputyId) setFocusedDeputyId(null);

        const nextMutedIds: string[] = [];
        let lastSpeakerTurnId: string | null = null;

        for (let i = 0; i < plan.beats.length; i++) {
          if (controller.signal.aborted) break;
          const beat = plan.beats[i];
          const speaker = getDeputyById(beat.speakerId, currentDeputies);
          if (!speaker) continue;

          const nextBeat = plan.beats[i + 1];
          const nextSpeaker = nextBeat
            ? getDeputyById(nextBeat.speakerId, currentDeputies)
            : null;

          setSpeakingDeputyId(speaker.id);
          setQueuedSpeakerLabel(
            nextSpeaker
              ? `No ar: ${speaker.shortName} · Na fila: ${nextSpeaker.shortName} pediu ${
                  nextBeat.moveType === "pela_ordem" ? "Pela Ordem" : "aparte"
                }...`
              : `No ar: ${speaker.shortName} fechando a rodada...`
          );

          // Listening reactions on non-speaking deputies!
          const reactions: Record<string, string> = {};
          const listeningMoods: Record<string, string> = {};
          currentDeputies.forEach((d) => {
            if (d.id === speaker.id) {
              listeningMoods[d.id] = speaker.avatars.speakingMood;
            } else if (beat.targetId === d.id) {
              reactions[d.id] = d.listeningReactions.provoked;
              listeningMoods[d.id] = d.avatars.crisisMood;
            } else {
              reactions[d.id] =
                d.seatRole === "presidencia"
                  ? d.listeningReactions.scheming
                  : d.listeningReactions.smug;
            }
          });
          setReactionByDeputy(reactions);
          setMoodByDeputy((prev) => ({ ...prev, ...listeningMoods }));

          if (beat.moveType === "pela_ordem") plenarySfx.playGavel();
          else if (beat.moveType === "corte_microfone") plenarySfx.playMicCut();
          else if (speaker.id === "jeremias" && beat.stageEvent) plenarySfx.playWhistle();
          else if (beat.stageEvent) plenarySfx.playCrowdReact();
          else if (i > 0) plenarySfx.playTurnTick();

          const turnId = `dep-${speaker.id}-${Date.now().toString(36)}-${i}`;
          lastSpeakerTurnId = turnId;
          const placeholder: PlenaryTurn = {
            id: turnId,
            speakerId: speaker.id,
            speakerName: speaker.shortName,
            party: speaker.party,
            moveType: beat.moveType,
            targetId: beat.targetId,
            mood: speaker.avatars.speakingMood,
            stageEvent: beat.stageEvent || undefined,
            content: "",
            createdAt: Date.now(),
            streaming: true,
          };

          workingTurns = [...workingTurns, placeholder];
          setTurns(workingTurns);

          const speakRes = await fetch("/api/plenary/speak", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              speakerId: speaker.id,
              moveType: beat.moveType,
              targetId: beat.targetId,
              dramaticCue: beat.dramaticCue,
              maxChars: beat.maxChars,
              ledger: ledgerRef.current,
              recentTurns: workingTurns.slice(0, -1).slice(-12),
            }),
            signal: controller.signal,
          });

          if (!speakRes.ok || !speakRes.body) {
            throw new Error(`Falha ao abrir microfone de ${speaker.shortName}`);
          }

          const reader = speakRes.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = "";
          let assembled = "";
          let finalMood = speaker.avatars.speakingMood;

          const handleSseBlock = (block: string) => {
            for (const rawLine of block.split("\n")) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const str = line.slice(5).trim();
              if (!str || str === "[DONE]") continue;
              try {
                const evt = JSON.parse(str) as {
                  delta?: string;
                  done?: boolean;
                  text?: string;
                  mood?: string;
                };
                if (evt.delta) {
                  assembled += evt.delta;
                  const inferred = inferDeputyMood(speaker, assembled, beat.moveType);
                  finalMood = inferred;
                  setMoodByDeputy((prev) =>
                    prev[speaker.id] === inferred
                      ? prev
                      : { ...prev, [speaker.id]: inferred }
                  );
                  setTurns((prev) =>
                    prev.map((t) =>
                      t.id === turnId ? { ...t, content: assembled, mood: inferred } : t
                    )
                  );
                }
                if (evt.done) {
                  if (typeof evt.text === "string" && evt.text.trim()) {
                    assembled = evt.text.trim();
                  }
                  if (evt.mood) {
                    finalMood = evt.mood;
                  }
                }
              } catch {
                // ignore malformed chunk
              }
            }
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            sseBuffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
            let sep = sseBuffer.indexOf("\n\n");
            while (sep !== -1) {
              const block = sseBuffer.slice(0, sep);
              sseBuffer = sseBuffer.slice(sep + 2);
              handleSseBlock(block);
              sep = sseBuffer.indexOf("\n\n");
            }
          }
          if (sseBuffer.trim()) {
            handleSseBlock(sseBuffer);
          }

          const finalTurn: PlenaryTurn = {
            ...placeholder,
            content: assembled.trim() || "Pela ordem, nobre colega!",
            mood: finalMood,
            streaming: false,
          };

          workingTurns = workingTurns.map((t) => (t.id === turnId ? finalTurn : t));
          roundCollectedTurns.push(finalTurn);
          setTurns(workingTurns);
          setMoodByDeputy((prev) => ({ ...prev, [speaker.id]: finalMood }));

          if (beat.muteTargetAfter) {
            nextMutedIds.push(beat.muteTargetAfter);
            plenarySfx.playMicCut();
            setLedger((prev) => ({
              ...prev,
              mutedDeputyIds: Array.from(
                new Set([...prev.mutedDeputyIds, beat.muteTargetAfter!])
              ),
            }));
          }

          if (audioRadioRef.current && !controller.signal.aborted) {
            await playDeputyTts(
              speaker.id,
              finalTurn.content,
              currentLedger.customGuests,
              controller.signal
            );
          } else if (i < plan.beats.length - 1 && !controller.signal.aborted) {
            // Snappy 320ms TV camera cut beat between speakers
            await new Promise((r) => setTimeout(r, 320));
          }
        }

        // Release mutes from previous round unless freshly applied this round
        setLedger((prev) => ({
          ...prev,
          mutedDeputyIds: nextMutedIds,
        }));

        // Unlock composer immediately! Run Director asynchronously in background.
        setSpeakingDeputyId(null);
        setQueuedSpeakerLabel("");
        setReactionByDeputy({});
        setIsRunningRound(false);
        abortRef.current = null;

        if (!controller.signal.aborted && roundCollectedTurns.length > 0) {
          void fetch("/api/plenary/director", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ledger: ledgerRef.current,
              roundTurns: roundCollectedTurns,
            }),
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((patch: PlenaryDirectorPatch | null) => {
              if (!patch) return;
              const { ledger: updated, createdAct } = applyDirectorPatchToLedger(
                ledgerRef.current,
                patch,
                (id) => getDeputyById(id, currentDeputies)?.shortName ?? id
              );
              setLedger(updated);
              if (createdAct && lastSpeakerTurnId) {
                const targetTurnId = lastSpeakerTurnId;
                setTurns((prev) =>
                  prev.map((t) =>
                    t.id === targetTurnId ? { ...t, actId: createdAct.id } : t
                  )
                );
              }
            })
            .catch(() => {
              // background telemetry never breaks UX
            });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : "Instabilidade no microfone do plenário. Tente novamente."
          );
        }
        setSpeakingDeputyId(null);
        setQueuedSpeakerLabel("");
        setReactionByDeputy({});
        setIsRunningRound(false);
        abortRef.current = null;
      }
    },
    [focusedDeputyId, interruptRound, playDeputyTts]
  );

  const triggerNominalVote = useCallback(async () => {
    if (isVoting) return;
    if (isRunningRound) interruptRound();
    setIsVoting(true);
    setErrorBanner(null);
    plenarySfx.playVotingBell();

    try {
      const res = await fetch("/api/plenary/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ledger: ledgerRef.current,
          topic: ledgerRef.current.currentTopic,
          recentTurns: turnsRef.current.slice(-12),
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Painel eletrônico indisponível.");
      }
      const voteRecord = (await res.json()) as NominalVoteRecord;
      setLedger((prev) => ({
        ...prev,
        votes: [voteRecord, ...prev.votes].slice(0, 12),
        tickerText: `PAINEL ELETRÔNICO: "${voteRecord.pauta.toUpperCase()}" → ${voteRecord.resultado.replace(
          "_",
          " "
        )} (${voteRecord.placarPlenario.sim} SIM × ${voteRecord.placarPlenario.nao} NÃO)`,
      }));
      const voteTurn: PlenaryTurn = {
        id: `vote-card-${voteRecord.id}`,
        speakerId: "mesa",
        speakerName: "Mesa Diretora · Painel Eletrônico",
        party: voteRecord.numeroSessao,
        content: `Votação nominal concluída: ${voteRecord.pauta}`,
        createdAt: Date.now(),
        voteId: voteRecord.id,
      };
      setTurns((prev) => [...prev, voteTurn]);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Erro ao abrir painel de votação."
      );
    } finally {
      setIsVoting(false);
    }
  }, [interruptRound, isRunningRound, isVoting]);

  const toggleDeputy = useCallback((deputyId: string) => {
    setLedger((prev) => {
      const exists = prev.activeDeputyIds.includes(deputyId);
      if (exists && prev.activeDeputyIds.length <= 2) {
        return prev; // minimum 2 deputies for a plenary clash!
      }
      const nextIds = exists
        ? prev.activeDeputyIds.filter((id) => id !== deputyId)
        : [...prev.activeDeputyIds, deputyId];
      return { ...prev, activeDeputyIds: nextIds };
    });
  }, []);

  const addCustomGuest = useCallback((guest: CustomGuestDeputyInput) => {
    const cleanId = `guest_${Date.now().toString(36).slice(-5)}`;
    const withId: CustomGuestDeputyInput = { ...guest, id: cleanId };
    setLedger((prev) => {
      const nextGuests = [...prev.customGuests, withId].slice(0, 3);
      const nextIds = Array.from(new Set([...prev.activeDeputyIds, cleanId]));
      return {
        ...prev,
        customGuests: nextGuests,
        activeDeputyIds: nextIds,
        tickerText: `NOVA BANCADA EM PLENÁRIO: ${guest.name.toUpperCase()} (${guest.party.toUpperCase()}) ASSUME A TRIBUNA!`,
      };
    });
    setTurns((prev) => [
      ...prev,
      {
        id: `join-${cleanId}`,
        speakerId: cleanId,
        speakerName: guest.name.split(/\s+/).slice(0, 2).join(" "),
        party: guest.party.toUpperCase(),
        moveType: "discurso",
        content: `Pela ordem! ${guest.name} (${guest.party.toUpperCase()}) acaba de assumir a tribuna pela ${
          guest.roleLabel.trim() || "bancada convidada"
        }! Pode mandar a pauta que eu já cheguei com o discurso afiado.`,
        createdAt: Date.now(),
      },
    ]);
  }, []);

  const removeCustomGuest = useCallback((guestId: string) => {
    setLedger((prev) => {
      const nextGuests = prev.customGuests.filter((g) => g.id !== guestId);
      const nextIds = prev.activeDeputyIds.filter((id) => id !== guestId);
      return {
        ...prev,
        customGuests: nextGuests,
        activeDeputyIds:
          nextIds.length >= 2 ? nextIds : CORE_DEPUTY_REGISTRY.map((d) => d.id),
      };
    });
  }, []);

  const setVisitorRole = useCallback((roleId: VisitorRoleId) => {
    setLedger((prev) => ({ ...prev, visitorRoleId: roleId }));
  }, []);

  const toggleSfxMute = useCallback(() => {
    setSfxMuted((prev) => {
      const next = !prev;
      plenarySfx.setMuted(next);
      return next;
    });
  }, []);

  const toggleAudioRadio = useCallback(() => {
    setAudioRadioEnabled((prev) => {
      if (prev) stopActiveAudio();
      return !prev;
    });
  }, [stopActiveAudio]);

  const toggleMadrugadaMode = useCallback(() => {
    setLedger((prev) => {
      const next = !prev.madrugadaMode;
      if (next) plenarySfx.playGavel();
      return {
        ...prev,
        madrugadaMode: next,
        tickerText: next
          ? "🌙 MODO MADRUGADA DAS 3H ATIVADO: SEM FILTRO, SEM DORMIR E COM JABUTI LIBERADO NO PLENÁRIO!"
          : "📺 MODO TV CÂMARA 22H RESTAURADO: CAOS ORGANIZADO NO QUARTETO DO ANEXO IV",
      };
    });
  }, []);

  const resetSession = useCallback(() => {
    interruptRound();
    const fresh = createInitialPlenaryLedger(
      ledgerRef.current.visitorRoleId,
      ledgerRef.current.activeDeputyIds,
      ledgerRef.current.customGuests,
      ledgerRef.current.madrugadaMode
    );
    setLedger(fresh);
    setMoodByDeputy({});
    setReactionByDeputy({});
    setFocusedDeputyId(null);
    setErrorBanner(null);
    setTurns(
      buildOpeningTurns(
        resolveActiveDeputies(fresh.activeDeputyIds, fresh.customGuests)
      )
    );
  }, [interruptRound]);

  const reopenSuspendedSession = useCallback(() => {
    setLedger((prev) => ({
      ...prev,
      suspended: false,
      meters: { ...prev.meters, decoro: 55 },
      tickerText: "SESSÃO EXTRAORDINÁRIA REABERTA POR DECISÃO DO COLÉGIO DE LÍDERES!",
    }));
    plenarySfx.playGavel();
  }, []);

  const findActById = useCallback(
    (actId?: string): PlenaryAct | undefined =>
      actId ? ledger.acts.find((a) => a.id === actId) : undefined,
    [ledger.acts]
  );

  const findVoteById = useCallback(
    (voteId?: string): NominalVoteRecord | undefined =>
      voteId ? ledger.votes.find((v) => v.id === voteId) : undefined,
    [ledger.votes]
  );

  return {
    ledger,
    activeDeputies,
    turns,
    moodByDeputy,
    reactionByDeputy,
    speakingDeputyId,
    queuedSpeakerLabel,
    isRunningRound,
    isVoting,
    audioRadioEnabled,
    sfxMuted,
    focusedDeputyId,
    errorBanner,
    setFocusedDeputyId,
    setErrorBanner,
    runPlenaryRound,
    interruptRound,
    triggerNominalVote,
    toggleDeputy,
    addCustomGuest,
    removeCustomGuest,
    setVisitorRole,
    toggleSfxMute,
    toggleAudioRadio,
    toggleMadrugadaMode,
    resetSession,
    reopenSuspendedSession,
    findActById,
    findVoteById,
  };
}
