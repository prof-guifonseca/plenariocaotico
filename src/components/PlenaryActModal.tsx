import { useEffect } from "react";
import { Download, FileText, X } from "lucide-react";
import type { PlenaryAct } from "../shared/plenaryState";
import { exportPlenaryActPng } from "../utils/plenaryCardExport";

interface PlenaryActModalProps {
  act: PlenaryAct | null;
  onClose: () => void;
}

export function PlenaryActModal({ act, onClose }: PlenaryActModalProps) {
  useEffect(() => {
    if (!act) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [act, onClose]);

  if (!act) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Ato de Plenário"
      onClick={onClose}
    >
      <div
        className={`modal-card modal-act act-${act.type}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-row">
          <div>
            <span className="modal-kicker">
              <FileText size={13} /> ATO DE PLENÁRIO · {act.protocolo}
            </span>
            <h3>{act.titulo}</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Fechar ato"
          >
            <X size={18} />
          </button>
        </div>

        <p className="modal-act-body">{act.corpo}</p>

        <div className="modal-act-meta">
          <span>
            <strong>Autoria:</strong> {act.authorName}
          </span>
          {act.valorTag && (
            <span className="modal-act-tag">{act.valorTag}</span>
          )}
        </div>

        {act.rodape && <p className="modal-act-footer">{act.rodape}</p>}

        <div className="modal-actions-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void exportPlenaryActPng(act)}
          >
            <Download size={15} /> Baixar Card PNG (1080×1080)
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}
