// Stroke-order player on character pages: animation, step by step, and a writing practice area.
import HanziWriter from "hanzi-writer";

const DATA = (ch: string) => `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(ch)}.json`;

document.querySelectorAll<HTMLElement>("[data-writer]").forEach((box) => {
  const ch = box.dataset.writer!, target = box.querySelector<HTMLElement>("[data-target]")!, msg = box.querySelector<HTMLElement>("[data-msg]")!;
  const steps = box.querySelector<HTMLElement>("[data-steps]")!;
  let data: any = null, writer: any = null, step = 0;
  const load = () => (data ? Promise.resolve(data) : fetch(DATA(ch)).then((r) => { if (!r.ok) throw 0; return r.json(); }).then((d) => (data = d)));

  load().then((d) => {
    const size = Math.round(target.getBoundingClientRect().width) || 240;
    writer = HanziWriter.create(target, ch, { width: size, height: size, padding: Math.round(size * 0.08), showOutline: true,
      strokeColor: "#1f2a24", outlineColor: "#f6d9c9", highlightColor: "#ec7a36", drawingColor: "#ec7a36", radicalColor: "#2b8a3e",
      strokeAnimationSpeed: 1, delayBetweenStrokes: 250, charDataLoader: (_c: string, ok: (x: any) => void) => ok(d) });
    // stroke-by-stroke thumbnails
    steps.innerHTML = d.strokes.map((_: string, k: number) =>
      `<button type="button" class="relative h-14 w-14 rounded-xl border border-line bg-white p-1 hover:border-or" data-k="${k}" aria-label="Stroke ${k + 1}">
        <svg viewBox="0 0 1024 1024" class="h-full w-full"><g transform="scale(1,-1) translate(0,-900)">${d.strokes.map((s: string, j: number) => j > k ? "" : `<path d="${s}" fill="${j === k ? "#ec7a36" : "#c9d3c8"}"/>`).join("")}</g></svg>
        <span class="absolute left-1 top-0.5 text-[10px] font-extrabold text-mut">${k + 1}</span></button>`).join("");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setTimeout(() => writer.animateCharacter(), 400);
  }).catch(() => { target.innerHTML = `<p class="kai flex h-full items-center justify-center text-[140px]">${ch}</p>`; msg.textContent = "The stroke animation couldn't load. Check your connection."; });

  box.addEventListener("click", async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-act],[data-k]"); if (!b || !writer) return;
    if (b.dataset.k) { const k = +b.dataset.k; writer.cancelQuiz?.(); writer.showOutline(); writer.hideCharacter({ duration: 0 });
      let j = 0; const next = () => { if (j < k) writer.animateStroke(j++, { strokeAnimationSpeed: 8, onComplete: next }); else writer.animateStroke(k); }; next(); step = k + 1; return; }
    const act = b.dataset.act;
    if (act === "play") { writer.cancelQuiz?.(); writer.showOutline(); writer.animateCharacter(); step = 0; msg.textContent = ""; }
    if (act === "step") { writer.cancelQuiz?.(); writer.showOutline(); if (step === 0 || step >= data.strokes.length) { writer.hideCharacter({ duration: 0 }); step = 0; } writer.animateStroke(step++); msg.textContent = `Stroke ${step} of ${data.strokes.length}`; }
    if (act === "quiz") {
      writer.hideCharacter({ duration: 0 }); writer.showOutline(); let misses = 0;
      msg.textContent = "Write the strokes in order with your finger or mouse.";
      (window as any).mzTrack?.("practise_writing", { character: ch });
      writer.quiz({ onMistake: () => { misses++; }, onCorrectStroke: (s: any) => { msg.textContent = `Stroke ${s.strokeNum + 1} of ${s.totalStrokes} ✓`; },
        onComplete: () => { msg.textContent = misses ? `Done! ${misses} stroke${misses > 1 ? "s" : ""} to practise again.` : "Perfect, no mistakes! 太棒了"; } });
    }
  });
});
document.querySelectorAll<HTMLAnchorElement>("[data-practise]").forEach((a) => a.addEventListener("click", () => {
  setTimeout(() => document.querySelector<HTMLButtonElement>('[data-act="quiz"]')?.click(), 450);
}));
