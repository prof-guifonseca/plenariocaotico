import { useEffect, useRef } from "react";
import { Download, FileText, Gavel, Vote } from "lucide-react";
import type { DeputyPersona } from "../shared/personas/types";
import type {
  NominalVoteRecord,
  PlenaryAct,
  PlenaryMoveType,
  PlenaryTurn,
} from "../shared/plenaryState";

interface PlenaryFeedProps {
  turns: PlenaryTurn[];
  allKnownDeputies: DeputyPersona[];
  queuedSpeakerLabel: string;
  findActById: (id?: string) => PlenaryAct | undefined;
  findVoteById: (id?: string) => NominalVoteRecord | undefined;
  onOpenAct: (act: PlenaryAct) => void;
  onOpenVote: (vote: NominalVoteRecord) => void;
}

const MOVE_BADGE_MAP: Record<PlenaryMoveType, string> = {
  discurso: "TRIBUNA",
  aparte: "APARTE!",
  pela_ordem: "PELA ORDEM",
  corte_microfone: "MIC CORTADO",
  composicao: "BALCÃO",
  provocacao: "RÉPLICA",
};

export function PlenaryFeed({
  turns,
  allKnownDeputies,
  queuedSpeakerLabel,
  findActById,
  findVoteById,
  onOpenAct,
  onOpenVote,
}: PlenaryFeedProps) {
  const feedRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const lastTurnCountRef = useRef(turns.length);

  const scrollToBottom = () => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  };

  const handleScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = dist < 130;
  };

  useEffect(() => {
    const lastTurn = turns[turns.length - 1];
    const userJustSent =
      turns.length > lastTurnCountRef.current && lastTurn?.speakerId === "user";
    lastTurnCountRef.current = turns.length;

    if (!isNearBottomRef.current && !userJustSent) {
      return;
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = requestAnimationFrame(() => {
      scrollToBottom();
      raf2 = requestAnimationFrame(scrollToBottom);
    });
    const t = window.setTimeout(scrollToBottom, 80);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(t);
    };
  }, [turns, queuedSpeakerLabel]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (isNearBottomRef.current) {
        scrollToBottom();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Preserve avatars & accent colors even for deputies toggled off mid-session
  const deputyById = new Map(allKnownDeputies.map((d) => [d.id, d]));

  return (
    <div
      ref={feedRef}
      className="plenary-feed"
      role="log"
      aria-live="polite"
      aria-label="Taquigrafia ao vivo do Plenário"
      onScroll={handleScroll}
    >
      {turns.map((turn) => {
        const vote = findVoteById(turn.voteId);
        if (vote) {
          return (
            <div key={turn.id} className="inline-vote-card">
              <div className="inline-card-head">
                <span className="inline-card-kicker">
                  <Vote size={13} /> PAINEL ELETRÔNICO · {vote.numeroSessao}
                </span>
                <span className={`vote-result-pill is-${vote.resultado.toLowerCase()}`}>
                  {vote.resultado.replace("_", " ")}
                </span>
              </div>

              <h4 className="inline-vote-title">{vote.pauta}</h4>

              <div className="inline-vote-tally">
                <span className="tally-sim">SIM {vote.placarPlenario.sim}</span>
                <span className="tally-nao">NÃO {vote.placarPlenario.nao}</span>
                <span className="tally-obs">
                  OBST {vote.placarPlenario.obstrucao}
                </span>
                <span className="tally-abs">
                  ABST {vote.placarPlenario.abstencao}
                </span>
              </div>

              <div className="inline-vote-rows">
                {vote.votosDeputados.map((v) => (
                  <div
                    key={v.deputyId}
                    className="inline-vote-row"
                    style={{ borderLeftColor: v.accentHex }}
                  >
                    <div className="inline-vote-row-top">
                      <strong>
                        {v.deputyName} <small>({v.party})</small>
                      </strong>
                      <span className={`voto-chip voto-${v.voto.toLowerCase()}`}>
                        {v.voto}
                      </span>
                    </div>
                    <p>“{v.justificativa}”</p>
                  </div>
                ))}
              </div>

              <div className="inline-jabuti-strip">
                🐢 <strong>Jabuti detectado:</strong> {vote.jabutiDetectado}
              </div>

              <button
                type="button"
                className="inline-card-cta"
                onClick={() => onOpenVote(vote)}
              >
                <Download size={13} /> Abrir Painel Completo & Baixar PNG
              </button>
            </div>
          );
        }

        if (turn.speakerId === "user") {
          return (
            <article key={turn.id} className="turn-row is-user">
              <div className="turn-bubble is-user">
                <div className="turn-meta">
                  <span className="turn-author">{turn.speakerName}</span>
                </div>
                <p className="turn-text">{turn.content}</p>
              </div>
            </article>
          );
        }

        const dep = deputyById.get(turn.speakerId);
        const accent = dep?.theme.accentHex ?? "#d4a446";
        const avatarPath =
          (turn.mood && dep?.avatars.moods[turn.mood]?.path) ||
          (dep && dep.avatars.moods[dep.avatars.defaultMood]?.path) ||
          "";
        const linkedAct = findActById(turn.actId);

        return (
          <div key={turn.id} className="turn-group">
            {turn.stageEvent && (
              <div className="stage-event-pill" role="note">
                <span>{turn.stageEvent}</span>
              </div>
            )}

            <article className="turn-row is-deputy">
              <div
                className="turn-mini-avatar"
                style={{ borderColor: accent }}
              >
                {avatarPath ? (
                  <img src={avatarPath} alt="" aria-hidden="true" />
                ) : (
                  <span style={{ background: accent }}>
                    {dep?.avatars.initials || "DP"}
                  </span>
                )}
              </div>

              <div
                className={`turn-bubble is-deputy ${
                  turn.streaming ? "is-streaming" : ""
                }`}
                style={{
                  borderLeftColor: accent,
                  background: dep?.theme.surfaceTint || undefined,
                }}
              >
                <div className="turn-meta">
                  <strong className="turn-author" style={{ color: accent }}>
                    {turn.speakerName}
                  </strong>
                  {turn.party && <span className="turn-party">{turn.party}</span>}
                  {turn.moveType && (
                    <span className={`move-pill move-${turn.moveType}`}>
                      {turn.moveType === "pela_ordem" && <Gavel size={10} />}
                      {MOVE_BADGE_MAP[turn.moveType]}
                    </span>
                  )}
                  {turn.interrupted && (
                    <span className="interrupted-pill">INTERROMPIDO</span>
                  )}
                </div>

                <p className="turn-text">
                  {turn.content || (
                    <span className="typing-dots">
                      {turn.interrupted
                        ? "Microfone cortado antes da fala."
                        : "Abrindo microfone..."}
                    </span>
                  )}
                  {turn.streaming && turn.content && (
                    <span className="stream-caret" aria-hidden="true" />
                  )}
                </p>
              </div>
            </article>

            {linkedAct && (
              <button
                type="button"
                className={`inline-act-card act-${linkedAct.type}`}
                onClick={() => onOpenAct(linkedAct)}
              >
                <div className="inline-act-left">
                  <span className="inline-act-kicker">
                    <FileText size={12} /> ATO DE PLENÁRIO · {linkedAct.protocolo}
                  </span>
                  <strong>{linkedAct.titulo}</strong>
                  <p>{linkedAct.corpo}</p>
                </div>
                <span className="inline-act-open">Ver & PNG →</span>
              </button>
            )}
          </div>
        );
      })}

      {queuedSpeakerLabel && (
        <div className="queue-live-pill">
          <span className="live-dot-pulse" />
          <span>{queuedSpeakerLabel}</span>
        </div>
      )}
    </div>
  );
}
