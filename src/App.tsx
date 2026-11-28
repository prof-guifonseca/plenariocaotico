import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Flame,
  FolderOpen,
  Hand,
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

export function App() {
  const {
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

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Silently warm browser cache for all 18 deputy mood portraits so swaps are 0ms with zero aborted requests
  useEffect(() => {
    const imgs: HTMLImageElement[] = [];
    for (const dep of CORE_DEPUTY_REGISTRY) {
      for (const mood of Object.values(dep.avatars.moods)) {
        if (!mood.path) continue;
        const img = new Image();
        img.src = mood.path;
        imgs.push(img);
      }
    }
    return () => {
      imgs.length = 0;
    };
  }, []);

  const focusedDeputy = focusedDeputyId
    ? activeDeputies.find((d) => d.id === focusedDeputyId)
    : null;

  const visitorRole = VISITOR_ROLES[ledger.visitorRoleId] ?? VISITOR_ROLES.cidadao;

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = inputText.trim();
    if (!text) return;
    setInputText("");
    void runPlenaryRound({ userMessage: text });
  };

  const handlePickTopic = (topic: HotTopicPreset) => {
    void runPlenaryRound({
      userMessage: topic.prompt,
      topicTitle: topic.title,
    });
  };

  const handleToggleTribunaMic = async () => {
    if (isRecordingMic) {
      mediaRecorderRef.current?.stop();
      setIsRecordingMic(false);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setErrorBanner("Microfone indisponível neste navegador.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data.size > 0) audioChunksRef.current.push(evt.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size < 400) return;

        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append("file", blob, "tribuna.webm");
          const res = await fetch("/api/plenary/transcribe", {
            method: "POST",
            body: form,
          });
          if (!res.ok) throw new Error("Falha ao transcrever voz da tribuna.");
          const data = (await res.json()) as { text?: string };
          if (data.text?.trim()) {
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
    } catch {
      setErrorBanner("Permissão de microfone negada.");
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
            onClick={resetSession}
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
            <div className="error-strip">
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
            activeDeputies={activeDeputies}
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

            {ledger.suggestedMoves.map((move) => (
              <button
                key={move.label}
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
              disabled={isTranscribing}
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
                <Users size={14} /> + Adicionar 4º Deputado / Bancada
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
            <span className="rail-kicker">UNIVERSO ANEXO IV (SOLO)</span>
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
        activeDeputies={activeDeputies}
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
