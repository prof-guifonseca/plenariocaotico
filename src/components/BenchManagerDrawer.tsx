import { useState } from "react";
import {
  Check,
  Download,
  ExternalLink,
  FileText,
  Flame,
  Plus,
  Trash2,
  Users,
  Vote,
  X,
} from "lucide-react";
import {
  CORE_DEPUTY_REGISTRY,
  createCustomGuestDeputy,
} from "../shared/personas/registry";
import type { CustomGuestDeputyInput, DeputyPersona } from "../shared/personas/types";
import type {
  NominalVoteRecord,
  PlenaryAct,
  PlenaryLedger,
} from "../shared/plenaryState";
import {
  HOT_TOPICS,
  VISITOR_ROLE_LIST,
  type HotTopicPreset,
  type VisitorRoleId,
} from "../shared/topics";

type DrawerTab = "bancada" | "pautas" | "arquivo";

interface BenchManagerDrawerProps {
  open: boolean;
  initialTab?: DrawerTab;
  ledger: PlenaryLedger;
  activeDeputies: DeputyPersona[];
  onClose: () => void;
  onToggleDeputy: (id: string) => void;
  onAddGuest: (guest: CustomGuestDeputyInput) => void;
  onRemoveGuest: (id: string) => void;
  onSelectRole: (roleId: VisitorRoleId) => void;
  onPickTopic: (topic: HotTopicPreset) => void;
  onOpenAct: (act: PlenaryAct) => void;
  onOpenVote: (vote: NominalVoteRecord) => void;
  onExportSessionCover: () => void;
}

const GUEST_TEMPLATES: CustomGuestDeputyInput[] = [
  {
    name: "Dep. Enzo Faria Lima",
    party: "PNL/SP",
    roleLabel: "Bancada da Planilha",
    ideology:
      "Ultraliberal fanático por Excel que quer privatizar até o ar do plenário, a calçada e a praça dos Três Poderes, enquanto pede subsídio estatal pra startup do primo.",
    achillesHeel:
      "Recebeu R$ 8 milhões de fundo eleitoral público enquanto grava vídeo dizendo que Estado não deveria existir.",
    accentHex: "#38bdf8",
    ttsVoice: "echo",
  },
  {
    name: "Dep. Tonho do Boi",
    party: "PBA/MT",
    roleLabel: "Frente do Agronegócio",
    ideology:
      "Ruralista raiz de chapéu que mede qualquer projeto em arrobas de boi e hectares de soja, defende crédito agrícola infinito com juro zero e acusa vegetariano de conspiração europeia.",
    achillesHeel:
      "Reclama de gasto público mas acabou de aprovar perdão bilionário de dívida rural pra própria fazenda.",
    accentHex: "#34d399",
    ttsVoice: "cedar",
  },
];

export function BenchManagerDrawer({
  open,
  initialTab = "bancada",
  ledger,
  onClose,
  onToggleDeputy,
  onAddGuest,
  onRemoveGuest,
  onSelectRole,
  onPickTopic,
  onOpenAct,
  onOpenVote,
  onExportSessionCover,
}: BenchManagerDrawerProps) {
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [guestName, setGuestName] = useState("");
  const [guestParty, setGuestParty] = useState("");
  const [guestRole, setGuestRole] = useState("");
  const [guestIdeology, setGuestIdeology] = useState("");
  const [guestHeel, setGuestHeel] = useState("");

  if (!open) return null;

  const allGuests = ledger.customGuests.map((g, i) =>
    createCustomGuestDeputy(g, i)
  );
  const allDeputies = [...CORE_DEPUTY_REGISTRY, ...allGuests];

  const handleSubmitGuest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim() || !guestIdeology.trim()) return;
    onAddGuest({
      name: guestName.trim(),
      party: guestParty.trim() || "IND/BR",
      roleLabel: guestRole.trim() || "Bancada Convidada",
      ideology: guestIdeology.trim(),
      achillesHeel:
        guestHeel.trim() ||
        "Contradição gritante entre discurso na tribuna e bastidor.",
    });
    setGuestName("");
    setGuestParty("");
    setGuestRole("");
    setGuestIdeology("");
    setGuestHeel("");
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Gestão do Plenário e Bancadas"
      onClick={onClose}
    >
      <div
        className="modal-card modal-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header-row">
          <div>
            <span className="modal-kicker">
              MESA DIRETORA · PLENÁRIO CAÓTICO
            </span>
            <h3>Composição, Pautas & Arquivo</h3>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="drawer-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "bancada"}
            className={`drawer-tab ${tab === "bancada" ? "is-active" : ""}`}
            onClick={() => setTab("bancada")}
          >
            <Users size={14} /> Bancada ({ledger.activeDeputyIds.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "pautas"}
            className={`drawer-tab ${tab === "pautas" ? "is-active" : ""}`}
            onClick={() => setTab("pautas")}
          >
            <Flame size={14} /> Pautas & Crachá
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "arquivo"}
            className={`drawer-tab ${tab === "arquivo" ? "is-active" : ""}`}
            onClick={() => setTab("arquivo")}
          >
            <FileText size={14} /> Arquivo ({ledger.acts.length + ledger.votes.length})
          </button>
        </div>

        <div className="drawer-body">
          {tab === "bancada" && (
            <div className="drawer-section">
              <p className="drawer-hint">
                Ligue ou desligue deputados no debate (mínimo 2 ativos). Qualquer
                novo deputado adicionado é reconhecido automaticamente pelos
                demais!
              </p>

              <div className="bench-roster-list">
                {allDeputies.map((dep) => {
                  const enabled = ledger.activeDeputyIds.includes(dep.id);
                  const canDisable =
                    !enabled || ledger.activeDeputyIds.length > 2;
                  return (
                    <div
                      key={dep.id}
                      className={`bench-roster-item ${
                        enabled ? "is-enabled" : ""
                      }`}
                      style={{ borderLeftColor: dep.theme.accentHex }}
                    >
                      <div className="bench-roster-info">
                        <strong>
                          {dep.shortName}{" "}
                          <span className="bench-party">{dep.party}</span>
                          {dep.isGuest && (
                            <span className="guest-tag">CONVIDADO</span>
                          )}
                        </strong>
                        <p>{dep.peerProfile.ideologySummary}</p>
                        {dep.cabinetUrl && (
                          <a
                            href={dep.cabinetUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="solo-cabinet-link"
                          >
                            Visitar gabinete solo <ExternalLink size={11} />
                          </a>
                        )}
                      </div>

                      <div className="bench-roster-actions">
                        <button
                          type="button"
                          className={`toggle-seat-btn ${
                            enabled ? "is-on" : ""
                          }`}
                          disabled={!canDisable}
                          onClick={() => onToggleDeputy(dep.id)}
                        >
                          {enabled ? (
                            <>
                              <Check size={13} /> Em Plenário
                            </>
                          ) : (
                            "Convocar"
                          )}
                        </button>
                        {dep.isGuest && (
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => onRemoveGuest(dep.id)}
                            aria-label={`Remover ${dep.shortName}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="guest-builder-box">
                <div className="guest-builder-head">
                  <h4>
                    <Plus size={14} /> Inserir Nova Persona no Debate (Plug-and-Play)
                  </h4>
                  <span className="guest-limit">
                    {ledger.customGuests.length}/3 convidados
                  </span>
                </div>

                {ledger.customGuests.length < 3 && (
                  <>
                    <div className="guest-presets">
                      {GUEST_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.name}
                          type="button"
                          className="guest-preset-btn"
                          onClick={() => onAddGuest(tpl)}
                        >
                          + Convocar {tpl.name} ({tpl.party})
                        </button>
                      ))}
                    </div>

                    <form className="guest-form" onSubmit={handleSubmitGuest}>
                      <div className="guest-form-row">
                        <input
                          type="text"
                          placeholder="Nome (ex: Dep. Dr. Crypto)"
                          value={guestName}
                          onChange={(e) => setGuestName(e.target.value)}
                          maxLength={48}
                          required
                        />
                        <input
                          type="text"
                          placeholder="Partido/UF (ex: PTX/SP)"
                          value={guestParty}
                          onChange={(e) => setGuestParty(e.target.value)}
                          maxLength={14}
                        />
                      </div>
                      <input
                        type="text"
                        placeholder="Bancada / Cargo (ex: Frente da Planilha)"
                        value={guestRole}
                        onChange={(e) => setGuestRole(e.target.value)}
                        maxLength={32}
                      />
                      <textarea
                        rows={2}
                        placeholder="Ideologia e estilo satírico (ex: quer privatizar o ar condicionado do plenário...)"
                        value={guestIdeology}
                        onChange={(e) => setGuestIdeology(e.target.value)}
                        maxLength={240}
                        required
                      />
                      <input
                        type="text"
                        placeholder="Calcanhar de Aquiles pros colegas atacarem (opcional)"
                        value={guestHeel}
                        onChange={(e) => setGuestHeel(e.target.value)}
                        maxLength={160}
                      />
                      <button type="submit" className="btn-primary">
                        <Plus size={14} /> Colocar Deputado no Plenário Agora
                      </button>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}

          {tab === "pautas" && (
            <div className="drawer-section">
              <h4 className="drawer-subhead">Seu Papel na Sessão</h4>
              <div className="role-grid">
                {VISITOR_ROLE_LIST.map((role) => (
                  <button
                    key={role.id}
                    type="button"
                    className={`role-card ${
                      ledger.visitorRoleId === role.id ? "is-active" : ""
                    }`}
                    onClick={() => onSelectRole(role.id)}
                  >
                    <span className="role-badge">{role.badge}</span>
                    <strong>{role.label}</strong>
                    <p>{role.description}</p>
                  </button>
                ))}
              </div>

              <h4 className="drawer-subhead">Pautas Explosivas Prontas</h4>
              <div className="topic-grid">
                {HOT_TOPICS.map((topic) => (
                  <button
                    key={topic.id}
                    type="button"
                    className="topic-card"
                    onClick={() => {
                      onPickTopic(topic);
                      onClose();
                    }}
                  >
                    <span className="topic-emoji">{topic.emoji}</span>
                    <div>
                      <strong>{topic.title}</strong>
                      <p>{topic.prompt}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "arquivo" && (
            <div className="drawer-section">
              <div className="cover-export-box">
                <div>
                  <strong>Capa “Sessão Histórica” (PNG 1080×1080)</strong>
                  <p>
                    Gera um card com os retratos dos deputados ativos, o placar
                    ao vivo e as 3 melhores frases reais desta sessão!
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={onExportSessionCover}
                >
                  <Download size={14} /> Baixar Capa PNG
                </button>
              </div>

              <h4 className="drawer-subhead">
                Votações Nominais ({ledger.votes.length})
              </h4>
              {ledger.votes.length === 0 ? (
                <p className="empty-archive">
                  Nenhuma votação nominal realizada ainda. Clique em “🗳️ Votar”
                  na barra do plenário!
                </p>
              ) : (
                <div className="archive-list">
                  {ledger.votes.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className="archive-item"
                      onClick={() => {
                        onClose();
                        onOpenVote(v);
                      }}
                    >
                      <Vote size={15} />
                      <div>
                        <strong>{v.pauta}</strong>
                        <span>
                          {v.resultado.replace("_", " ")} · {v.placarPlenario.sim}{" "}
                          SIM × {v.placarPlenario.nao} NÃO
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              <h4 className="drawer-subhead">
                Atos de Plenário ({ledger.acts.length})
              </h4>
              {ledger.acts.length === 0 ? (
                <p className="empty-archive">
                  Os atos (Emenda Jabuti, Nota de Repúdio, Corte Reels) aparecem
                  conforme o debate esquenta!
                </p>
              ) : (
                <div className="archive-list">
                  {ledger.acts.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      className="archive-item"
                      onClick={() => {
                        onClose();
                        onOpenAct(act);
                      }}
                    >
                      <FileText size={15} />
                      <div>
                        <strong>{act.titulo}</strong>
                        <span>
                          {act.protocolo} · {act.authorName}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
