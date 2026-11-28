import { Crosshair, Crown, MicOff, Radio } from "lucide-react";
import type { DeputyPersona } from "../shared/personas/types";

interface PlenaryStageProps {
  activeDeputies: DeputyPersona[];
  speakingDeputyId: string | null;
  moodByDeputy: Record<string, string>;
  reactionByDeputy: Record<string, string>;
  mutedDeputyIds: string[];
  focusedDeputyId: string | null;
  onToggleFocus: (deputyId: string) => void;
}

export function PlenaryStage({
  activeDeputies,
  speakingDeputyId,
  moodByDeputy,
  reactionByDeputy,
  mutedDeputyIds,
  focusedDeputyId,
  onToggleFocus,
}: PlenaryStageProps) {
  // Arrange Vavá (Presidência) centrally for 3 or 4 active deputies
  const ordered = (() => {
    const pres = activeDeputies.find((d) => d.seatRole === "presidencia");
    if (pres && activeDeputies.length === 3) {
      const others = activeDeputies.filter((d) => d.id !== pres.id);
      return [others[0], pres, others[1]];
    }
    if (pres && activeDeputies.length === 4) {
      const others = activeDeputies.filter((d) => d.id !== pres.id);
      return [others[0], pres, others[1], others[2]];
    }
    return activeDeputies;
  })();

  const mutedSet = new Set(mutedDeputyIds);

  return (
    <section
      className={`plenary-stage cols-${Math.min(ordered.length, 4)} ${
        ordered.length >= 5 ? "is-crowded" : ""
      }`}
      aria-label="Câmeras dos Deputados em Plenário"
    >
      {ordered.map((dep) => {
        const isSpeaking = speakingDeputyId === dep.id;
        const isMuted = mutedSet.has(dep.id);
        const isFocused = focusedDeputyId === dep.id;
        const currentMoodKey = moodByDeputy[dep.id] || dep.avatars.defaultMood;
        const moodCfg =
          dep.avatars.moods[currentMoodKey] ??
          dep.avatars.moods[dep.avatars.defaultMood];
        const reaction = reactionByDeputy[dep.id];

        return (
          <button
            key={dep.id}
            type="button"
            className={`deputy-cam ${isSpeaking ? "is-speaking" : ""} ${
              isMuted ? "is-muted" : ""
            } ${isFocused ? "is-focused" : ""} ${
              dep.seatRole === "presidencia" ? "is-presidencia" : ""
            }`}
            style={
              {
                "--dep-accent": dep.theme.accentHex,
                "--dep-glow": dep.theme.glowRgba,
                "--dep-tint": dep.theme.surfaceTint,
              } as React.CSSProperties
            }
            onClick={() => onToggleFocus(dep.id)}
            aria-pressed={isFocused}
            title={`Clique para mirar a próxima pergunta em ${dep.shortName}`}
          >
            <div className="deputy-cam-avatar-wrap">
              {moodCfg?.path ? (
                <img
                  src={moodCfg.path}
                  alt={`${dep.shortName} — ${moodCfg.label}`}
                  className="deputy-cam-avatar"
                  fetchPriority="high"
                />
              ) : (
                <div
                  className="deputy-cam-initials"
                  style={{ background: dep.theme.accentHex }}
                >
                  {dep.avatars.initials || "DC"}
                </div>
              )}

              {isSpeaking && (
                <span className="cam-tally-live">
                  <Radio size={10} /> NO AR
                </span>
              )}

              {isMuted && (
                <span className="cam-muted-overlay">
                  <MicOff size={12} /> MIC CORTADO
                </span>
              )}

              {isFocused && !isSpeaking && (
                <span className="cam-focus-badge">
                  <Crosshair size={10} /> MIRADO
                </span>
              )}
            </div>

            <div className="deputy-cam-meta">
              <div className="deputy-cam-top">
                <strong className="deputy-cam-name">
                  {dep.seatRole === "presidencia" && (
                    <Crown size={11} className="crown-ico" />
                  )}
                  {dep.shortName}
                </strong>
                <span className="deputy-cam-party">{dep.party}</span>
              </div>

              <span className="deputy-cam-role">{dep.cabinetLabel}</span>

              <div className="deputy-cam-status">
                {isSpeaking ? (
                  <span className="eq-status">
                    <span className="eq-bars" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    {moodCfg?.label || "Falando"}
                  </span>
                ) : reaction ? (
                  <span className="reaction-pill">{reaction}</span>
                ) : (
                  <span className="mood-idle-pill">
                    {moodCfg?.label || "Em Plenário"}
                  </span>
                )}
              </div>
            </div>
          </button>
        );
      })}
    </section>
  );
}
