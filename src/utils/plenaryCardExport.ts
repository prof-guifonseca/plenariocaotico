import type { DeputyPersona } from "../shared/personas/types";
import type {
  NominalVoteRecord,
  PlenaryAct,
  PlenaryLedger,
  PlenaryTurn,
} from "../shared/plenaryState";

function fitWithEllipsis(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 1 && ctx.measureText(`${chars.join("")}…`).width > maxWidth) {
    chars.pop();
  }
  return `${chars.join("")}…`;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 4
): number {
  const rawWords = text.split(/\s+/).filter(Boolean);
  // Break overly long unbroken tokens safely by grapheme/codepoint
  const words: string[] = [];
  for (const w of rawWords) {
    if (ctx.measureText(w).width <= maxWidth) {
      words.push(w);
    } else {
      let chunk = "";
      for (const ch of Array.from(w)) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          words.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      if (chunk) words.push(chunk);
    }
  }

  let line = "";
  let lineCount = 0;
  let currY = y;

  for (let i = 0; i < words.length; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && line) {
      lineCount += 1;
      if (lineCount >= maxLines) {
        ctx.fillText(fitWithEllipsis(ctx, line, maxWidth), x, currY, maxWidth);
        return currY + lineHeight;
      }
      ctx.fillText(line, x, currY, maxWidth);
      line = words[i];
      currY += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) {
    ctx.fillText(fitWithEllipsis(ctx, line, maxWidth), x, currY, maxWidth);
    currY += lineHeight;
  }
  return currY;
}

async function waitFontsReady(): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 1200)),
    ]);
  }
}

async function downloadCanvasPng(
  canvas: HTMLCanvasElement,
  filename: string
): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), "image/png")
  );
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.download = filename;
  link.href = url;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

export async function exportNominalVotePng(
  vote: NominalVoteRecord
): Promise<void> {
  await waitFontsReady();
  const deputies = vote.votosDeputados.slice(0, 7);
  const rowCount = Math.max(1, deputies.length);
  const rowHeight = rowCount <= 4 ? 108 : rowCount === 5 ? 88 : 74;
  const rowGap = rowCount <= 4 ? 12 : 8;
  const rowsStartY = 442;
  const jabutiY = Math.max(942, rowsStartY + rowCount * (rowHeight + rowGap) + 10);
  const canvasHeight = Math.max(1080, jabutiY + 126);

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = canvasHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const grad = ctx.createLinearGradient(0, 0, 1080, canvasHeight);
  grad.addColorStop(0, "#07111a");
  grad.addColorStop(1, "#0d1b24");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, canvasHeight);

  ctx.strokeStyle = "#d4a446";
  ctx.lineWidth = 6;
  ctx.strokeRect(32, 32, 1016, canvasHeight - 64);

  ctx.fillStyle = "#e04f5f";
  ctx.fillRect(68, 68, 180, 40);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText("● TV CÂMARA", 84, 96);

  ctx.fillStyle = "#d4a446";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText(
    `PAINEL ELETRÔNICO · ${vote.numeroSessao}`,
    270,
    96,
    740
  );

  ctx.fillStyle = "#f4f7fb";
  ctx.font = "700 38px 'Space Grotesk', sans-serif";
  wrapCanvasText(ctx, vote.pauta.toUpperCase(), 68, 162, 944, 46, 2);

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
    ctx.fillRect(bx, 248, 224, 114);
    ctx.strokeStyle = b.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(bx, 248, 224, 114);
    ctx.fillStyle = b.color;
    ctx.font = "700 52px 'JetBrains Mono', monospace";
    ctx.fillText(String(b.val), bx + 24, 314);
    ctx.font = "700 20px 'Space Grotesk', sans-serif";
    ctx.fillText(b.label, bx + 24, 346);
  });

  ctx.fillStyle = "#d4a446";
  ctx.font = "700 22px 'JetBrains Mono', monospace";
  ctx.fillText(
    `RESULTADO: ${vote.resultado.replace("_", " ")} (${total} PRESENTES)`,
    68,
    410,
    944
  );

  let rowY = rowsStartY;
  deputies.forEach((entry) => {
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.fillRect(68, rowY, 944, rowHeight);
    ctx.fillStyle = entry.accentHex;
    ctx.fillRect(68, rowY, 10, rowHeight);

    ctx.fillStyle = "#f4f7fb";
    ctx.font = `700 ${rowCount <= 4 ? 25 : 21}px 'Space Grotesk', sans-serif`;
    ctx.fillText(
      `${entry.deputyName} (${entry.party})`,
      96,
      rowY + (rowCount <= 4 ? 34 : 28),
      690
    );

    const voteColor =
      entry.voto === "SIM"
        ? "#34d399"
        : entry.voto === "NAO"
        ? "#f87171"
        : "#fbbf24";
    ctx.fillStyle = voteColor;
    ctx.font = `700 ${rowCount <= 4 ? 24 : 20}px 'JetBrains Mono', monospace`;
    ctx.textAlign = "right";
    ctx.fillText(entry.voto, 992, rowY + (rowCount <= 4 ? 34 : 28));
    ctx.textAlign = "start";

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `400 ${rowCount <= 4 ? 21 : 18}px 'Space Grotesk', sans-serif`;
    wrapCanvasText(
      ctx,
      `“${entry.justificativa}”`,
      96,
      rowY + (rowCount <= 4 ? 66 : 54),
      892,
      rowCount <= 4 ? 26 : 22,
      rowCount <= 4 ? 2 : 1
    );

    rowY += rowHeight + rowGap;
  });

  ctx.fillStyle = "rgba(212, 164, 70, 0.14)";
  ctx.fillRect(68, jabutiY, 944, 78);
  ctx.fillStyle = "#f6d68f";
  ctx.font = "700 19px 'JetBrains Mono', monospace";
  wrapCanvasText(
    ctx,
    `🐢 JABUTI DETECTADO: ${vote.jabutiDetectado}`,
    86,
    jabutiY + 32,
    908,
    25,
    2
  );

  await downloadCanvasPng(canvas, `votacao-plenario-${vote.id}.png`);
}

export async function exportPlenaryActPng(act: PlenaryAct): Promise<void> {
  await waitFontsReady();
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
    115,
    916
  );

  ctx.fillStyle = "#ffffff";
  ctx.font = "700 46px 'Newsreader', serif";
  const afterTitle = wrapCanvasText(ctx, act.titulo, 82, 200, 916, 58, 3);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "400 31px 'Space Grotesk', sans-serif";
  wrapCanvasText(ctx, act.corpo, 82, afterTitle + 40, 916, 44, 7);

  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(82, 760, 916, 156);
  ctx.fillStyle = accent;
  ctx.font = "700 24px 'JetBrains Mono', monospace";
  ctx.fillText(
    `ASSINADO POR: ${act.authorName.toUpperCase()}`,
    110,
    812,
    860
  );
  if (act.valorTag) {
    ctx.fillText(act.valorTag, 110, 852, 860);
  }
  ctx.fillStyle = "#94a3b8";
  ctx.font = "400 21px 'Space Grotesk', sans-serif";
  wrapCanvasText(
    ctx,
    act.rodape || "Registrado na Taquigrafia Oficial do Anexo IV.",
    110,
    890,
    860,
    26,
    1
  );

  ctx.fillStyle = "#64748b";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.fillText("plenariocaotico.pages.dev · SÁTIRA FICCIONAL", 82, 995, 916);

  await downloadCanvasPng(canvas, `ato-plenario-${act.protocolo}.png`);
}

export async function exportSessionCoverPng(
  ledger: PlenaryLedger,
  activeDeputies: DeputyPersona[],
  turns: PlenaryTurn[]
): Promise<void> {
  await waitFontsReady();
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
  ctx.font = "700 42px 'Newsreader', serif";
  wrapCanvasText(ctx, ledger.currentTopic, 68, 160, 944, 50, 2);

  // Dynamically support 2..7 deputies without dropping anyone!
  const deputiesToDraw = activeDeputies.slice(0, 7);
  const count = Math.max(1, deputiesToDraw.length);
  const slotWidth = Math.floor(944 / count);
  const r = count <= 4 ? 70 : count === 5 ? 58 : 48;
  const cy = 335;

  for (let i = 0; i < deputiesToDraw.length; i++) {
    const dep = deputiesToDraw[i];
    const cx = 68 + i * slotWidth + slotWidth / 2;
    const defaultImgPath =
      dep.avatars.moods[dep.avatars.defaultMood]?.path ?? "";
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
      ctx.font = `700 ${count <= 4 ? 42 : 30}px 'Space Grotesk', sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(dep.avatars.initials || "DC", cx, cy + 12);
      ctx.textAlign = "start";
    }
    ctx.restore();

    ctx.strokeStyle = dep.theme.accentHex;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#f8fafc";
    ctx.font = `700 ${count <= 4 ? 21 : 16}px 'Space Grotesk', sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(
      fitWithEllipsis(ctx, dep.shortName, slotWidth - 10),
      cx,
      cy + r + 28,
      slotWidth - 10
    );
    ctx.fillStyle = dep.theme.accentHex;
    ctx.font = `700 ${count <= 4 ? 16 : 13}px 'JetBrains Mono', monospace`;
    ctx.fillText(dep.party, cx, cy + r + 50, slotWidth - 10);
    ctx.textAlign = "start";
  }

  // Highlight last 3 actual deputy speeches (exclude user & mesa vote stubs)
  const quotes = turns
    .filter(
      (t) =>
        t.speakerId !== "user" &&
        t.speakerId !== "mesa" &&
        !t.voteId &&
        t.content.trim().length > 0
    )
    .slice(-3);

  let qY = 505;
  quotes.forEach((q) => {
    const dep = activeDeputies.find((d) => d.id === q.speakerId);
    const accent = dep?.theme.accentHex ?? "#d4a446";
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(68, qY, 944, 126);
    ctx.fillStyle = accent;
    ctx.fillRect(68, qY, 8, 126);
    ctx.font = "700 21px 'JetBrains Mono', monospace";
    ctx.fillText(
      `${q.speakerName.toUpperCase()} (${q.party || "BR"})`,
      94,
      qY + 34,
      896
    );
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "400 23px 'Space Grotesk', sans-serif";
    wrapCanvasText(ctx, `“${q.content}”`, 94, qY + 68, 896, 29, 2);
    qY += 140;
  });

  ctx.fillStyle = "rgba(212,164,70,0.14)";
  ctx.fillRect(68, 938, 944, 72);
  ctx.fillStyle = "#f6d68f";
  ctx.font = "700 21px 'JetBrains Mono', monospace";
  ctx.fillText(
    `TUMULTO ${ledger.meters.tumulto}%  ·  AUDIÊNCIA ${ledger.meters.audienciaK}K  ·  CUSTO R$ ${ledger.meters.custoBilhoes}B  ·  DECORO ${ledger.meters.decoro}%`,
    90,
    982,
    900
  );

  await downloadCanvasPng(canvas, `sessao-historica-${ledger.sessionId}.png`);
}
