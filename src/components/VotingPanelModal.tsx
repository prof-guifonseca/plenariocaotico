import { useEffect } from "react";
import { Download, Vote, X } from "lucide-react";
import type { NominalVoteRecord } from "../shared/plenaryState";
import { exportNominalVotePng } from "../utils/plenaryCardExport";

interface VotingPanelModalProps {
  vote: NominalVoteRecord | null;
  onClose: () => void;
}

export function VotingPanelModal({ vote, onClose }: VotingPanelModalProps) {
  useEffect(() => {
    if (!vote) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [vote, onClose]);

  if (!vote) return null;

  const total = Math.max(
    1,
    vote.placarPlenario.sim +
      vote.placarPlenario.nao +
      vote.placarPlenario.abstencao +
      vote.placarPlenario.obstrucao
  );

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Painel Eletrônico de Votação Nominal"
      onClick={onClose}
    >
      <div
        className="modal-card modal-vote"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-row">
          <div>
            <span className="modal-kicker">
              <Vote size={13} /> PAINEL ELETRÔNICO · {vote.numeroSessao} ·{" "}
              <span className={`vote-result-pill is-${vote.resultado.toLowerCase()}`}>
                {vote.resultado.replace("_", " ")}
              </span>
            </span>
            <h3>{vote.pauta}</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Fechar painel"
          >
            <X size={18} />
          </button>
        </div>

        <div className="vote-led-grid">
          <div className="led-box is-sim">
            <span>SIM</span>
            <strong>{vote.placarPlenario.sim}</strong>
          </div>
          <div className="led-box is-nao">
            <span>NÃO</span>
            <strong>{vote.placarPlenario.nao}</strong>
          </div>
          <div className="led-box is-obs">
            <span>OBSTRUÇÃO</span>
            <strong>{vote.placarPlenario.obstrucao}</strong>
          </div>
          <div className="led-box is-abs">
            <span>ABSTENÇÃO</span>
            <strong>{vote.placarPlenario.abstencao}</strong>
          </div>
        </div>

        <div className="vote-bar-track" aria-hidden="true">
          <span
            className="bar-sim"
            style={{ width: `${(vote.placarPlenario.sim / total) * 100}%` }}
          />
          <span
            className="bar-nao"
            style={{ width: `${(vote.placarPlenario.nao / total) * 100}%` }}
          />
          <span
            className="bar-obs"
            style={{
              width: `${(vote.placarPlenario.obstrucao / total) * 100}%`,
            }}
          />
        </div>

        <div className="vote-modal-list">
          {vote.votosDeputados.map((entry) => (
            <div
              key={entry.deputyId}
              className="vote-modal-row"
              style={{ borderLeftColor: entry.accentHex }}
            >
              <div className="vote-modal-row-head">
                <strong>
                  {entry.deputyName} <small>({entry.party})</small>
                </strong>
                <span className={`voto-chip voto-${entry.voto.toLowerCase()}`}>
                  {entry.voto}
                </span>
              </div>
              <p>“{entry.justificativa}”</p>
            </div>
          ))}
        </div>

        <div className="inline-jabuti-strip">
          🐢 <strong>Jabuti detectado no texto:</strong> {vote.jabutiDetectado}
        </div>

        <div className="modal-actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void exportNominalVotePng(vote)}
          >
            <Download size={15} /> Baixar Painel PNG (1080×1080)
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Voltar ao Plenário
          </button>
        </div>
      </div>
    </div>
  );
}
