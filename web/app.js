const FONT_REGULAR_B64 = "__FONT_REGULAR_B64__";
const FONT_BOLD_B64 = "__FONT_BOLD_B64__";

function b64ToUint8Array(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

const FONT = {
  OpenSans: { data: b64ToUint8Array(FONT_REGULAR_B64), fallback: true, subset: true },
  OpenSansBold: { data: b64ToUint8Array(FONT_BOLD_B64), subset: true },
};

let PLUGINS;
let pdfmeCommon;
let pdfmeGenerator;
let pdfmeUi;
let pdfLib;

let currentTemplate = null;
let designer = null;
let viewer = null;
let generating = false;

function showError(el, msg) {
  el.textContent = msg;
  el.hidden = false;
}

function clearError(el) {
  el.textContent = "";
  el.hidden = true;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateTemplateUI() {
  const hasTemplate = !!currentTemplate;
  const message = document.getElementById("noTemplateMessage");
  const saveBtn = document.getElementById("saveTemplateBtn");
  const designerEl = document.getElementById("designer");
  const notice = document.getElementById("generateTemplateNotice");
  const previewSection = document.getElementById("previewSection");
  const generateBtn = document.getElementById("generateBtn");
  message.hidden = hasTemplate;
  saveBtn.disabled = !hasTemplate;
  designerEl.hidden = !hasTemplate;
  notice.hidden = hasTemplate;
  previewSection.hidden = !hasTemplate;
  generateBtn.disabled = !hasTemplate || generating;
}

function buildPreviewInput(template) {
  const input = {};
  for (const schema of template.schemas[0]) {
    input[schema.name] = schema.content ?? "";
  }
  return input;
}

function refreshTemplatePreview(template) {
  if (!template) return;
  const previewEl = document.getElementById("templatePreviewCanvas");
  try {
    if (viewer) {
      viewer.updateTemplate(structuredClone(template));
      viewer.setInputs([buildPreviewInput(template)]);
    } else {
      viewer = new pdfmeUi.Viewer({
        domContainer: previewEl,
        template: structuredClone(template),
        inputs: [buildPreviewInput(template)],
        plugins: PLUGINS,
        options: { lang: "it", font: FONT },
      });
      viewer.setInputs([buildPreviewInput(template)]);
    }
  } catch (e) {
    console.error(e);
  }
}

function validateTemplate(template) {
  try {
    pdfmeCommon.checkTemplate(template);
  } catch (e) {
    throw new Error("Template non valido: " + (e?.message ?? String(e)));
  }
  const pages = template?.schemas;
  if (!Array.isArray(pages) || pages.length !== 1) {
    throw new Error("Il template deve avere esattamente una pagina A5.");
  }
  const bp = template.basePdf;
  if (!bp || typeof bp !== "object" || Array.isArray(bp)) {
    throw new Error("Il template deve essere A5 orizzontale (210 × 148,5 mm).");
  }
  if (Math.abs(bp.width - 210) > 0.1 || Math.abs(bp.height - 148.5) > 0.1) {
    throw new Error("Il template deve essere A5 orizzontale (210 × 148,5 mm).");
  }
  const names = new Set(pages[0].map((s) => s.name));
  if (!names.has("cartella")) throw new Error("Campo mancante nel template: cartella");
  if (!names.has("bollettario")) throw new Error("Campo mancante nel template: bollettario");
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      const name = `cell_r${r}_c${c}`;
      if (!names.has(name)) throw new Error("Campo mancante nel template: " + name);
    }
  }
}

// ---------------- Card generation ----------------

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generateCard() {
  const grid = Array.from({ length: 3 }, () => Array(9).fill(null));
  for (let r = 0; r < 3; r++) {
    const columns = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    for (let i = 0; i < 5; i++) grid[r][columns[i]] = 0;
  }
  for (let c = 0; c < 9; c++) {
    let count = 0;
    for (let r = 0; r < 3; r++) if (grid[r][c] !== null) count++;
    const min = c === 0 ? 1 : c * 10;
    const max = c === 8 ? 90 : c * 10 + 9;
    const pool = [];
    for (let v = min; v <= max; v++) pool.push(v);
    shuffle(pool);
    const picked = pool.slice(0, count).sort((a, b) => a - b);
    let i = 0;
    for (let r = 0; r < 3; r++) {
      if (grid[r][c] !== null) grid[r][c] = picked[i++];
    }
  }
  const values = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] !== null) values.push(grid[r][c]);
    }
  }
  values.sort((a, b) => a - b);
  return { grid, values };
}

function generateCards(count, cardsInCarnet) {
  const seen = new Set();
  const cards = [];
  for (let i = 0; i < count; i++) {
    let card;
    let key;
    do {
      card = generateCard();
      key = card.values.join(",");
    } while (seen.has(key));
    seen.add(key);
    card.id = i + 1;
    card.carnetId = Math.floor(i / cardsInCarnet) + 1;
    cards.push(card);
  }
  return cards;
}

// ---------------- Page plan and inputs ----------------

function buildPagesPlan(count, cardsInCarnet) {
  const pagesPerCarnet = Math.ceil(cardsInCarnet / 2);
  const pages = [];
  const carnetsCount = Math.ceil(count / cardsInCarnet);
  for (let b = 0; b < carnetsCount; b++) {
    const base = b * cardsInCarnet;
    const len = Math.min(cardsInCarnet, count - base);
    for (let p = 0; p < pagesPerCarnet; p++) {
      const top = p < len ? base + p : null;
      const bottom = p + pagesPerCarnet < len ? base + p + pagesPerCarnet : null;
      if (top !== null || bottom !== null) pages.push({ top, bottom });
    }
  }
  return pages;
}

function buildInputForCard(template, card) {
  const input = {};
  for (const schema of template.schemas[0]) {
    const name = schema.name;
    if (name === "cartella" || name.startsWith("cartella_")) {
      input[name] = String(card.id).padStart(4, "0");
    } else if (name === "bollettario" || name.startsWith("bollettario_")) {
      input[name] = String(card.carnetId).padStart(4, "0");
    } else {
      const m = /^(?:matrix_)?cell_r([0-2])_c([0-8])$/.exec(name);
      if (m) {
        const value = card.grid[Number(m[1])][Number(m[2])];
        input[name] = value === null ? "" : String(value);
      } else {
        input[name] = schema.content ?? "";
      }
    }
  }
  return input;
}

async function generatePdf(template, cards, cardsInCarnet, setStatus) {
  const BATCH_PAGES = 100;
  const pages = buildPagesPlan(cards.length, cardsInCarnet);
  const outDoc = await pdfLib.PDFDocument.create();

  for (let start = 0; start < pages.length; start += BATCH_PAGES) {
    const chunk = pages.slice(start, start + BATCH_PAGES);
    const inputs = [];
    const refs = [];
    for (const slot of chunk) {
      const ref = { top: null, bottom: null };
      if (slot.top !== null) {
        ref.top = inputs.length;
        inputs.push(buildInputForCard(template, cards[slot.top]));
      }
      if (slot.bottom !== null) {
        ref.bottom = inputs.length;
        inputs.push(buildInputForCard(template, cards[slot.bottom]));
      }
      refs.push(ref);
    }

    const a5Bytes = await pdfmeGenerator.generate({
      template,
      inputs,
      plugins: PLUGINS,
      options: { font: FONT },
    });
    const srcDoc = await pdfLib.PDFDocument.load(a5Bytes);
    const embedded = await outDoc.embedPdf(srcDoc, inputs.map((_, i) => i));

    for (const ref of refs) {
      const page = outDoc.addPage([595.28, 841.89]);
      if (ref.top !== null) page.drawPage(embedded[ref.top], { x: 0, y: 420.945 });
      if (ref.bottom !== null) page.drawPage(embedded[ref.bottom], { x: 0, y: 0 });
    }

    setStatus(`Generazione ${Math.min(start + BATCH_PAGES, pages.length)} di ${pages.length} pagine A4...`);
    await new Promise((r) => setTimeout(r, 0));
  }

  return { bytes: await outDoc.save(), pageCount: pages.length };
}


function createStretchableImagePlugin(baseImagePlugin) {
  const basePropPanelSchema = baseImagePlugin.propPanel?.schema;
  return {
    ...baseImagePlugin,
    pdf: async (arg) => {
      if (arg.schema?.objectFit !== "fill") return baseImagePlugin.pdf(arg);
      const { value, schema, pdfDoc, page, pdfLib, _cache } = arg;
      if (!value) return;
      let image = _cache ? _cache.get(value) : null;
      if (!image) {
        const comma = value.indexOf(",");
        const bin = atob(value.slice(comma + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        image = value.slice(0, comma).includes("image/png")
          ? await pdfDoc.embedPng(bytes)
          : await pdfDoc.embedJpg(bytes);
        if (_cache) _cache.set(value, image);
      }
      const mmToPt = (mm) => (mm * 72) / 25.4;
      const pageHeight = page.getHeight();
      const width = mmToPt(schema.width);
      const height = mmToPt(schema.height);
      let x = mmToPt(schema.position.x);
      let y = pageHeight - mmToPt(schema.position.y) - height;
      const rotateDegrees = schema.rotate ? -schema.rotate : 0;
      if (rotateDegrees) {
        const pivotX = x + width / 2;
        const pivotY = pageHeight - mmToPt(schema.position.y) - height / 2;
        const rad = (rotateDegrees * Math.PI) / 180;
        const dx = x - pivotX;
        const dy = y - pivotY;
        x = Math.cos(rad) * dx - Math.sin(rad) * dy + pivotX;
        y = Math.sin(rad) * dx + Math.cos(rad) * dy + pivotY;
      }
      page.drawImage(image, {
        x,
        y,
        width,
        height,
        rotate: typeof pdfLib.degrees === "function" ? pdfLib.degrees(rotateDegrees) : (rotateDegrees * Math.PI) / 180,
        opacity: schema.opacity,
      });
    },
    ui: (arg) => {
      baseImagePlugin.ui(arg);
      if (arg.schema?.objectFit !== "fill") return;
      const container = arg.rootElement.lastElementChild;
      if (!container) return;
      container.style.backgroundSize = "100% 100%";
      const img = container.querySelector("img");
      if (img) {
        img.style.objectFit = "fill";
        img.style.objectPosition = "center center";
      }
    },
    propPanel: {
      ...baseImagePlugin.propPanel,
      schema: (args) => {
        const schema = basePropPanelSchema(args);
        const fit = schema.objectFit;
        if (fit?.props?.options && !fit.props.options.some((o) => o.value === "fill")) {
          fit.props.options = [
            ...fit.props.options,
            { label: "Stira (senza proporzioni)", value: "fill" },
          ];
        }
        if (schema.objectPosition) {
          schema.objectPosition.hidden =
            args.activeSchema?.objectFit === "cover" || args.activeSchema?.objectFit === "fill";
        }
        return schema;
      },
    },
  };
}

// ---------------- UI ----------------

function setupTabs() {
  const tabs = document.querySelectorAll("[data-tab]");
  const panels = document.querySelectorAll("[data-panel]");
  function activate(tabName) {
    for (const tab of tabs) {
      const active = tab.dataset.tab === tabName;
      tab.classList.toggle("active", active);
      tab.setAttribute("aria-selected", active ? "true" : "false");
    }
    for (const panel of panels) {
      panel.hidden = panel.dataset.panel !== tabName;
    }
    if (tabName === "template") {
      if (currentTemplate) setTimeout(() => initDesigner(), 0);
    } else if (designer) {
      try {
        currentTemplate = designer.getTemplate();
      } catch (e) {
        console.error(e);
      }
    }
    if (tabName === "generate" && currentTemplate) {
      setTimeout(() => refreshTemplatePreview(currentTemplate), 0);
    }
  }
  for (const tab of tabs) {
    tab.addEventListener("click", () => activate(tab.dataset.tab));
  }
  document.getElementById("gotoTemplateBtn").addEventListener("click", () => activate("template"));
}

function initDesigner() {
  if (designer || !currentTemplate) return;
  const domContainer = document.getElementById("designer");
  designer = new pdfmeUi.Designer({
    domContainer,
    template: structuredClone(currentTemplate),
    plugins: PLUGINS,
    options: { lang: "it", font: FONT },
  });
}

function setupTemplateActions() {
  const saveBtn = document.getElementById("saveTemplateBtn");
  const loadBtn = document.getElementById("loadTemplateBtn");
  const fileInput = document.getElementById("templateFile");
  const status = document.getElementById("templateStatus");
  const error = document.getElementById("templateError");

  saveBtn.addEventListener("click", () => {
    clearError(error);
    if (!currentTemplate && !designer) {
      showError(error, "Nessun template caricato.");
      return;
    }
    try {
      const template = designer ? designer.getTemplate() : currentTemplate;
      currentTemplate = structuredClone(template);
      const blob = new Blob([JSON.stringify(template, null, 2)], { type: "application/json" });
      downloadBlob(blob, "template.json");
      status.textContent = "Template salvato.";
    } catch (e) {
      showError(error, "Errore nel salvataggio del template: " + (e?.message ?? String(e)));
    }
  });

  loadBtn.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", async () => {
    clearError(error);
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      const template = JSON.parse(await file.text());
      validateTemplate(template);
      currentTemplate = structuredClone(template);
      updateTemplateUI();
      clearError(document.getElementById("generateError"));
      if (designer) designer.updateTemplate(structuredClone(template));
      else initDesigner();
      status.textContent = "Template caricato.";
    } catch (e) {
      showError(error, "Template non valido: " + (e?.message ?? String(e)));
    } finally {
      fileInput.value = "";
    }
  });
}

function setupGenerateAction() {
  const countInput = document.getElementById("cardsCount");
  const perInput = document.getElementById("cardsPerCarnet");
  const generateBtn = document.getElementById("generateBtn");
  const status = document.getElementById("generateStatus");
  const error = document.getElementById("generateError");

  generateBtn.addEventListener("click", async () => {
    if (generating) return;
    clearError(error);
    status.textContent = "";

    const count = Number(countInput.value.trim());
    const perCarnet = Number(perInput.value.trim());
    if (!Number.isInteger(count) || !Number.isInteger(perCarnet)) {
      showError(error, "I valori inseriti non sono validi.");
      return;
    }
    if (count < 1 || perCarnet < 1) {
      showError(error, "I valori inseriti devono essere maggiori di zero.");
      return;
    }
    if (count % perCarnet !== 0) {
      const last = count % perCarnet;
      const ok = confirm(
        `L'ultimo bollettario avrà solo ${last} cartelle invece che ${perCarnet}. Continuare?`
      );
      if (!ok) return;
    }

    let template;
    try {
      if (designer) {
        template = designer.getTemplate();
        currentTemplate = structuredClone(template);
      } else {
        template = currentTemplate;
      }
      if (!template) {
        throw new Error("Nessun template caricato. Carica un template dalla scheda Template.");
      }
      validateTemplate(template);
    } catch (e) {
      showError(error, e?.message ?? String(e));
      return;
    }

    generating = true;
    generateBtn.disabled = true;
    status.textContent = "Generazione cartelle...";
    try {
      await new Promise((r) => setTimeout(r, 0));
      const cards = generateCards(count, perCarnet);
      const result = await generatePdf(template, cards, perCarnet, (msg) => {
        status.textContent = msg;
      });
      const blob = new Blob([result.bytes], { type: "application/pdf" });
      downloadBlob(blob, "cartelle.pdf");
      status.textContent = `PDF generato: ${count} cartelle, ${result.pageCount} pagine A4.`;
    } catch (e) {
      console.error(e);
      showError(error, "Errore durante la generazione: " + (e?.message ?? String(e)));
      status.textContent = "";
    } finally {
      generating = false;
      generateBtn.disabled = !currentTemplate;
    }
  });
}

async function boot() {
  const bootError = document.getElementById("bootError");
  try {
    const [ui, gen, common, schemas, pdf] = await Promise.all([
      import("@pdfme/ui"),
      import("@pdfme/generator"),
      import("@pdfme/common"),
      import("@pdfme/schemas"),
      import("pdf-lib"),
    ]);
    pdfmeUi = ui;
    pdfmeGenerator = gen;
    pdfmeCommon = common;
    pdfLib = pdf;
    PLUGINS = {
      text: schemas.text,
      image: createStretchableImagePlugin(schemas.image),
      rectangle: schemas.rectangle,
      line: schemas.line,
    };
  } catch (e) {
    console.error(e);
    showError(bootError, "Impossibile caricare le librerie: serve una connessione internet.");
    return;
  }

  setupTabs();
  setupTemplateActions();
  setupGenerateAction();
  updateTemplateUI();
}

boot();
