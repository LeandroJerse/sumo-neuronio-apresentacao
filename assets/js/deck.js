// Slide navigation, presentation chrome, notes/study modes, TOC, fullscreen, print.

const STAGE_W = 1600;
const STAGE_H = 900;

function storageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: ignore */ }
}

export class Deck {
  constructor({ steppers }) {
    this.app = document.getElementById("app");
    this.stage = document.getElementById("stage");
    this.viewport = document.getElementById("deck");
    this.slides = [...document.querySelectorAll(".slide")];
    this.mainCount = this.slides.filter((s) => !s.dataset.appendix).length;
    this.steppers = steppers; // Map<slide, Stepper>
    this.index = 0;
    this.notesBody = document.getElementById("notes-body");
    this.notesMode = document.getElementById("notes-mode");
    this.badge = document.getElementById("badge");
    this.footTitle = document.getElementById("foot-title");
    this.progress = document.getElementById("progress");
    this.announcer = document.getElementById("announcer");
    this.toc = document.getElementById("toc");
    this.help = document.getElementById("help");

    this.slides.forEach((s, i) => {
      s.id = this.idFor(i);
      s.setAttribute("aria-roledescription", "slide");
      s.setAttribute("aria-label", `${this.labelFor(i)}: ${s.dataset.title}`);
    });
    this.progress.setAttribute("aria-valuemax", String(this.slides.length));
    this.buildToc();
    this.bindControls();
    this.bindKeys();
    this.bindSwipe();
    this.setStudy(storageGet("deck-study") === "1", false);
    this.setNotes(storageGet("deck-notes") === "1" || this.study, false);
    window.addEventListener("resize", () => this.fit());
    // Some browsers settle the fullscreen size after the resize event; refit on every size change.
    document.addEventListener("fullscreenchange", () => requestAnimationFrame(() => this.fit()));
    if ("ResizeObserver" in window) new ResizeObserver(() => this.fit()).observe(this.viewport);
    window.addEventListener("hashchange", () => this.fromHash());
    window.addEventListener("beforeprint", () => this.beforePrint());
    window.addEventListener("afterprint", () => this.afterPrint());
    this.fromHash(true);
  }

  idFor(i) {
    const s = this.slides[i];
    return s.dataset.appendix ? s.dataset.appendix : String(i + 1);
  }

  labelFor(i) {
    const s = this.slides[i];
    return s.dataset.appendix ? `Apêndice ${s.dataset.appendix}` : `Slide ${i + 1} de ${this.mainCount}`;
  }

  fromHash(initial = false) {
    const key = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const i = this.slides.findIndex((s) => s.id === key);
    this.go(i >= 0 ? i : (initial ? 0 : this.index), { updateHash: false });
  }

  go(i, { updateHash = true, focus = false } = {}) {
    const next = Math.max(0, Math.min(this.slides.length - 1, i));
    const prevSlide = this.slides[this.index];
    this.steppers.get(prevSlide)?.forEach((st) => st.pause());
    this.slides.forEach((s, k) => {
      const active = k === next;
      s.classList.toggle("active", active);
      s.setAttribute("aria-hidden", active ? "false" : "true");
      s.inert = !active && !this.isReflowPrint;
    });
    const changed = next !== this.index || !this.started;
    this.index = next;
    this.started = true;
    const slide = this.slides[next];
    if (changed) this.steppers.get(slide)?.forEach((st) => st.reset());
    this.badge.textContent = slide.dataset.appendix ? `APÊNDICE ${slide.dataset.appendix}` : `SLIDE ${next + 1} / ${this.mainCount}`;
    this.footTitle.textContent = slide.dataset.title;
    this.progress.querySelector("i").style.width = `${((next + 1) / this.slides.length) * 100}%`;
    this.progress.setAttribute("aria-valuenow", String(next + 1));
    this.progress.setAttribute("aria-valuetext", this.labelFor(next));
    document.title = `${slide.dataset.title} · Sumô × Neurônio`;
    this.renderNotes();
    this.toc.querySelectorAll("a").forEach((a) => a.setAttribute("aria-current", String(a.dataset.i === String(next))));
    document.getElementById("btn-prev").disabled = next === 0;
    document.getElementById("btn-next").disabled = next === this.slides.length - 1;
    if (updateHash) history.replaceState(null, "", `#${slide.id}`);
    if (changed) this.announcer.textContent = `${this.labelFor(next)}: ${slide.dataset.title}`;
    this.fit();
    if (this.reflow) window.scrollTo({ top: 0 });
    if (focus) this.viewport.focus({ preventScroll: true });
  }

  next(skipSteps = false) {
    const st = this.primary();
    if (!skipSteps && st && st.advance()) return;
    this.go(this.index + 1);
  }

  prev(skipSteps = false) {
    const st = this.primary();
    if (!skipSteps && st && st.retreat()) return;
    this.go(this.index - 1);
  }

  primary() {
    return this.steppers.get(this.slides[this.index])?.find((s) => s.root.hasAttribute("data-primary"));
  }

  renderNotes() {
    const aside = this.slides[this.index].querySelector(":scope > .notes");
    this.notesBody.innerHTML = aside ? aside.innerHTML : "<p>Sem notas.</p>";
    this.notesMode.textContent = this.study
      ? "Modo de estudo: fala + aprofundamento"
      : "Modo de apresentação: fala (E mostra o aprofundamento)";
  }

  fit() {
    const narrow = window.innerWidth < 900 || window.innerHeight < 520;
    this.reflow = narrow;
    document.documentElement.classList.toggle("reflow", narrow);
    if (narrow) { this.stage.style.transform = ""; return; }
    const w = this.viewport.clientWidth;
    const h = this.viewport.clientHeight;
    const s = Math.min(w / STAGE_W, h / STAGE_H);
    this.stage.style.transform = `translate(${-STAGE_W * s / 2}px, ${-STAGE_H * s / 2}px) scale(${s})`;
  }

  setNotes(on, persist = true) {
    this.notesOpen = on;
    this.app.classList.toggle("notes-open", on);
    document.getElementById("btn-notes").setAttribute("aria-pressed", String(on));
    if (persist) storageSet("deck-notes", on ? "1" : "0");
    requestAnimationFrame(() => this.fit());
  }

  setStudy(on, persist = true) {
    this.study = on;
    document.documentElement.classList.toggle("study-mode", on);
    document.getElementById("btn-study").setAttribute("aria-pressed", String(on));
    if (persist) storageSet("deck-study", on ? "1" : "0");
    if (on && !this.notesOpen) this.setNotes(true, persist);
    if (this.started) this.renderNotes();
  }

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { /* not supported (e.g. iOS Safari): ignore */ }
  }

  buildToc() {
    const list = document.getElementById("toc-list");
    let appendixStarted = false;
    this.slides.forEach((s, i) => {
      if (s.dataset.appendix && !appendixStarted) {
        appendixStarted = true;
        const sep = document.createElement("li");
        sep.className = "toc-sep";
        sep.textContent = "Apêndice";
        list.appendChild(sep);
      }
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = `#${this.idFor(i)}`;
      a.dataset.i = String(i);
      a.innerHTML = `<span class="n">${s.dataset.appendix || i + 1}</span><span></span>`;
      a.lastChild.textContent = s.dataset.title;
      a.addEventListener("click", (e) => {
        e.preventDefault();
        this.toc.close();
        this.go(i, { focus: true });
      });
      li.appendChild(a);
      list.appendChild(li);
    });
  }

  openDialog(d) {
    if (d.open) return;
    d.showModal();
    const current = d.querySelector('[aria-current="true"]');
    (current || d.querySelector("[data-close]")).focus();
  }

  bindControls() {
    document.getElementById("btn-prev").addEventListener("click", () => this.prev(true));
    document.getElementById("btn-next").addEventListener("click", () => this.next(true));
    document.getElementById("btn-notes").addEventListener("click", () => this.setNotes(!this.notesOpen));
    document.getElementById("btn-study").addEventListener("click", () => this.setStudy(!this.study));
    document.getElementById("btn-full").addEventListener("click", () => this.toggleFullscreen());
    document.getElementById("btn-toc").addEventListener("click", () => this.openDialog(this.toc));
    document.getElementById("btn-help").addEventListener("click", () => this.openDialog(this.help));
    document.querySelectorAll("dialog [data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
    document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));
    if (!document.fullscreenEnabled) document.getElementById("btn-full").hidden = true;
  }

  isEditable(target) {
    if (!(target instanceof Element)) return false;
    if (target.isContentEditable) return true;
    return Boolean(target.closest("input, textarea, select, [role='slider'], [contenteditable='true']"));
  }

  bindKeys() {
    document.addEventListener("keydown", (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (document.querySelector("dialog[open]")) return; // dialogs handle their own keys
      const t = e.target;
      if (this.isEditable(t)) {
        if (e.key === "Escape") t.blur();
        return;
      }
      const onButton = t instanceof Element && t.closest("button, a, summary");
      const k = e.key;
      const st = this.primary();
      let handled = true;
      if (k === "ArrowRight" || k === "PageDown") this.next(e.shiftKey);
      else if (k === " " && !onButton) this.next(e.shiftKey);
      else if (k === "ArrowLeft" || k === "PageUp") this.prev(e.shiftKey);
      else if (k === "Home") this.go(0);
      else if (k === "End") this.go(this.mainCount - 1);
      else if (k === "t" || k === "T") this.openDialog(this.toc);
      else if (k === "n" || k === "N") this.setNotes(!this.notesOpen);
      else if (k === "e" || k === "E") this.setStudy(!this.study);
      else if (k === "f" || k === "F") this.toggleFullscreen();
      else if (k === "?") this.openDialog(this.help);
      else if ((k === "p" || k === "P") && st) st.toggle();
      else if ((k === "r" || k === "R") && st) st.reset();
      else handled = false;
      if (handled) e.preventDefault();
    });
  }

  bindSwipe() {
    let x0 = null, y0 = null;
    this.viewport.addEventListener("touchstart", (e) => {
      if (this.isEditable(e.target) || e.touches.length !== 1) { x0 = null; return; }
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    }, { passive: true });
    this.viewport.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      const dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) (dx < 0 ? this.go(this.index + 1) : this.go(this.index - 1));
      x0 = null;
    }, { passive: true });
  }

  beforePrint() {
    this.steppers.forEach((list) => list.forEach((st) => { st.pause(); st.go(st.count - 1); }));
    this.slides.forEach((s) => { s.inert = false; });
    if (!this.study) return;
    this.slides.forEach((s) => {
      const notes = s.querySelector(":scope > .notes");
      if (!notes) return;
      const page = document.createElement("section");
      page.className = "print-notes";
      page.innerHTML = `<h3>${s.getAttribute("aria-label")}</h3>${notes.innerHTML}`;
      s.after(page);
    });
  }

  afterPrint() {
    document.querySelectorAll(".print-notes").forEach((n) => n.remove());
    this.go(this.index, { updateHash: false });
  }
}
