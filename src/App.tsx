import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Flame,
  FolderOpen,
  Hand,
  Lock,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Send,
  Users,
  Volume2,
  VolumeX,
  Vote,
  X,
} from "lucide-react";
import { PlenaryStage } from "./components/PlenaryStage";
import { PlenaryFeed } from "./components/PlenaryFeed";
import { VotingPanelModal } from "./components/VotingPanelModal";
import { PlenaryActModal } from "./components/PlenaryActModal";
import { BenchManagerDrawer } from "./components/BenchManagerDrawer";
import { usePlenarySession } from "./hooks/usePlenarySession";
import { CORE_DEPUTY_REGISTRY } from "./shared/personas/registry";
import { HOT_TOPICS, VISITOR_ROLES, type HotTopicPreset } from "./shared/topics";
import type { NominalVoteRecord, PlenaryAct } from "./shared/plenaryState";
import { exportSessionCoverPng } from "./utils/plenaryCardExport";

// Module-level image cache survives React StrictMode double-mounts without aborting loads
const PRELOADED_PORTRAITS = new Map<string, HTMLImageElement>();

function warmPortraitCache(): void {
  if (typeof window === "undefined") return;
  for (const dep of CORE_DEPUTY_REGISTRY) {
    for (const mood of Object.values(dep.avatars.moods)) {
      if (!mood.path || PRELOADED_PORTRAITS.has(mood.path)) continue;
      const img = new Image();
      img.decoding = "async";
      img.src = mood.path;
      PRELOADED_PORTRAITS.set(mood.path, img);
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
    }
  }
}

function pickSupportedRecorderMime(): { mimeType: string; ext: string } {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return { mimeType: "", ext: "webm" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm" },
    { mimeType: "audio/webm", ext: "webm" },
    { mimeType: "audio/mp4", ext: "mp4" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

export function App() {
  const {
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
  } = usePlenarySession();

  const [inputText, setInputText] = useState("");
  const [mobileMetricsOpen, setMobileMetricsOpen] = useState(false);
  const [drawerState, setDrawerState] = useState<{
    open: boolean;
    tab: "bancada" | "pautas" | "arquivo";
  }>({ open: false, tab: "bancada" });
  const [selectedAct, setSelectedAct] = useState<PlenaryAct | null>(null);
  const [selectedVote, setSelectedVote] = useState<NominalVoteRecord | null>(
    null
  );
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [gateInput, setGateInput] = useState("");
  const [gateError, setGateError] = useState<string | null>(null);
  const [gateSubmitting, setGateSubmitting] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const micBusyRef = useRef(false);
  const micDiscardRef = useRef(false);
  const micTimerRef = useRef<number | null>(null);

  // Warm browser image cache for all 24 deputy mood portraits (4 deputies × 6 moods)
  useEffect(() => {
    warmPortraitCache();
  }, []);

  const cancelActiveRecording = () => {
    micDiscardRef.current = true;
    if (micTimerRef.current !== null) {
      window.clearTimeout(micTimerRef.current);
      micTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    setIsRecordingMic(false);
  };

  useEffect(() => {
    return () => {
      cancelActiveRecording();
    };
  }, []);

  const focusedDeputy = focusedDeputyId
    ? activeDeputies.find((d) => d.id === focusedDeputyId)
    : null;

  const visitorRole =
    VISITOR_ROLES[ledger.visitorRoleId] ?? VISITOR_ROLES.cidadao;

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isVoting) return;
    const text = inputText.trim();
    if (!text) return;
    setInputText("");
    void runPlenaryRound({ userMessage: text });
  };

  const handlePickTopic = (topic: HotTopicPreset) => {
    if (isVoting) return;
    void runPlenaryRound({
      userMessage: topic.prompt,
      topicTitle: topic.title,
    });
  };

  const handleReset = () => {
    cancelActiveRecording();
    resetSession();
  };

  const handleToggleTribunaMic = async () => {
    if (isRecordingMic) {
      micDiscardRef.current = false;
      if (micTimerRef.current !== null) {
        window.clearTimeout(micTimerRef.current);
        micTimerRef.current = null;
      }
      mediaRecorderRef.current?.stop();
      setIsRecordingMic(false);
      return;
    }

    if (micBusyRef.current || isTranscribing || isVoting) return;

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setErrorBanner("Microfone indisponível neste navegador.");
      return;
    }

    micBusyRef.current = true;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      micDiscardRef.current = false;

      const { mimeType, ext } = pickSupportedRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) audioChunksRef.current.push(evt.data);
      };

      recorder.onstop = async () => {
        if (micTimerRef.current !== null) {
          window.clearTimeout(micTimerRef.current);
          micTimerRef.current = null;
        }
        stream?.getTracks().forEach((t) => t.stop());
        if (mediaStreamRef.current === stream) {
          mediaStreamRef.current = null;
        }
        if (mediaRecorderRef.current === recorder) {
          mediaRecorderRef.current = null;
        }
        if (micDiscardRef.current) return;

        const actualType = recorder.mimeType || mimeType || "audio/webm";
        const fileExt = actualType.includes("mp4")
          ? "mp4"
          : actualType.includes("ogg")
          ? "ogg"
          : ext;
        const blob = new Blob(audioChunksRef.current, { type: actualType });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append("file", blob, `tribuna.${fileExt}`);
          const headers: Record<string, string> = {};
          if (accessCode.trim()) {
            headers["X-Access-Code"] = accessCode.trim();
          }
          const res = await fetch("/api/plenary/transcribe", {
            method: "POST",
            headers,
            body: form,
          });
          if (!res.ok) throw new Error("Falha ao transcrever voz da tribuna.");
          const data = (await res.json()) as { text?: string };
          if (data.text?.trim() && !isVoting) {
            void runPlenaryRound({ userMessage: data.text.trim() });
          }
        } catch (err) {
          setErrorBanner(
            err instanceof Error ? err.message : "Erro ao transcrever áudio."
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      recorder.start();
      setIsRecordingMic(true);
      // Cap recording at 60s to prevent hitting worker 8MB limit
      micTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current?.state === "recording") {
          mediaRecorderRef.current.stop();
          setIsRecordingMic(false);
        }
      }, 60_000);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
      setErrorBanner("Permissão de microfone negada ou gravação indisponível.");
    } finally {
      micBusyRef.current = false;
    }
  };

  const handleAccessSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateSubmitting(true);
    setGateError(null);
    const err = await submitAccessCode(gateInput);
    setGateSubmitting(false);
    if (err) {
      setGateError(err);
    } else {
      setGateInput("");
    }
  };

  return (
    <div
      className={`plenary-app-shell ${
        ledger.madrugadaMode ? "is-madrugada" : ""
      }`}
    >
      {/* Broadcast Top Bar */}
      <header className="broadcast-header">
        <div className="brand-cluster">
          <span className="live-tv-badge">
            <span className="live-dot-pulse" />
            <span className="tv-word">TV CÂMARA</span>
          </span>
          <div className="brand-title-wrap">
            <h1>
              <span className="title-full">Plenário Caótico</span>
              <span className="title-short">Plenário</span>
            </h1>
            <span className="brand-sub">
              {visitorRole.badge} · {activeDeputies.length} bancadas
            </span>
          </div>
        </div>

        {/* Desktop Telemetry */}
        <div className="telemetry-desktop" aria-label="Placar da Sessão">
          <span className="metric-chip is-tumulto">
            🔥 Tumulto <strong>{ledger.meters.tumulto}%</strong>
          </span>
          <span className="metric-chip is-audiencia">
            📺 Audiência <strong>{ledger.meters.audienciaK}k</strong>
          </span>
          <span className="metric-chip is-custo">
            💸 Custo <strong>R$ {ledger.meters.custoBilhoes}B</strong>
          </span>
          <span
            className={`metric-chip is-decoro ${
              ledger.meters.decoro <= 30 ? "is-danger" : ""
            }`}
          >
            ⚖️ Decoro <strong>{ledger.meters.decoro}%</strong>
          </span>
        </div>

        {/* Mobile Compact Telemetry Toggle */}
        <button
          type="button"
          className="telemetry-mobile-btn"
          onClick={() => setMobileMetricsOpen((v) => !v)}
          aria-expanded={mobileMetricsOpen}
          aria-label="Alternar placar completo da sessão"
        >
          <span>🔥{ledger.meters.tumulto}%</span>
          <span>⚖️{ledger.meters.decoro}%</span>
          {mobileMetricsOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>

        {/* Controls */}
        <div className="header-controls">
          <button
            type="button"
            className={`ctrl-pill ${audioRadioEnabled ? "is-active-radio" : ""}`}
            onClick={toggleAudioRadio}
            aria-pressed={audioRadioEnabled}
            title="Ligar/desligar vozes faladas dos deputados (TV Câmara TTS)"
          >
            <Radio size={14} />
            <span className="ctrl-label">
              {audioRadioEnabled ? "Voz ON" : "Ouvir"}
            </span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={toggleSfxMute}
            aria-pressed={sfxMuted}
            title={sfxMuted ? "Ativar efeitos sonoros" : "Silenciar martelo/SFX"}
            aria-label={sfxMuted ? "Ativar SFX" : "Silenciar SFX"}
          >
            {sfxMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button
            type="button"
            className="ctrl-pill"
            onClick={() => setDrawerState({ open: true, tab: "bancada" })}
            title="Bancada, Pautas & Deputado Convidado"
          >
            <Users size={14} />
            <span className="ctrl-label">Bancada</span>
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={() => setDrawerState({ open: true, tab: "arquivo" })}
            title="Arquivo da Mesa Diretora & Capa PNG"
            aria-label="Arquivo da Mesa Diretora"
          >
            <FolderOpen size={16} />
          </button>

          <button
            type="button"
            className="icon-btn"
            onClick={handleReset}
            title="Reiniciar sessão"
            aria-label="Reiniciar sessão"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </header>

      {/* Expandable Mobile Telemetry Panel */}
      {mobileMetricsOpen && (
        <div className="mobile-telemetry-drawer">
          <span>🔥 Tumulto: {ledger.meters.tumulto}%</span>
          <span>📺 Audiência: {ledger.meters.audienciaK}k</span>
          <span>💸 Custo: R$ {ledger.meters.custoBilhoes}B</span>
          <span>⚖️ Decoro: {ledger.meters.decoro}%</span>
        </div>
      )}

      {/* Broadcast Breaking-News Lower-Third Ticker */}
      <div className="ticker-strip" role="status">
        <span className="ticker-badge">URGENTE</span>
        <span className="ticker-text">{ledger.tickerText}</span>
      </div>

      {/* Multi-Camera TV Câmara Stage */}
      <PlenaryStage
        activeDeputies={activeDeputies}
        speakingDeputyId={speakingDeputyId}
        moodByDeputy={moodByDeputy}
        reactionByDeputy={reactionByDeputy}
        mutedDeputyIds={ledger.mutedDeputyIds}
        focusedDeputyId={focusedDeputyId}
        onToggleFocus={(id) =>
          setFocusedDeputyId((prev) => (prev === id ? null : id))
        }
      />

      {/* Main Workspace (Feed + Desktop Broadcast Rail) */}
      <div className="plenary-main-grid">
        <main className="plenary-conversation-col">
          {ledger.suspended && (
            <div className="suspended-banner">
              <div>
                <strong>🔨 SESSÃO SUSPENSA POR QUEBRA DE DECORO!</strong>
                <span>
                  O decoro zerou no meio do barraco. Baixe a capa histórica ou
                  reabra a sessão extraordinária!
                </span>
              </div>
              <div className="suspended-actions">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() =>
                    void exportSessionCoverPng(ledger, activeDeputies, turns)
                  }
                >
                  <Download size={13} /> Capa PNG
                </button>
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={reopenSuspendedSession}
                >
                  Reabrir Sessão
                </button>
              </div>
            </div>
          )}

          {errorBanner && (
            <div className="error-strip" role="alert">
              <span>{errorBanner}</span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setErrorBanner(null)}
                aria-label="Dispensar aviso"
              >
                <X size={14} />
              </button>
            </div>
          )}

          <PlenaryFeed
            turns={turns}
            allKnownDeputies={allKnownDeputies}
            queuedSpeakerLabel={queuedSpeakerLabel}
            findActById={findActById}
            findVoteById={findVoteById}
            onOpenAct={(act) => setSelectedAct(act)}
            onOpenVote={(vote) => setSelectedVote(vote)}
          />

          {/* Tactical Horizontal Strip */}
          <div className="tactical-strip" aria-label="Ações rápidas do plenário">
            <button
              type="button"
              className="tactical-chip is-chaos"
              disabled={isRunningRound || isVoting}
              onClick={() => void runPlenaryRound({ continueChaos: true })}
            >
              <Flame size={13} /> +1 Rodada de Caos
            </button>

            <button
              type="button"
              className={`tactical-chip is-madrugada-btn ${
                ledger.madrugadaMode ? "is-on" : ""
              }`}
              aria-pressed={ledger.madrugadaMode}
              onClick={toggleMadrugadaMode}
              title="Alterna entre TV Câmara 22h e Modo Madrugada das 3h (baixaria máxima sem filtro!)"
            >
              🌙 {ledger.madrugadaMode ? "3h ON" : "Modo 3h"}
            </button>

            <button
              type="button"
              className="tactical-chip is-vote"
              disabled={isVoting}
              onClick={() => void triggerNominalVote()}
            >
              <Vote size={13} /> {isVoting ? "Apurando..." : "Abrir Votação"}
            </button>

            {ledger.suggestedMoves.map((move, idx) => (
              <button
                key={`${move.tone}-${move.label}-${idx}`}
                type="button"
                className={`tactical-chip tone-${move.tone}`}
                disabled={isVoting}
                onClick={() => void runPlenaryRound({ userMessage: move.prompt })}
              >
                {move.label}
              </button>
            ))}
          </div>

          {/* Composer */}
          <form className="plenary-composer" onSubmit={handleSend}>
            {focusedDeputy && (
              <button
                type="button"
                className="focus-target-pill"
                onClick={() => setFocusedDeputyId(null)}
                title="Remover mira"
              >
                🎯 {focusedDeputy.shortName} <X size={11} />
              </button>
            )}

            <button
              type="button"
              className={`mic-tribuna-btn ${isRecordingMic ? "is-recording" : ""}`}
              onClick={() => void handleToggleTribunaMic()}
              disabled={isTranscribing || isVoting}
              aria-pressed={isRecordingMic}
              title={
                isRecordingMic
                  ? "Parar gravação e enviar pro Plenário"
                  : "Falar da Tribuna pelo microfone"
              }
              aria-label="Falar da Tribuna"
            >
              {isRecordingMic ? <MicOff size={17} /> : <Mic size={17} />}
            </button>

            <input
              type="text"
              className="composer-input"
              aria-label="Mensagem para o Plenário"
              placeholder={
                isTranscribing
                  ? "Transcrevendo sua fala da tribuna..."
                  : focusedDeputy
                  ? `Pergunte direto para ${focusedDeputy.shortName}...`
                  : "Jogue uma pauta ou provocação no Plenário (ex: Aborto, 6×1, Impostos)..."
              }
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              maxLength={420}
            />

            {isRunningRound && !inputText.trim() ? (
              <button
                type="button"
                className="send-btn is-interrupt"
                onClick={interruptRound}
                title="Interromper os deputados e pedir a palavra"
              >
                <Hand size={15} />
                <span>Cortar</span>
              </button>
            ) : (
              <button
                type="submit"
                className="send-btn"
                disabled={!inputText.trim() || isVoting}
                aria-label="Enviar ao Plenário"
              >
                <Send size={15} />
                <span>{isRunningRound ? "Interromper" : "Enviar"}</span>
              </button>
            )}
          </form>
        </main>

        {/* Desktop Broadcast Sidebar */}
        <aside className="broadcast-rail" aria-label="Pautas e Atalhos da Mesa">
          <div className="rail-card">
            <div className="rail-card-head">
              <span className="rail-kicker">PAUTAS EXPLOSIVAS</span>
              <span className="rail-hint">1 clique</span>
            </div>
            <div className="rail-topics">
              {HOT_TOPICS.map((topic) => (
                <button
                  key={topic.id}
                  type="button"
                  className="rail-topic-btn"
                  disabled={isVoting}
                  onClick={() => handlePickTopic(topic)}
                >
                  <span>{topic.emoji}</span>
                  <span>{topic.shortTitle}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="rail-card">
            <span className="rail-kicker">AÇÕES DE PLENÁRIO</span>
            <div className="rail-actions">
              <button
                type="button"
                className="rail-action-btn"
                onClick={() => setDrawerState({ open: true, tab: "bancada" })}
              >
                <Users size={14} /> + Adicionar Convidado / Bancada
              </button>
              <button
                type="button"
                className="rail-action-btn"
                onClick={() =>
                  void exportSessionCoverPng(ledger, activeDeputies, turns)
                }
              >
                <Download size={14} /> Baixar Capa “Sessão Histórica” PNG
              </button>
            </div>
          </div>

          <div className="rail-card">
            <span className="rail-kicker">UNIVERSO QUARTETO (SOLO)</span>
            <div className="rail-links">
              <a
                href="https://gabinetedovava.pages.dev"
                target="_blank"
                rel="noreferrer"
                className="rail-ext-link"
              >
                Gab. 412 · Dr. Vavá <ExternalLink size={11} />
              </a>
              <a
                href="https://gabinetedobento.pages.dev"
                target="_blank"
                rel="noreferrer"
                className="rail-ext-link"
              >
                Gab. 717 · Prof. Bento <ExternalLink size={11} />
              </a>
              <a
                href="https://gabinetedaclarice.pages.dev"
                target="_blank"
                rel="noreferrer"
                className="rail-ext-link"
              >
                Gab. 222 · Dep. Clarice <ExternalLink size={11} />
              </a>
            </div>
          </div>
        </aside>
      </div>

      {/* Optional Access Code Gate (only shown if server configured ACCESS_CODE) */}
      {accessRequired && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Senha de acesso ao Plenário"
        >
          <form className="modal-card" onSubmit={handleAccessSubmit}>
            <div className="modal-header-row">
              <div>
                <span className="modal-kicker">
                  <Lock size={13} /> ACESSO RESTRITO · MESA DIRETORA
                </span>
                <h3>Senha do Plenário</h3>
              </div>
            </div>
            <input
              type="password"
              className="composer-input"
              aria-label="Digite a senha do Plenário"
              placeholder="Digite a senha de acesso..."
              value={gateInput}
              onChange={(e) => setGateInput(e.target.value)}
              autoFocus
            />
            {gateError && (
              <p style={{ margin: 0, color: "#fca5a5", fontSize: "13px" }}>
                {gateError}
              </p>
            )}
            <button
              type="submit"
              className="btn-primary"
              disabled={gateSubmitting || !gateInput.trim()}
            >
              {gateSubmitting ? "Verificando..." : "Entrar no Plenário"}
            </button>
          </form>
        </div>
      )}

      {/* Modals & Drawer (User-triggered only — ZERO modal hijacks!) */}
      <VotingPanelModal
        vote={selectedVote}
        onClose={() => setSelectedVote(null)}
      />
      <PlenaryActModal
        act={selectedAct}
        onClose={() => setSelectedAct(null)}
      />
      <BenchManagerDrawer
        open={drawerState.open}
        initialTab={drawerState.tab}
        ledger={ledger}
        isVoting={isVoting}
        onClose={() => setDrawerState((prev) => ({ ...prev, open: false }))}
        onToggleDeputy={toggleDeputy}
        onAddGuest={addCustomGuest}
        onRemoveGuest={removeCustomGuest}
        onSelectRole={setVisitorRole}
        onPickTopic={handlePickTopic}
        onOpenAct={(act) => setSelectedAct(act)}
        onOpenVote={(vote) => setSelectedVote(vote)}
        onExportSessionCover={() =>
          void exportSessionCoverPng(ledger, activeDeputies, turns)
        }
      />
    </div>
  );
}

export default App;
