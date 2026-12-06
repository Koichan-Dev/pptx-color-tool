// フォールバック用テーマデータ（themes.json が読み込めない環境用）
const FALLBACK_THEMES_DATA = {
  baseColors: ["#FFFFFF", "#000000"],
  themes: [
    {
      name: "Office",
      colors: ["#868686", "#44546A", "#E7E6E6", "#4472C4", "#ED7D31", "#FFC000", "#A5A5A5", "#5B9BD5", "#70AD47"]
    }
  ]
};

// ざっくり色域プリセット定義
const COLOR_RANGES = [
  { value: "range_white", label: "白っぽい色（明るいグレー含む）", dot: "#F3F4F6" },
  { value: "range_black", label: "黒っぽい色（濃いグレー含む）", dot: "#1F2937" },
  { value: "range_yellow", label: "黄色・明るいオレンジ系", dot: "#FACC15" },
  { value: "range_cyan", label: "水色・シアン系", dot: "#38BDF8" },
  { value: "range_red", label: "赤・ピンク系", dot: "#EF4444" },
  { value: "range_green", label: "緑・黄緑系", dot: "#22C55E" }
];

// アプリ状態
const state = {
  themesData: FALLBACK_THEMES_DATA,
  selectedThemeIndex: 0,
  customColors: [],
  rules: {
    bg: [
      { id: 1, fromType: "any", fromHex: "#000000", toType: "palette", toHex: "#FFFFFF", rangeMode: "all", startPage: 1, endPage: 10 }
    ],
    text: [
      { id: 2, fromType: "range_white", fromHex: "#FFFFFF", toType: "palette", toHex: "#000000", rangeMode: "all", startPage: 1, endPage: 10 },
      { id: 3, fromType: "range_yellow", fromHex: "#FFFF00", toType: "palette", toHex: "#ED7D31", rangeMode: "all", startPage: 1, endPage: 10 }
    ],
    shape: [
      { id: 4, shapeTarget: "line", fromType: "range_white", fromHex: "#FFFFFF", toType: "palette", toHex: "#4472C4", rangeMode: "all", startPage: 1, endPage: 10 },
      { id: 5, shapeTarget: "fill", fromType: "range_black", fromHex: "#000000", toType: "palette", toHex: "#E7E6E6", rangeMode: "all", startPage: 1, endPage: 10 }
    ]
  },
  nextRuleId: 6,
  pickedHex: null
};

// 初期化
document.addEventListener("DOMContentLoaded", async () => {
  await loadThemes();
  initThemeSelector();
  renderPalettes();
  initColorAdder();
  renderAllRules();
  initRuleEvents();
  initOptionsEvents();
  initCopyEvent();
  generateVBA();
});

// themes.json の読み込み
async function loadThemes() {
  try {
    const res = await fetch("./themes.json");
    if (res.ok) {
      state.themesData = await res.json();
    }
  } catch (e) {
    console.warn("themes.json の読み込みに失敗したためフォールバックを使用します:", e);
  }
}

// テーマ選択プルダウン初期化
function initThemeSelector() {
  const select = document.getElementById("themeSelect");
  select.innerHTML = "";
  state.themesData.themes.forEach((theme, idx) => {
    const opt = document.createElement("option");
    opt.value = idx;
    opt.textContent = theme.name;
    select.appendChild(opt);
  });

  select.addEventListener("change", (e) => {
    state.selectedThemeIndex = Number(e.target.value);
    renderPalettes();
    renderAllRules();
  });
}

// 現在利用可能な全パレット色を取得
function getAvailablePaletteColors() {
  const base = state.themesData.baseColors || ["#FFFFFF", "#000000"];
  const themeColors = state.themesData.themes[state.selectedThemeIndex]?.colors || [];
  return [...base, ...themeColors, ...state.customColors];
}

// パレットチップ描画
function renderPalettes() {
  const themePaletteEl = document.getElementById("themePalette");
  themePaletteEl.innerHTML = "";

  const base = state.themesData.baseColors || ["#FFFFFF", "#000000"];
  const themeColors = state.themesData.themes[state.selectedThemeIndex]?.colors || [];
  const mainColors = [...base, ...themeColors];

  mainColors.forEach((hex) => {
    themePaletteEl.appendChild(createSwatchChip(hex, false));
  });

  const customGroup = document.getElementById("customPaletteGroup");
  const customPaletteEl = document.getElementById("customPalette");
  customPaletteEl.innerHTML = "";

  if (state.customColors.length > 0) {
    customGroup.style.display = "block";
    state.customColors.forEach((hex) => {
      customPaletteEl.appendChild(createSwatchChip(hex, true));
    });
  } else {
    customGroup.style.display = "none";
  }
}

function createSwatchChip(hex, removable) {
  const chip = document.createElement("div");
  chip.className = "swatch-chip";
  chip.title = `${hex} をクリックしてコピー`;

  const dot = document.createElement("span");
  dot.className = "swatch-dot";
  dot.style.backgroundColor = hex;

  const label = document.createElement("span");
  label.textContent = hex.toUpperCase();

  chip.appendChild(dot);
  chip.appendChild(label);

  chip.addEventListener("click", (e) => {
    if (e.target.classList.contains("swatch-remove")) return;
    navigator.clipboard?.writeText(hex.toUpperCase());
    const orig = label.textContent;
    label.textContent = "Copied!";
    setTimeout(() => (label.textContent = orig), 800);
  });

  if (removable) {
    const rm = document.createElement("span");
    rm.className = "swatch-remove";
    rm.textContent = "×";
    rm.title = "削除";
    rm.addEventListener("click", () => {
      state.customColors = state.customColors.filter((c) => c !== hex);
      renderPalettes();
      renderAllRules();
    });
    chip.appendChild(rm);
  }

  return chip;
}

function addCustomColorToPalette(hex) {
  const normalized = normalizeHex(hex);
  if (!normalized) return;
  const existing = getAvailablePaletteColors().map((c) => c.toUpperCase());
  if (!existing.includes(normalized)) {
    state.customColors.push(normalized);
    renderPalettes();
    renderAllRules();
  }
}

// 色追加アコーディオン＆ピッカー＆スポイト初期化
function initColorAdder() {
  const toggleBtn = document.getElementById("toggleColorAdderBtn");
  const panel = document.getElementById("colorAdderPanel");
  const toggleIcon = document.getElementById("toggleIcon");

  toggleBtn.addEventListener("click", () => {
    const isHidden = panel.hidden;
    panel.hidden = !isHidden;
    toggleBtn.setAttribute("aria-expanded", String(isHidden));
    toggleIcon.textContent = isHidden ? "－" : "＋";
  });

  // カラーピッカーとHEX入力の連動
  const picker = document.getElementById("customColorPicker");
  const hexInput = document.getElementById("customHexInput");
  const addPickerBtn = document.getElementById("addPickerColorBtn");

  picker.addEventListener("input", (e) => {
    hexInput.value = e.target.value.toUpperCase();
  });

  hexInput.addEventListener("input", (e) => {
    const norm = normalizeHex(e.target.value);
    if (norm) picker.value = norm;
  });

  addPickerBtn.addEventListener("click", () => {
    const norm = normalizeHex(hexInput.value) || picker.value.toUpperCase();
    addCustomColorToPalette(norm);
  });

  // 画像スポイト（ファイル選択・ドロップ・Ctrl+V）
  const dropZone = document.getElementById("dropZone");
  const fileInput = document.getElementById("imageFileInput");
  const canvasWrapper = document.getElementById("canvasWrapper");
  const canvas = document.getElementById("eyedropperCanvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const dropPrompt = document.getElementById("dropZonePrompt");
  const clearImgBtn = document.getElementById("clearImageBtn");
  const pickedBar = document.getElementById("pickedResultBar");
  const pickedSwatch = document.getElementById("pickedColorSwatch");
  const pickedHexLabel = document.getElementById("pickedColorHex");
  const addPickedBtn = document.getElementById("addPickedColorBtn");

  dropZone.addEventListener("click", (e) => {
    if (e.target === canvas || e.target === clearImgBtn) return;
    fileInput.click();
  });

  fileInput.addEventListener("change", (e) => {
    if (e.target.files?.[0]) loadImageToCanvas(e.target.files[0]);
  });

  dropZone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-over");
  });

  dropZone.addEventListener("dragleave", () => {
    dropZone.classList.remove("drag-over");
  });

  dropZone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-over");
    if (e.dataTransfer.files?.[0]) {
      loadImageToCanvas(e.dataTransfer.files[0]);
    }
  });

  // Ctrl + V 貼り付け対応（アコーディオンが開いている時、または画像ペースト時に自動展開）
  document.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          if (panel.hidden) {
            panel.hidden = false;
            toggleBtn.setAttribute("aria-expanded", "true");
            toggleIcon.textContent = "－";
          }
          loadImageToCanvas(file);
        }
        break;
      }
    }
  });

  function loadImageToCanvas(file) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        canvas.width = img.width;
        canvas.height = img.height;
        ctx.drawImage(img, 0, 0);
        dropPrompt.hidden = true;
        canvasWrapper.hidden = false;
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // Canvasクリックで色取得
  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const x = Math.floor((e.clientX - rect.left) * scaleX);
    const y = Math.floor((e.clientY - rect.top) * scaleY);
    const pixel = ctx.getImageData(x, y, 1, 1).data;
    const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);

    state.pickedHex = hex;
    pickedSwatch.style.backgroundColor = hex;
    pickedHexLabel.textContent = hex;
    pickedBar.hidden = false;
  });

  clearImgBtn.addEventListener("click", () => {
    fileInput.value = "";
    canvasWrapper.hidden = true;
    dropPrompt.hidden = false;
    pickedBar.hidden = true;
    state.pickedHex = null;
  });

  addPickedBtn.addEventListener("click", () => {
    if (state.pickedHex) {
      addCustomColorToPalette(state.pickedHex);
    }
  });
}

// ルール一覧の描画
function renderAllRules() {
  renderCategoryRules("bg", "bgRulesList");
  renderCategoryRules("text", "textRulesList");
  renderCategoryRules("shape", "shapeRulesList");
  generateVBA();
}

function renderCategoryRules(category, containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  const rules = state.rules[category];

  rules.forEach((rule, index) => {
    const row = document.createElement("div");
    row.className = "rule-row";
    row.dataset.category = category;
    row.dataset.id = rule.id;

    // 番号ラベル
    const idxSpan = document.createElement("span");
    idxSpan.className = "rule-index";
    idxSpan.textContent = `色変更${index + 1}`;
    row.appendChild(idxSpan);

    // 図形の場合は「枠線 / 塗りつぶし」選択
    if (category === "shape") {
      const targetSel = document.createElement("select");
      targetSel.className = "rule-select shape-target-select";
      targetSel.innerHTML = `
        <option value="line" ${rule.shapeTarget === "line" ? "selected" : ""}>枠線</option>
        <option value="fill" ${rule.shapeTarget === "fill" ? "selected" : ""}>塗りつぶし</option>
      `;
      row.appendChild(targetSel);
    }

    // 変更前の色
    row.appendChild(createColorSelector(category, rule, "from"));

    // 矢印
    const arrow = document.createElement("span");
    arrow.className = "arrow-text";
    arrow.textContent = "→";
    row.appendChild(arrow);

    // 変更後の色
    row.appendChild(createColorSelector(category, rule, "to"));

    // ページ範囲指定
    const rangeGroup = document.createElement("div");
    rangeGroup.className = "range-group";
    const radioName = `range_${category}_${rule.id}`;
    rangeGroup.innerHTML = `
      <label class="range-radio-label">
        <input type="radio" name="${radioName}" value="all" ${rule.rangeMode === "all" ? "checked" : ""}>
        <span>すべて</span>
      </label>
      <label class="range-radio-label">
        <input type="radio" name="${radioName}" value="pages" ${rule.rangeMode === "pages" ? "checked" : ""}>
        <input type="number" class="page-num-input start-page" min="1" value="${rule.startPage}" ${rule.rangeMode === "all" ? "disabled" : ""}>
        <span>〜</span>
        <input type="number" class="page-num-input end-page" min="1" value="${rule.endPage}" ${rule.rangeMode === "all" ? "disabled" : ""}>
        <span>P</span>
      </label>
    `;
    row.appendChild(rangeGroup);

    // 削除ボタン
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-delete-rule";
    delBtn.title = "このルールを削除";
    delBtn.textContent = "×";
    row.appendChild(delBtn);

    container.appendChild(row);
  });
}

// 色選択ドロップダウン＋プレビュードット生成
function createColorSelector(category, rule, side) {
  const wrap = document.createElement("div");
  wrap.className = "color-select-wrap";

  const dot = document.createElement("span");
  dot.className = "live-dot";

  const select = document.createElement("select");
  select.className = `rule-select ${side}-select`;

  const paletteColors = getAvailablePaletteColors();

  if (side === "from") {
    // 元の色用の選択肢
    const specialGroup = document.createElement("optgroup");
    specialGroup.label = "ざっくり判定・全体";

    if (category === "bg" || category === "shape") {
      const optAny = document.createElement("option");
      optAny.value = "any";
      optAny.textContent = category === "bg" ? "すべての背景（色を問わない）" : "すべての色（色を問わない）";
      specialGroup.appendChild(optAny);
    }

    COLOR_RANGES.forEach((r) => {
      const opt = document.createElement("option");
      opt.value = r.value;
      opt.textContent = r.label;
      specialGroup.appendChild(opt);
    });
    select.appendChild(specialGroup);

    const palGroup = document.createElement("optgroup");
    palGroup.label = "パレットの色を指定";
    paletteColors.forEach((hex) => {
      const opt = document.createElement("option");
      opt.value = `hex:${hex.toUpperCase()}`;
      opt.textContent = hex.toUpperCase();
      palGroup.appendChild(opt);
    });
    select.appendChild(palGroup);

    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "自由色指定（ピッカー）";
    select.appendChild(customOpt);

    // 現在の選択値を復元
    if (rule.fromType === "custom") {
      select.value = "custom";
    } else if (rule.fromType === "palette") {
      select.value = `hex:${rule.fromHex.toUpperCase()}`;
      if (!select.value) select.value = "custom";
    } else {
      select.value = rule.fromType;
    }

    dot.style.backgroundColor = getFromPreviewColor(rule);
  } else {
    // 変更後の色用の選択肢
    const palGroup = document.createElement("optgroup");
    palGroup.label = "テーマ・マイパレットから選択";
    paletteColors.forEach((hex) => {
      const opt = document.createElement("option");
      opt.value = `hex:${hex.toUpperCase()}`;
      opt.textContent = hex.toUpperCase();
      palGroup.appendChild(opt);
    });
    select.appendChild(palGroup);

    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "自由色指定（ピッカー）";
    select.appendChild(customOpt);

    if (rule.toType === "custom") {
      select.value = "custom";
    } else {
      select.value = `hex:${rule.toHex.toUpperCase()}`;
      if (!select.value) select.value = "custom";
    }

    dot.style.backgroundColor = rule.toHex;
  }

  wrap.appendChild(dot);
  wrap.appendChild(select);

  // 自由色指定が選ばれている場合はカラーピッカーを横に添える
  const isCustom = (side === "from" && rule.fromType === "custom") || (side === "to" && rule.toType === "custom");
  if (isCustom) {
    const picker = document.createElement("input");
    picker.type = "color";
    picker.className = `inline-picker ${side}-picker`;
    picker.value = side === "from" ? rule.fromHex : rule.toHex;
    wrap.appendChild(picker);
  }

  return wrap;
}

function getFromPreviewColor(rule) {
  if (rule.fromType === "any") return "transparent";
  if (rule.fromType === "palette" || rule.fromType === "custom") return rule.fromHex;
  const found = COLOR_RANGES.find((r) => r.value === rule.fromType);
  return found ? found.dot : "#FFFFFF";
}

// ルールの追加・変更・削除イベント
function initRuleEvents() {
  // 追加ボタン
  document.querySelectorAll(".btn-add-rule").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = btn.dataset.category;
      const newRule = {
        id: state.nextRuleId++,
        shapeTarget: "line",
        fromType: cat === "bg" ? "any" : "range_white",
        fromHex: "#FFFFFF",
        toType: "palette",
        toHex: cat === "bg" ? "#FFFFFF" : "#000000",
        rangeMode: "all",
        startPage: 1,
        endPage: 10
      };
      state.rules[cat].push(newRule);
      renderCategoryRules(cat, `${cat}RulesList`);
      generateVBA();
    });
  });

  // 各リスト内の変更イベント（イベントデリゲーション）
  ["bgRulesList", "textRulesList", "shapeRulesList"].forEach((listId) => {
    const listEl = document.getElementById(listId);

    listEl.addEventListener("change", (e) => {
      const row = e.target.closest(".rule-row");
      if (!row) return;
      const cat = row.dataset.category;
      const id = Number(row.dataset.id);
      const rule = state.rules[cat].find((r) => r.id === id);
      if (!rule) return;

      if (e.target.classList.contains("shape-target-select")) {
        rule.shapeTarget = e.target.value;
      } else if (e.target.classList.contains("from-select")) {
        const val = e.target.value;
        if (val.startsWith("hex:")) {
          rule.fromType = "palette";
          rule.fromHex = val.replace("hex:", "");
        } else if (val === "custom") {
          rule.fromType = "custom";
        } else {
          rule.fromType = val;
        }
        renderCategoryRules(cat, listId);
      } else if (e.target.classList.contains("to-select")) {
        const val = e.target.value;
        if (val.startsWith("hex:")) {
          rule.toType = "palette";
          rule.toHex = val.replace("hex:", "");
        } else {
          rule.toType = "custom";
        }
        renderCategoryRules(cat, listId);
      } else if (e.target.type === "radio") {
        rule.rangeMode = e.target.value;
        renderCategoryRules(cat, listId);
      } else if (e.target.classList.contains("start-page")) {
        rule.startPage = Math.max(1, Number(e.target.value) || 1);
      } else if (e.target.classList.contains("end-page")) {
        rule.endPage = Math.max(1, Number(e.target.value) || 1);
      }

      generateVBA();
    });

    listEl.addEventListener("input", (e) => {
      const row = e.target.closest(".rule-row");
      if (!row) return;
      const cat = row.dataset.category;
      const id = Number(row.dataset.id);
      const rule = state.rules[cat].find((r) => r.id === id);
      if (!rule) return;

      if (e.target.classList.contains("from-picker")) {
        rule.fromHex = e.target.value.toUpperCase();
        row.querySelector(".from-select").previousElementSibling.style.backgroundColor = rule.fromHex;
        generateVBA();
      } else if (e.target.classList.contains("to-picker")) {
        rule.toHex = e.target.value.toUpperCase();
        row.querySelector(".to-select").previousElementSibling.style.backgroundColor = rule.toHex;
        generateVBA();
      }
    });

    listEl.addEventListener("click", (e) => {
      if (e.target.classList.contains("btn-delete-rule")) {
        const row = e.target.closest(".rule-row");
        const cat = row.dataset.category;
        const id = Number(row.dataset.id);
        state.rules[cat] = state.rules[cat].filter((r) => r.id !== id);
        renderCategoryRules(cat, listId);
        generateVBA();
      }
    });
  });
}

function initOptionsEvents() {
  ["optIncludeGroupTable", "optRemoveAnimation", "optTolerance"].forEach((id) => {
    document.getElementById(id).addEventListener("change", generateVBA);
  });
}

// コピーボタン＆ガイドリンク表示
function initCopyEvent() {
  const copyBtn = document.getElementById("copyCodeBtn");
  const vbaTextarea = document.getElementById("vbaOutput");
  const guideBox = document.getElementById("guideLinkBox");

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(vbaTextarea.value);
    } catch {
      vbaTextarea.select();
      document.execCommand("copy");
    }

    copyBtn.textContent = "✅ コピーしました！";
    copyBtn.classList.add("copied");
    guideBox.hidden = false;

    setTimeout(() => {
      copyBtn.textContent = "📋 コードをコピーする";
      copyBtn.classList.remove("copied");
    }, 3000);
  });
}

// ==========================================
// VBAコード生成エンジン（文字化け防止のためASCIIのみ）
// ==========================================
function generateVBA() {
  const includeGroupTable = document.getElementById("optIncludeGroupTable").checked;
  const removeAnimation = document.getElementById("optRemoveAnimation").checked;
  const tolerance = Number(document.getElementById("optTolerance").value);

  const lines = [];
  lines.push("Option Explicit");
  lines.push("");
  lines.push("Sub ConvertPowerPointColors()");
  lines.push("    Dim sld As Slide");
  lines.push("    Dim shp As Shape");
  lines.push("    Dim idx As Long");
  lines.push("    On Error Resume Next");
  lines.push("");
  lines.push("    For Each sld In ActivePresentation.Slides");
  lines.push("        idx = sld.SlideIndex");

  // 1. 背景色ルール
  if (state.rules.bg.length > 0) {
    lines.push("");
    lines.push("        ' --- Background Color Rules ---");
    state.rules.bg.forEach((rule) => {
      const conds = [];
      if (rule.rangeMode === "pages") {
        conds.push(`(idx >= ${rule.startPage} And idx <= ${rule.endPage})`);
      }
      if (rule.fromType !== "any") {
        conds.push(buildColorCondition("sld.Background.Fill.ForeColor.RGB", rule, tolerance));
      }
      const vbaRgb = hexToVbaRgb(rule.toHex);

      if (conds.length > 0) {
        lines.push(`        If ${conds.join(" And ")} Then`);
        lines.push("            sld.FollowMasterBackground = msoFalse");
        lines.push("            sld.Background.Fill.Solid");
        lines.push(`            sld.Background.Fill.ForeColor.RGB = ${vbaRgb}`);
        lines.push("        End If");
      } else {
        lines.push("        sld.FollowMasterBackground = msoFalse");
        lines.push("        sld.Background.Fill.Solid");
        lines.push(`        sld.Background.Fill.ForeColor.RGB = ${vbaRgb}`);
      }
    });
  }

  // 2. アニメーション解除
  if (removeAnimation) {
    lines.push("");
    lines.push("        ' --- Remove Animations ---");
    lines.push("        Dim seqIdx As Long");
    lines.push("        For seqIdx = sld.TimeLine.MainSequence.Count To 1 Step -1");
    lines.push("            sld.TimeLine.MainSequence(seqIdx).Delete");
    lines.push("        Next seqIdx");
  }

  // 3. 図形・文字ルール呼び出し
  if (state.rules.text.length > 0 || state.rules.shape.length > 0) {
    lines.push("");
    lines.push("        ' --- Shapes & Text Rules ---");
    lines.push("        For Each shp In sld.Shapes");
    lines.push("            ProcessShape shp, idx");
    lines.push("        Next shp");
  }

  lines.push("    Next sld");
  lines.push("");
  lines.push('    MsgBox "Color conversion complete!", vbInformation');
  lines.push("End Sub");

  // ProcessShape サブルーチン生成
  if (state.rules.text.length > 0 || state.rules.shape.length > 0) {
    lines.push("");
    lines.push("Private Sub ProcessShape(shp As Shape, idx As Long)");
    lines.push("    On Error Resume Next");

    if (includeGroupTable) {
      lines.push("    Dim subShp As Shape");
      lines.push("    If shp.Type = msoGroup Then");
      lines.push("        For Each subShp In shp.GroupItems");
      lines.push("            ProcessShape subShp, idx");
      lines.push("        Next subShp");
      lines.push("        Exit Sub");
      lines.push("    End If");
      lines.push("");
      lines.push("    If shp.HasTable Then");
      lines.push("        Dim r As Long, c As Long");
      lines.push("        For r = 1 To shp.Table.Rows.Count");
      lines.push("            For c = 1 To shp.Table.Columns.Count");
      lines.push("                ProcessSingleShape shp.Table.Cell(r, c).Shape, idx");
      lines.push("            Next c");
      lines.push("        Next r");
      lines.push("        Exit Sub");
      lines.push("    End If");
      lines.push("");
    }

    lines.push("    ProcessSingleShape shp, idx");
    lines.push("End Sub");

    // ProcessSingleShape サブルーチン生成
    lines.push("");
    lines.push("Private Sub ProcessSingleShape(shp As Shape, idx As Long)");
    lines.push("    On Error Resume Next");
    lines.push("    Dim curColor As Long");

    // 図形（枠線・塗りつぶし）ルール
    const lineRules = state.rules.shape.filter((r) => r.shapeTarget === "line");
    const fillRules = state.rules.shape.filter((r) => r.shapeTarget === "fill");

    if (lineRules.length > 0) {
      lines.push("");
      lines.push("    ' Shape Line Color");
      lines.push("    If shp.Line.Visible = msoTrue Then");
      lines.push("        curColor = shp.Line.ForeColor.RGB");
      lineRules.forEach((rule, i) => {
        const kw = i === 0 ? "If" : "ElseIf";
        const cond = buildFullRuleCondition("curColor", rule, tolerance);
        lines.push(`        ${kw} ${cond} Then`);
        lines.push(`            shp.Line.ForeColor.RGB = ${hexToVbaRgb(rule.toHex)}`);
      });
      lines.push("        End If");
      lines.push("    End If");
    }

    if (fillRules.length > 0) {
      lines.push("");
      lines.push("    ' Shape Fill Color");
      lines.push("    If shp.Fill.Visible = msoTrue Then");
      lines.push("        curColor = shp.Fill.ForeColor.RGB");
      fillRules.forEach((rule, i) => {
        const kw = i === 0 ? "If" : "ElseIf";
        const cond = buildFullRuleCondition("curColor", rule, tolerance);
        lines.push(`        ${kw} ${cond} Then`);
        lines.push(`            shp.Fill.ForeColor.RGB = ${hexToVbaRgb(rule.toHex)}`);
      });
      lines.push("        End If");
      lines.push("    End If");
    }

    // 文字色ルール
    if (state.rules.text.length > 0) {
      lines.push("");
      lines.push("    ' Text Font Color");
      lines.push("    If shp.HasTextFrame Then");
      lines.push("        If shp.TextFrame.HasText Then");
      lines.push("            Dim i As Long");
      lines.push("            Dim chRng As TextRange");
      lines.push("            For i = 1 To shp.TextFrame.TextRange.Characters.Count");
      lines.push("                Set chRng = shp.TextFrame.TextRange.Characters(i, 1)");
      lines.push("                curColor = chRng.Font.Color.RGB");
      state.rules.text.forEach((rule, i) => {
        const kw = i === 0 ? "If" : "ElseIf";
        const cond = buildFullRuleCondition("curColor", rule, tolerance);
        lines.push(`                ${kw} ${cond} Then`);
        lines.push(`                    chRng.Font.Color.RGB = ${hexToVbaRgb(rule.toHex)}`);
      });
      lines.push("                End If");
      lines.push("            Next i");
      lines.push("        End If");
      lines.push("    End If");
    }

    lines.push("End Sub");

    // 色判定ヘルパー関数群を末尾に出力
    lines.push("");
    lines.push(getVbaColorHelperFunctions());
  }

  document.getElementById("vbaOutput").value = lines.join("\n");
}

function buildFullRuleCondition(varName, rule, tolerance) {
  const parts = [];
  if (rule.rangeMode === "pages") {
    parts.push(`(idx >= ${rule.startPage} And idx <= ${rule.endPage})`);
  }
  if (rule.fromType !== "any") {
    parts.push(buildColorCondition(varName, rule, tolerance));
  }
  return parts.length > 0 ? parts.join(" And ") : "True";
}

function buildColorCondition(varName, rule, tolerance) {
  switch (rule.fromType) {
    case "range_white":
      return `IsWhiteLike(${varName})`;
    case "range_black":
      return `IsBlackLike(${varName})`;
    case "range_yellow":
      return `IsYellowLike(${varName})`;
    case "range_cyan":
      return `IsCyanLike(${varName})`;
    case "range_red":
      return `IsRedLike(${varName})`;
    case "range_green":
      return `IsGreenLike(${varName})`;
    default: {
      const { r, g, b } = hexToRgbObj(rule.fromHex);
      return `IsColorMatch(${varName}, ${r}, ${g}, ${b}, ${tolerance})`;
    }
  }
}

function getVbaColorHelperFunctions() {
  return `' --- Color Matching Helpers ---
Private Function IsWhiteLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsWhiteLike = (r >= 200 And g >= 200 And b >= 200)
End Function

Private Function IsBlackLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsBlackLike = (r <= 60 And g <= 60 And b <= 60)
End Function

Private Function IsYellowLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsYellowLike = (r >= 180 And g >= 150 And b <= 120)
End Function

Private Function IsCyanLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsCyanLike = (r <= 120 And g >= 160 And b >= 180)
End Function

Private Function IsRedLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsRedLike = (r >= 170 And g <= 100 And b <= 100)
End Function

Private Function IsGreenLike(rgbVal As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsGreenLike = (r <= 120 And g >= 150 And b <= 120)
End Function

Private Function IsColorMatch(rgbVal As Long, tr As Long, tg As Long, tb As Long, tol As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsColorMatch = (Abs(r - tr) <= tol And Abs(g - tg) <= tol And Abs(b - tb) <= tol)
End Function`;
}

// ユーティリティ関数
function normalizeHex(input) {
  if (!input) return null;
  let s = input.trim();
  if (!s.startsWith("#")) s = "#" + s;
  if (/^#[0-9A-Fa-f]{6}$/.test(s)) return s.toUpperCase();
  return null;
}

function hexToRgbObj(hex) {
  const clean = hex.replace("#", "");
  return {
    r: parseInt(clean.substring(0, 2), 16),
    g: parseInt(clean.substring(2, 4), 16),
    b: parseInt(clean.substring(4, 6), 16)
  };
}

function hexToVbaRgb(hex) {
  const { r, g, b } = hexToRgbObj(hex);
  return `RGB(${r}, ${g}, ${b})`;
}

function rgbToHex(r, g, b) {
  const toHex = (n) => n.toString(16).padStart(2, "0").toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}