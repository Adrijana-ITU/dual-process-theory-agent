// Tutor chat: sends the student's message, shows the dialogue, renders Markdown + LaTeX ($...$, $$...$$).
(function () {
  const box = document.getElementById("messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-text");
  const note = document.getElementById("chat-note");
  const button = form.querySelector("button");
  const chat = document.getElementById("chat");
  const diagram = document.getElementById("energy-level-diagram");

  function isEnergyLevelDiagram(text) {
    const levels = text.match(/\bE_?\{?[1-6]\}?\s*=\s*[-+]?\d+(?:\.\d+)?\s*eV\b/gi) || [];
    return levels.length >= 4 && /(?:─{3,}|-{3,}|_{3,})/.test(text);
  }

  function diagramFigure() {
    return '<figure class="energy-level-figure"><img src="/static/energy-levels.svg" ' +
      'alt="Hydrogen energy levels from E1 at −13.6 eV to E6 at −0.38 eV; spacing is not to scale.">' +
      '<figcaption>Hydrogen energy levels; vertical spacing is not to scale.</figcaption></figure>';
  }

  // Protect math from the Markdown parser, then render it with KaTeX.
  function render(text, task) {
    const math = [];
    const keep = (m, display) => { math.push([m, display]); return "%%MATH" + (math.length - 1) + "%%"; };
    let s = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (block, code) => {
      if (!isEnergyLevelDiagram(code)) return block;
      return task === "C" || task === "A1" ? "" : diagramFigure();
    })
      .replace(/\$\$([\s\S]+?)\$\$/g, (_, m) => keep(m, true))
      .replace(/\\\[([\s\S]+?)\\\]/g, (_, m) => keep(m, true))
      .replace(/\\\(([\s\S]+?)\\\)/g, (_, m) => keep(m, false))
      .replace(/\$([^$\n]+?)\$/g, (_, m) => keep(m, false));
    let html = window.marked ? marked.parse(s) : s;
    return html.replace(/%%MATH(\d+)%%/g, (_, i) => {
      const [m, display] = math[+i];
      try { return katex.renderToString(m, { displayMode: display, throwOnError: false }); }
      catch (e) { return m; }
    });
  }

  function bubble(role, text, task) {
    const div = document.createElement("div");
    div.className = "msg " + role;
    if (role === "tutor") div.innerHTML = render(text, task); else div.textContent = text;
    return div;
  }

  function show(dialogue, task) {
    box.replaceChildren(...dialogue.map(m => bubble(m.role, m.text, task)));
    box.scrollTop = box.scrollHeight;
  }

  function setTask(task) {
    diagram.hidden = task !== "C" && task !== "A1";
    chat.dataset.task = task;
  }

  function setStatus(status) {
    const done = status !== "in progress";
    input.disabled = button.disabled = done;
    note.textContent = done ? "The tutoring session has ended. Look at your answer again and resubmit it." : "";
  }

  async function send(e) {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    button.disabled = input.disabled = true;
    box.append(bubble("student", text));
    const wait = bubble("tutor", "The tutor is thinking…");
    wait.classList.add("thinking");
    box.append(wait);
    box.scrollTop = box.scrollHeight;
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" },
                                           body: JSON.stringify({ text }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || "Something went wrong.");
      show(data.dialogue, data.task);
      setTask(data.task);
      setStatus(data.status);
    } catch (err) {
      wait.remove();
      input.value = text;
      note.textContent = err.message;
      button.disabled = input.disabled = false;
    }
    if (!input.disabled) input.focus();
  }

  // initial render of the messages the server put in the page
  box.querySelectorAll("[data-md]").forEach(el => {
    if (el.classList.contains("tutor")) el.innerHTML = render(el.textContent, chat.dataset.task);
  });
  box.scrollTop = box.scrollHeight;
  setTask(chat.dataset.task);
  setStatus(document.getElementById("chat").dataset.status);
  form.addEventListener("submit", send);
  input.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) send(e); });
})();
