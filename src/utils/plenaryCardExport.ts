import type { DeputyPersona } from "../shared/personas/types";
import type {
  NominalVoteRecord,
  PlenaryAct,
  PlenaryLedger,
  PlenaryTurn,
} from "../shared/plenaryState";

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const words = text.split(/\s+/);
  let line = "";
  let lineCount = 0;
  let currY = y;

  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lineCount += 1;
      if (lineCount >= maxLines) {
        ctx.fillText(`${line.slice(0, -1)}…`, x, currY);
        return currY + lineHeight;
      }
      ctx.fillText(line, x, currY);
      line = words[i];
      currY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(line, x, currY);
    currY += lineHeight;
  }
  return currY;
}

function downloadCanvasPng(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function exportNominalVotePng(vote: NominalVoteRecord): void {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Background — Câmara LED electronic voting panel
  const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, "#07111a");
  grad.addColorStop(1, "#0d1b24");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1080);

  // Brass frame
  ctx.strokeStyle = "#d4a446";
  ctx.lineWidth = 6;
  ctx.strokeRect(32, 32, 1016, 1016);

  // Header
  ctx.fillStyle = "#e04f5f";
  ctx.fillRect(68, 68, 180, 40);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText("● TV CÂMARA", 84, 96);

  ctx.fillStyle = "#d4a446";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText(`PAINEL ELETRÔNICO · ${vote.numeroSessao}`, 270, 96);

  ctx.fillStyle = "#f4f7fb";
  ctx.font = "700 40px 'Space Grotesk', sans-serif";
  wrapCanvasText(ctx, vote.pauta.toUpperCase(), 68, 165, 944, 48, 2);

  // Tally strip
  const total =
    vote.placarPlenario.sim +
    vote.placarPlenario.nao +
    vote.placarPlenario.abstencao +
    vote.placarPlenario.obstrucao;

  const boxes = [
    { label: "SIM", val: vote.placarPlenario.sim, color: "#34d399" },
    { label: "NÃO", val: vote.placarPlenario.nao, color: "#f87171" },
    { label: "OBSTR.", val: vote.placarPlenario.obstrucao, color: "#f59e0b" },
    { label: "ABST.", val: vote.placarPlenario.abstencao, color: "#94a3b8" },
  ];

  boxes.forEach((b, i) => {
    const bx = 68 + i * 240;
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(bx, 250, 224, 118);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, 250, 224, 118);
    ctx.fillStyle = b.color;
    ctx.font = "700 54px 'JetBrains Mono', monospace";
    ctx.fillText(String(b.val), bx + 24, 318);
    ctx.font = "700 20px 'Space Grotesk', sans-serif";
    ctx.fillText(b.label, bx + 24, 350);
  });

  // Result pill
  ctx.fillStyle = "#d4a446";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText(
    `RESULTADO: ${vote.resultado.replace("_", " ")} (${total} PRESENTES)`,
    68,
    414
  );

  // Deputy vote rows
  let rowY = 450;
  vote.votosDeputados.slice(0, 4).forEach((entry) => {
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fillRect(68, rowY, 944, 112);
    ctx.fillStyle = entry.accentHex;
    ctx.fillRect(68, rowY, 10, 112);

    ctx.fillStyle = "#f4f7fb";
    ctx.font = "700 26px 'Space Grotesk', sans-serif";
    ctx.fillText(`${entry.deputyName} (${entry.party})`, 96, rowY + 38);

    const voteColor =
      entry.voto === "SIM"
        ? "#34d399"
        : entry.voto === "NAO"
        ? "#f87171"
        : "#fbbf24";
    ctx.fillStyle = voteColor;
    ctx.font = "700 26px 'JetBrains Mono', monospace";
    ctx.fillText(entry.voto, 820, rowY + 38);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 22px 'Space Grotesk', sans-serif";
    wrapCanvasText(ctx, `"${entry.justificativa}"`, 96, rowY + 72, 880, 28, 2);

    rowY += 126;
  });

  // Jabuti footer
  ctx.fillStyle = "rgba(212, 164, 70, 0.14)";
  ctx.fillRect(68, 942, 944, 74);
  ctx.fillStyle = "#f6d68f";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  wrapCanvasText(
    ctx,
    `🐢 JABUTI DETECTADO: ${vote.jabutiDetectado}`,
    86,
    975,
    908,
    26,
    2
  );

  downloadCanvasPng(canvas, `votacao-plenario-${vote.id}.png`);
}

export function exportPlenaryActPng(act: PlenaryAct): void {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.fillStyle = "#0b141e";
  ctx.fillRect(0, 0, 1080, 1080);

  const accent =
    act.type === "emenda_jabuti"
      ? "#d4a446"
      : act.type === "nota_repudio"
      ? "#e04f5f"
      : act.type === "corte_reels"
      ? "#d95b96"
      : "#38bdf8";

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(42, 42, 996, 996);

  ctx.fillStyle = accent;
  ctx.font = "700 24px 'JetBrains Mono', monospace";
  ctx.fillText(
    `PLENÁRIO CAÓTICO · ATO DE PLENÁRIO · ${act.protocolo}`,
    82,
    115
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 48px 'Newsreader', serif";
  const afterTitle = wrapCanvasText(ctx, act.titulo, 82, 200, 916, 60, 3);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "400 32px 'Space Grotesk', sans-serif";
  wrapCanvasText(ctx, act.corpo, 82, afterTitle + 42, 916, 46, 7);

  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(82, 760, 916, 150);
  ctx.fillStyle = accent;
  ctx.font = "700 26px 'JetBrains Mono', monospace";
  ctx.fillText(`ASSINADO POR: ${act.authorName.toUpperCase()}`, 110, 814);
  if (act.valorTag) {
    ctx.fillText(act.valorTag, 110, 856);
  }
  ctx.fillStyle = "#94a3b8";
  ctx.font = "400 22px 'Space Grotesk', sans-serif";
  wrapCanvasText(ctx, act.rodape || "Registrado na Taquigrafia Oficial do Anexo IV.", 110, 892, 860, 28, 1);

  ctx.fillStyle = "#64748b";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.fillText("plenariocaotico.pages.dev · SÁTIRA FICCIONAL", 82, 995);

  downloadCanvasPng(canvas, `ato-plenario-${act.protocolo}.png`);
}

export async function exportSessionCoverPng(
  ledger: PlenaryLedger,
  activeDeputies: DeputyPersona[],
  turns: PlenaryTurn[]
): Promise<void> {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
  grad.addColorStop(0, "#081018");
  grad.addColorStop(1, "#121d2b");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.strokeStyle = "#d4a446";
  ctx.lineWidth = 6;
  ctx.strokeRect(30, 30, 1020, 1020);

  ctx.fillStyle = "#e04f5f";
  ctx.fillRect(68, 64, 290, 42);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText("● SESSÃO HISTÓRICA", 86, 93);

  ctx.fillStyle = "#f6d68f";
  ctx.font = "700 44px 'Newsreader', serif";
  wrapCanvasText(ctx, ledger.currentTopic, 68, 162, 944, 52, 2);

  // Portraits strip
  const deputiesToDraw = activeDeputies.slice(0, 4);
  const slotWidth = Math.floor(944 / Math.max(1, deputiesToDraw.length));
  for (let i = 0; i < deputiesToDraw.length; i++) {
    const dep = deputiesToDraw[i];
    const cx = 68 + i * slotWidth + slotWidth / 2;
    const cy = 335;
    const r = 74;
    const defaultImgPath = dep.avatars.moods[dep.avatars.defaultMood]?.path ?? "";
    const img = await loadImg(defaultImgPath);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (img) {
      ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = dep.theme.accentHex;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      ctx.fillStyle = "#081018";
      ctx.font = "700 46px 'Space Grotesk', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(dep.avatars.initials || "DC", cx, cy + 16);
      ctx.textAlign = "start";
    }
    ctx.restore();

    ctx.strokeStyle = dep.theme.accentHex;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 22px 'Space Grotesk', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(dep.shortName, cx, cy + r + 32);
    ctx.fillStyle = dep.theme.accentHex;
    ctx.font = "700 17px 'JetBrains Mono', monospace";
    ctx.fillText(dep.party, cx, cy + r + 56);
    ctx.textAlign = "start";
  }

  // Highlight last 3 deputy quotes
  const quotes = turns.filter((t) => t.speakerId !== "user").slice(-3);
  let qY = 505;
  quotes.forEach((q) => {
    const dep = activeDeputies.find((d) => d.id === q.speakerId);
    const accent = dep?.theme.accentHex ?? "#d4a446";
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(68, qY, 944, 126);
    ctx.fillStyle = accent;
    ctx.fillRect(68, qY, 8, 126);
    ctx.font = "700 22px 'JetBrains Mono', monospace";
    ctx.fillText(`${q.speakerName.toUpperCase()} (${q.party || "BR"})`, 94, qY + 34);
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "400 24px 'Space Grotesk', sans-serif";
    wrapCanvasText(ctx, `"${q.content}"`, 94, qY + 68, 896, 30, 2);
    qY += 140;
  });

  // Telemetry footer
  ctx.fillStyle = "rgba(212,164,70,0.14)";
  ctx.fillRect(68, 938, 944, 72);
  ctx.fillStyle = "#f6d68f";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText(
    `TUMULTO ${ledger.meters.tumulto}%  ·  AUDIÊNCIA ${ledger.meters.audienciaK}K  ·  CUSTO R$ ${ledger.meters.custoBilhoes}B  ·  DECORO ${ledger.meters.decoro}%`,
    92,
    982
  );

  downloadCanvasPng(canvas, `sessao-historica-${ledger.sessionId}.png`);
}
