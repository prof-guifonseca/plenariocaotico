import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CORE_DEPUTY_REGISTRY,
  createCustomGuestDeputy,
  getDeputyById,
  inferDeputyMood,
  resolveActiveDeputies,
  sanitizeInlineData,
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
const ACCESS_STORAGE_KEY = "plenariocaotico_access_code";

// Tiny valid silent WAV data URI used to unlock persistent HTMLAudioElement on iOS Safari user gesture
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

interface PersistedBench {
  visitorRoleId: VisitorRoleId;
  activeDeputyIds: string[];
  customGuests: CustomGuestDeputyInput[];
  madrugadaMode?: boolean;
  sfxMuted?: boolean;
}

function sanitizeStoredGuests(raw: unknown): CustomGuestDeputyInput[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 3)
    .filter(
      (g): g is Record<string, unknown> => Boolean(g && typeof g === "object")
    )
    .map((g) => ({
      id: typeof g.id === "string" ? g.id : undefined,
      name: sanitizeInlineData(g.name, 48) || "Dep. Convidado",
      party: sanitizeInlineData(g.party, 14) || "IND/BR",
      roleLabel: sanitizeInlineData(g.roleLabel, 32) || "Convidado",
      ideology:
        sanitizeInlineData(g.ideology, 260) ||
        "Parlamentar satírico em plenário.",
      achillesHeel:
        sanitizeInlineData(g.achillesHeel, 180) ||
        "Contradição entre discurso e bastidor.",
      accentHex: typeof g.accentHex === "string" ? g.accentHex : undefined,
      ttsVoice:
        typeof g.ttsVoice === "string"
          ? (g.ttsVoice as CustomGuestDeputyInput["ttsVoice"])
          : undefined,
    }));
}

function loadPersistedBench(): PersistedBench {
  const defaults: PersistedBench = {
    visitorRoleId: "cidadao",
    activeDeputyIds: CORE_DEPUTY_REGISTRY.map((d) => d.id),
    customGuests: [],
    madrugadaMode: false,
    sfxMuted: false,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedBench>;
    const customGuests = sanitizeStoredGuests(parsed.customGuests);
    const validIds = new Set([
      ...CORE_DEPUTY_REGISTRY.map((d) => d.id),
      ...customGuests.map((g, idx) => createCustomGuestDeputy(g, idx).id),
    ]);
    const cleanActive = Array.isArray(parsed.activeDeputyIds)
      ? Array.from(
          new Set(
            parsed.activeDeputyIds.filter(
              (id): id is string => typeof id === "string" && validIds.has(id)
            )
          )
        )
      : defaults.activeDeputyIds;

    return {
      visitorRoleId:
        parsed.visitorRoleId && parsed.visitorRoleId in VISITOR_ROLES
          ? parsed.visitorRoleId
          : "cidadao",
      activeDeputyIds:
        cleanActive.length >= 2 ? cleanActive : defaults.activeDeputyIds,
      customGuests,
      madrugadaMode: Boolean(parsed.madrugadaMode),
      sfxMuted: Boolean(parsed.sfxMuted),
    };
  } catch {
    return defaults;
  }
}

function buildOpeningTurns(activeDeputies: DeputyPersona[]): PlenaryTurn[] {
  const activeSet = new Set(activeDeputies.map((d) => d.id));
  const filtered = INITIAL_OPENING_TURNS.filter((t) =>
    activeSet.has(t.speakerId)
  );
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

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const onAbort = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

function makeGuestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `guest_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`;
  }
  return `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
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

  const allKnownDeputies = useMemo(
    () => [
      ...CORE_DEPUTY_REGISTRY,
      ...ledger.customGuests.map((g, idx) => createCustomGuestDeputy(g, idx)),
    ],
    [ledger.customGuests]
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
  const [sfxMuted, setSfxMuted] = useState<boolean>(() => {
    const muted = Boolean(initialBench.sfxMuted);
    plenarySfx.setMuted(muted);
    return muted;
  });
  const [focusedDeputyId, setFocusedDeputyId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [accessRequired, setAccessRequired] = useState(false);
  const [accessCode, setAccessCode] = useState<string>(() => {
    try {
      return sessionStorage.getItem(ACCESS_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });

  // Concurrency & lifecycle refs
  const abortRef = useRef<AbortController | null>(null);
  const directorAbortRef = useRef<AbortController | null>(null);
  const voteAbortRef = useRef<AbortController | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const roundTokenRef = useRef(0);
  const sessionEpochRef = useRef(0);
  const isVotingRef = useRef(false);

  // Persistent Audio element for iOS Safari gesture-unlocked playback
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioObjectUrlRef = useRef<string | null>(null);
  const audioResolveRef = useRef<(() => void) | null>(null);

  const ledgerRef = useRef(ledger);
  const turnsRef = useRef(turns);
  const audioRadioRef = useRef(audioRadioEnabled);
  const accessCodeRef = useRef(accessCode);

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
    isVotingRef.current = isVoting;
  }, [isVoting]);
  useEffect(() => {
    accessCodeRef.current = accessCode;
  }, [accessCode]);

  // Check if backend enforces optional ACCESS_CODE
  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { requiresAccessCode?: boolean } | null) => {
        if (!active || !data) return;
        if (data.requiresAccessCode && !accessCodeRef.current) {
          setAccessRequired(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const payload: PersistedBench = {
        visitorRoleId: ledger.visitorRoleId,
        activeDeputyIds: ledger.activeDeputyIds,
        customGuests: ledger.customGuests,
        madrugadaMode: ledger.madrugadaMode,
        sfxMuted,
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
    sfxMuted,
  ]);

  const authHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (accessCodeRef.current.trim()) {
      headers["X-Access-Code"] = accessCodeRef.current.trim();
    }
    return headers;
  }, []);

  const handleUnauthorized = useCallback(() => {
    try {
      sessionStorage.removeItem(ACCESS_STORAGE_KEY);
    } catch {
      // ignore
    }
    setAccessCode("");
    setAccessRequired(true);
  }, []);

  const unlockAudioForMobile = useCallback(() => {
    plenarySfx.unlock();
    if (typeof window === "undefined") return;
    try {
      if (!audioElRef.current) {
        audioElRef.current = new Audio();
      }
      const el = audioElRef.current;
      if (el.paused && !el.src) {
        el.src = SILENT_WAV_DATA_URI;
        el.play()
          .then(() => {
            el.pause();
            el.removeAttribute("src");
          })
          .catch(() => {});
      }
    } catch {
      // ignore audio unlock errors
    }
  }, []);

  const stopActiveAudio = useCallback(() => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.removeAttribute("src");
      audioElRef.current.load();
    }
    if (audioObjectUrlRef.current) {
      URL.revokeObjectURL(audioObjectUrlRef.current);
      audioObjectUrlRef.current = null;
    }
    if (audioResolveRef.current) {
      const resolve = audioResolveRef.current;
      audioResolveRef.current = null;
      resolve();
    }
  }, []);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      roundTokenRef.current += 1;
      sessionEpochRef.current += 1;
      abortRef.current?.abort();
      directorAbortRef.current?.abort();
      voteAbortRef.current?.abort();
      stopActiveAudio();
    };
  }, [stopActiveAudio]);

  const interruptRound = useCallback(() => {
    roundTokenRef.current += 1;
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
      const ttsController = new AbortController();
      ttsAbortRef.current = ttsController;

      const onRoundAbort = () => ttsController.abort();
      signal.addEventListener("abort", onRoundAbort, { once: true });

      try {
        const res = await fetch("/api/plenary/tts", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ speakerId, text, customGuests }),
          signal: ttsController.signal,
        });
        if (!res.ok || signal.aborted || !audioRadioRef.current) return;
        const blob = await res.blob();
        if (signal.aborted || !audioRadioRef.current) return;

        const url = URL.createObjectURL(blob);
        audioObjectUrlRef.current = url;

        await new Promise<void>((resolve) => {
          const audio = audioElRef.current ?? new Audio();
          audioElRef.current = audio;

          const finish = () => {
            audio.onended = null;
            audio.onerror = null;
            signal.removeEventListener("abort", onPlayAbort);
            if (audioObjectUrlRef.current === url) {
              URL.revokeObjectURL(url);
              audioObjectUrlRef.current = null;
            }
            if (audioResolveRef.current === finish) {
              audioResolveRef.current = null;
            }
            resolve();
          };

          const onPlayAbort = () => {
            audio.pause();
            finish();
          };

          audioResolveRef.current = finish;
          audio.onended = finish;
          audio.onerror = finish;
          signal.addEventListener("abort", onPlayAbort, { once: true });

          audio.src = url;
          audio.play().catch(finish);
        });
      } catch {
        // graceful fallback if aborted or blocked
      } finally {
        signal.removeEventListener("abort", onRoundAbort);
        if (ttsAbortRef.current === ttsController) {
          ttsAbortRef.current = null;
        }
      }
    },
    [authHeaders]
  );

  const runPlenaryRound = useCallback(
    async (options: {
      userMessage?: string;
      topicTitle?: string;
      continueChaos?: boolean;
    }) => {
      if (isVotingRef.current) return;
      const trimmed = options.userMessage?.trim() ?? "";
      const continueChaos = Boolean(options.continueChaos);
      if (!continueChaos && !trimmed) return;

      plenarySfx.unlock();
      if (audioRadioRef.current) {
        unlockAudioForMobile();
      }

      // Interrupt any ongoing round cleanly and claim a fresh monotonic token
      if (abortRef.current) {
        interruptRound();
      }

      const myToken = ++roundTokenRef.current;
      const myEpoch = sessionEpochRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      setErrorBanner(null);
      setIsRunningRound(true);

      const currentLedger = ledgerRef.current;
      const currentDeputies = resolveActiveDeputies(
        currentLedger.activeDeputyIds,
        currentLedger.customGuests
      );
      const visitorRole =
        VISITOR_ROLES[currentLedger.visitorRoleId] ?? VISITOR_ROLES.cidadao;

      // Normalize any prior streaming turn cleanly when building API context
      const baseHistory: PlenaryTurn[] = turnsRef.current.map((t) =>
        t.streaming ? { ...t, streaming: false, interrupted: true } : t
      );
      const roundTranscript: PlenaryTurn[] = [...baseHistory];
      const roundCollectedTurns: PlenaryTurn[] = [];

      if (!continueChaos && trimmed) {
        const userTurn: PlenaryTurn = {
          id: `usr-${Date.now().toString(36)}-${myToken}`,
          speakerId: "user",
          speakerName: `Você (${visitorRole.shortLabel})`,
          content: trimmed,
          createdAt: Date.now(),
        };
        roundTranscript.push(userTurn);
        roundCollectedTurns.push(userTurn);
        setTurns((prev) => [...prev, userTurn]);
      }

      const nextTopic =
        options.topicTitle?.trim() ||
        (!continueChaos && trimmed && currentLedger.roundCount === 0
          ? trimmed.slice(0, 96)
          : currentLedger.currentTopic);

      // Clear suspended flag automatically if user speaks again (with decoro bump)
      setLedger((prev) => ({
        ...prev,
        currentTopic: nextTopic !== prev.currentTopic ? nextTopic : prev.currentTopic,
        suspended: false,
        meters: prev.suspended
          ? { ...prev.meters, decoro: Math.max(prev.meters.decoro, 45) }
          : prev.meters,
      }));

      setQueuedSpeakerLabel("Mesa Diretora organizando os microfones...");

      try {
        const orchRes = await fetch("/api/plenary/orchestrate", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({
            ledger: { ...currentLedger, currentTopic: nextTopic },
            userMessage: trimmed,
            continueChaos,
            focusedDeputyId,
            recentTurns: roundTranscript.slice(-10),
          }),
          signal: controller.signal,
        });

        if (roundTokenRef.current !== myToken || sessionEpochRef.current !== myEpoch) {
          return;
        }

        if (orchRes.status === 401) {
          handleUnauthorized();
          throw new Error("Senha do Plenário necessária.");
        }

        if (!orchRes.ok) {
          const errJson = (await orchRes.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(errJson.error || "Mesa Diretora não respondeu.");
        }

        const plan = (await orchRes.json()) as OrchestratorPlan;
        if (
          controller.signal.aborted ||
          roundTokenRef.current !== myToken ||
          sessionEpochRef.current !== myEpoch
        ) {
          return;
        }

        // Prior-round mutes have now been honored by /orchestrate — clear them right away
        setLedger((prev) => ({
          ...prev,
          mutedDeputyIds: [],
          currentTopic:
            plan.topicSummary &&
            !options.topicTitle &&
            !continueChaos &&
            prev.roundCount === 0
              ? plan.topicSummary
              : prev.currentTopic,
        }));

        if (plan.openingSfx === "gavel") plenarySfx.playGavel();
        else if (plan.openingSfx === "bell") plenarySfx.playVotingBell();
        else if (plan.openingSfx === "whistle") plenarySfx.playWhistle();
        else if (plan.openingSfx === "crowd") plenarySfx.playCrowdReact();
        else if (plan.openingSfx === "murmur") plenarySfx.playMurmur();

        if (focusedDeputyId) setFocusedDeputyId(null);

        const nextMutedIds = new Set<string>();
        let lastSpeakerTurnId: string | null = null;

        for (let i = 0; i < plan.beats.length; i++) {
          if (
            controller.signal.aborted ||
            roundTokenRef.current !== myToken ||
            sessionEpochRef.current !== myEpoch
          ) {
            break;
          }
          const beat = plan.beats[i];
          if (nextMutedIds.has(beat.speakerId)) continue;
          const speaker = getDeputyById(beat.speakerId, currentDeputies);
          if (!speaker) continue;

          const nextBeat = plan.beats[i + 1];
          const nextSpeaker =
            nextBeat && !nextMutedIds.has(nextBeat.speakerId)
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
          else if (speaker.id === "jeremias" && beat.stageEvent) {
            plenarySfx.playWhistle();
          } else if (beat.stageEvent) {
            plenarySfx.playCrowdReact();
          } else if (i > 0) {
            plenarySfx.playTurnTick();
          }

          const turnId = `dep-${speaker.id}-${Date.now().toString(36)}-${myToken}-${i}`;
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

          setTurns((prev) => [...prev, placeholder]);

          const speakRes = await fetch("/api/plenary/speak", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({
              speakerId: speaker.id,
              moveType: beat.moveType,
              targetId: beat.targetId,
              dramaticCue: beat.dramaticCue,
              maxChars: beat.maxChars,
              ledger: ledgerRef.current,
              recentTurns: roundTranscript.slice(-12),
            }),
            signal: controller.signal,
          });

          if (roundTokenRef.current !== myToken || sessionEpochRef.current !== myEpoch) {
            return;
          }

          if (speakRes.status === 401) {
            handleUnauthorized();
            throw new Error("Senha do Plenário necessária.");
          }

          if (!speakRes.ok || !speakRes.body) {
            throw new Error(`Falha ao abrir microfone de ${speaker.shortName}`);
          }

          const reader = speakRes.body.getReader();
          const decoder = new TextDecoder();
          let sseBuffer = "";
          let assembled = "";
          let finalMood = speaker.avatars.speakingMood;
          let streamError: string | null = null;
          let moodLockedAtChars = 0;

          const handleSseBlock = (block: string) => {
            for (const rawLine of block.split("\n")) {
              const line = rawLine.trim();
              if (!line.startsWith("data:")) continue;
              const str = line.slice(5).trim();
              if (!str || str === "[DONE]") continue;
              try {
                const evt = JSON.parse(str) as {
                  delta?: string;
                  replace?: string;
                  done?: boolean;
                  text?: string;
                  mood?: string;
                  error?: string;
                };
                if (evt.error) {
                  streamError = evt.error;
                  continue;
                }
                if (typeof evt.replace === "string") {
                  assembled = evt.replace;
                  const inferred = inferDeputyMood(speaker, assembled, beat.moveType);
                  finalMood = inferred;
                  setMoodByDeputy((prev) => ({ ...prev, [speaker.id]: inferred }));
                  setTurns((prev) =>
                    prev.map((t) =>
                      t.id === turnId
                        ? { ...t, content: assembled, mood: inferred }
                        : t
                    )
                  );
                } else if (evt.delta) {
                  assembled += evt.delta;
                  // Debounce mood swaps during streaming (>= 45 chars, max once mid-stream) to prevent img thrashing!
                  let inferred = finalMood;
                  if (assembled.length >= 45 && moodLockedAtChars === 0) {
                    inferred = inferDeputyMood(speaker, assembled, beat.moveType);
                    finalMood = inferred;
                    moodLockedAtChars = assembled.length;
                    setMoodByDeputy((prev) =>
                      prev[speaker.id] === inferred
                        ? prev
                        : { ...prev, [speaker.id]: inferred }
                    );
                  }
                  setTurns((prev) =>
                    prev.map((t) =>
                      t.id === turnId
                        ? { ...t, content: assembled, mood: inferred }
                        : t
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
            sseBuffer = (
              sseBuffer + decoder.decode(value, { stream: true })
            ).replace(/\r\n/g, "\n");
            let sep = sseBuffer.indexOf("\n\n");
            while (sep !== -1) {
              const block = sseBuffer.slice(0, sep);
              sseBuffer = sseBuffer.slice(sep + 2);
              handleSseBlock(block);
              sep = sseBuffer.indexOf("\n\n");
            }
          }
          sseBuffer = (sseBuffer + decoder.decode()).replace(/\r\n/g, "\n");
          if (sseBuffer.trim()) {
            handleSseBlock(sseBuffer);
          }

          if (
            controller.signal.aborted ||
            roundTokenRef.current !== myToken ||
            sessionEpochRef.current !== myEpoch
          ) {
            return;
          }

          if (streamError && !assembled.trim()) {
            setTurns((prev) => prev.filter((t) => t.id !== turnId));
            throw new Error(streamError);
          }

          const finalTurn: PlenaryTurn = {
            ...placeholder,
            content: assembled.trim() || "Pela ordem, nobre colega!",
            mood: finalMood,
            streaming: false,
          };

          roundTranscript.push(finalTurn);
          roundCollectedTurns.push(finalTurn);
          setTurns((prev) => prev.map((t) => (t.id === turnId ? finalTurn : t)));
          setMoodByDeputy((prev) => ({ ...prev, [speaker.id]: finalMood }));

          if (beat.muteTargetAfter) {
            nextMutedIds.add(beat.muteTargetAfter);
            plenarySfx.playMicCut();
            const targetMute = beat.muteTargetAfter;
            setLedger((prev) => ({
              ...prev,
              mutedDeputyIds: Array.from(
                new Set([...prev.mutedDeputyIds, targetMute])
              ),
            }));
          }

          if (
            audioRadioRef.current &&
            !controller.signal.aborted &&
            roundTokenRef.current === myToken
          ) {
            await playDeputyTts(
              speaker.id,
              finalTurn.content,
              currentLedger.customGuests,
              controller.signal
            );
          } else if (
            i < plan.beats.length - 1 &&
            !controller.signal.aborted &&
            roundTokenRef.current === myToken
          ) {
            await abortableDelay(320, controller.signal);
          }
        }

        // Guard post-loop cleanup strictly by roundToken + sessionEpoch!
        if (
          roundTokenRef.current !== myToken ||
          sessionEpochRef.current !== myEpoch
        ) {
          return;
        }

        const mutedArray = Array.from(nextMutedIds);
        setLedger((prev) => ({
          ...prev,
          mutedDeputyIds: mutedArray,
        }));

        setSpeakingDeputyId(null);
        setQueuedSpeakerLabel("");
        setReactionByDeputy({});
        setIsRunningRound(false);
        if (abortRef.current === controller) {
          abortRef.current = null;
        }

        // Run Director asynchronously with its own AbortController + sessionEpoch guard
        if (!controller.signal.aborted && roundCollectedTurns.length > 0) {
          directorAbortRef.current?.abort();
          const dirController = new AbortController();
          directorAbortRef.current = dirController;
          const ledgerSnapshotForDir: PlenaryLedger = {
            ...ledgerRef.current,
            mutedDeputyIds: mutedArray,
          };

          void fetch("/api/plenary/director", {
            method: "POST",
            headers: authHeaders(),
            body: JSON.stringify({
              ledger: ledgerSnapshotForDir,
              roundTurns: roundCollectedTurns,
            }),
            signal: dirController.signal,
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((patch: PlenaryDirectorPatch | null) => {
              if (
                !patch ||
                dirController.signal.aborted ||
                sessionEpochRef.current !== myEpoch
              ) {
                return;
              }
              const prebuiltActId = `ACT-${Date.now().toString(36).toUpperCase()}-${myToken}`;
              let emittedActId: string | null = null;
              setLedger((prev) => {
                const { ledger: updated, createdAct } =
                  applyDirectorPatchToLedger(
                    prev,
                    patch,
                    (id) => getDeputyById(id, currentDeputies)?.shortName ?? id,
                    prebuiltActId
                  );
                if (createdAct) emittedActId = createdAct.id;
                return updated;
              });
              if (emittedActId && lastSpeakerTurnId) {
                const targetTurnId = lastSpeakerTurnId;
                const attachActId = emittedActId;
                setTurns((prev) =>
                  prev.map((t) =>
                    t.id === targetTurnId ? { ...t, actId: attachActId } : t
                  )
                );
              }
            })
            .catch(() => {
              // background telemetry never breaks UX
            });
        }
      } catch (err) {
        if (
          roundTokenRef.current !== myToken ||
          sessionEpochRef.current !== myEpoch
        ) {
          return;
        }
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
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [
      authHeaders,
      focusedDeputyId,
      handleUnauthorized,
      interruptRound,
      playDeputyTts,
      unlockAudioForMobile,
    ]
  );

  const triggerNominalVote = useCallback(async () => {
    if (isVotingRef.current) return;
    if (abortRef.current) interruptRound();
    plenarySfx.unlock();
    plenarySfx.playVotingBell();

    const myEpoch = sessionEpochRef.current;
    voteAbortRef.current?.abort();
    const voteController = new AbortController();
    voteAbortRef.current = voteController;

    setIsVoting(true);
    setErrorBanner(null);

    try {
      const res = await fetch("/api/plenary/vote", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          ledger: ledgerRef.current,
          topic: ledgerRef.current.currentTopic,
          recentTurns: turnsRef.current.slice(-12),
        }),
        signal: voteController.signal,
      });
      if (
        voteController.signal.aborted ||
        sessionEpochRef.current !== myEpoch
      ) {
        return;
      }
      if (res.status === 401) {
        handleUnauthorized();
        throw new Error("Senha do Plenário necessária.");
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || "Painel eletrônico indisponível.");
      }
      const voteRecord = (await res.json()) as NominalVoteRecord;
      if (
        voteController.signal.aborted ||
        sessionEpochRef.current !== myEpoch
      ) {
        return;
      }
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
      if (
        !voteController.signal.aborted &&
        sessionEpochRef.current === myEpoch
      ) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : "Erro ao abrir painel de votação."
        );
      }
    } finally {
      if (voteAbortRef.current === voteController) {
        voteAbortRef.current = null;
        setIsVoting(false);
      }
    }
  }, [authHeaders, handleUnauthorized, interruptRound]);

  const toggleDeputy = useCallback((deputyId: string) => {
    setLedger((prev) => {
      const exists = prev.activeDeputyIds.includes(deputyId);
      if (exists && prev.activeDeputyIds.length <= 2) {
        return prev;
      }
      const nextIds = exists
        ? prev.activeDeputyIds.filter((id) => id !== deputyId)
        : [...prev.activeDeputyIds, deputyId];
      return { ...prev, activeDeputyIds: nextIds };
    });
    setFocusedDeputyId((prev) => (prev === deputyId ? null : prev));
  }, []);

  const addCustomGuest = useCallback((guest: CustomGuestDeputyInput) => {
    if (ledgerRef.current.customGuests.length >= 3) {
      return;
    }
    const cleanId = makeGuestId();
    const withId: CustomGuestDeputyInput = { ...guest, id: cleanId };
    let accepted = false;
    setLedger((prev) => {
      if (prev.customGuests.length >= 3) return prev;
      accepted = true;
      const nextGuests = [...prev.customGuests, withId];
      const nextIds = Array.from(new Set([...prev.activeDeputyIds, cleanId]));
      return {
        ...prev,
        customGuests: nextGuests,
        activeDeputyIds: nextIds,
        tickerText: `NOVA BANCADA EM PLENÁRIO: ${guest.name.toUpperCase()} (${guest.party.toUpperCase()}) ASSUME A TRIBUNA!`,
      };
    });
    if (accepted) {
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
    }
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
    setFocusedDeputyId((prev) => (prev === guestId ? null : prev));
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
      if (prev) {
        stopActiveAudio();
      } else {
        unlockAudioForMobile();
      }
      return !prev;
    });
  }, [stopActiveAudio, unlockAudioForMobile]);

  const toggleMadrugadaMode = useCallback(() => {
    plenarySfx.unlock();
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
    sessionEpochRef.current += 1;
    interruptRound();
    directorAbortRef.current?.abort();
    directorAbortRef.current = null;
    voteAbortRef.current?.abort();
    voteAbortRef.current = null;
    setIsVoting(false);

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
    plenarySfx.unlock();
    setLedger((prev) => ({
      ...prev,
      suspended: false,
      meters: { ...prev.meters, decoro: 55 },
      tickerText:
        "SESSÃO EXTRAORDINÁRIA REABERTA POR DECISÃO DO COLÉGIO DE LÍDERES!",
    }));
    plenarySfx.playGavel();
  }, []);

  const submitAccessCode = useCallback(async (code: string): Promise<string | null> => {
    const clean = code.trim();
    if (!clean) return "Digite a senha de acesso.";
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Access-Code": clean,
        },
        body: JSON.stringify({ accessCode: clean }),
      });
      if (!res.ok) {
        return "Senha incorreta.";
      }
      try {
        sessionStorage.setItem(ACCESS_STORAGE_KEY, clean);
      } catch {
        // ignore
      }
      setAccessCode(clean);
      setAccessRequired(false);
      return null;
    } catch {
      return "Falha de conexão ao verificar senha.";
    }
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
    allKnownDeputies,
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
    accessRequired,
    accessCode,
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
    submitAccessCode,
    findActById,
    findVoteById,
  };
}
