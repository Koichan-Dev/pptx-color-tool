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

// アプリ状態（デフォルトは各セクション未選択の定義枠1個ずつ）
const state = {
  themesData: FALLBACK_THEMES_DATA,
  selectedThemeIndex: 0,
  customColors: [],
  rules: {
    bg: [
      { id: 1, fromType: "", fromHex: "#000000", toType: "", toHex: "#FFFFFF", rangeMode: "all", startPage: 1, endPage: 10 }
    ],
    text: [
      { id: 2, fromType: "", fromHex: "#FFFFFF", toType: "", toHex: "#000000", rangeMode: "all", startPage: 1, endPage: 10 }
    ],
    shape: [
      { id: 3, shapeTarget: "line", fromType: "", fromHex: "#FFFFFF", toType: "", toHex: "#000000", rangeMode: "all", startPage: 1, endPage: 10 }
    ]
  },
  nextRuleId: 4,
  pickedHex: null,
  isActualZoom: false
};

// 初期化
document.addEventListener("DOMContentLoaded", async () => {
  await loadThemes();
  initThemeSelector();
  renderPalettes();
  initColorAdderAndModal();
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
  if (!normalized) return false;
  const existing = getAvailablePaletteColors().map((c) => c.toUpperCase());
  if (!existing.includes(normalized)) {
    state.customColors.push(normalized);
    renderPalettes();
    renderAllRules();
    return true;
  }
  return false;
}

// ==========================================
// 色追加アコーディオン ＆ 画像スポイトモーダル
// ==========================================
function initColorAdderAndModal() {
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

  // モーダル要素
  const modal = document.getElementById("eyedropperModal");
  const openModalBtn = document.getElementById("openEyedropperModalBtn");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const selectNewImageBtn = document.getElementById("selectNewImageBtn");
  const toggleZoomBtn = document.getElementById("toggleZoomBtn");
  const fileInput = document.getElementById("imageFileInput");
  const modalDropZone = document.getElementById("modalDropZone");
  const scrollArea = document.getElementById("modalCanvasScrollArea");
  const canvas = document.getElementById("eyedropperCanvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const pickedSwatch = document.getElementById("pickedColorSwatch");
  const pickedHexLabel = document.getElementById("pickedColorHex");
  const addPickedBtn = document.getElementById("addPickedColorBtn");
  const addedMsg = document.getElementById("addedFeedbackMsg");

  function openModal() {
    modal.hidden = false;
  }

  function closeModal() {
    modal.hidden = true;
  }

  openModalBtn.addEventListener("click", openModal);
  closeModalBtn.addEventListener("click", closeModal);

  // 背景クリックやEscキーでモーダルを閉じる
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !modal.hidden) closeModal();
  });

  selectNewImageBtn.addEventListener("click", () => fileInput.click());
  modalDropZone.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", (e) => {
    if (e.target.files?.[0]) loadImageToCanvas(e.target.files[0]);
  });

  // ドラッグ＆ドロップ対応
  const modalBody = document.getElementById("modalBody");
  modalBody.addEventListener("dragover", (e) => {
    e.preventDefault();
    modalDropZone.classList.add("drag-over");
  });
  modalBody.addEventListener("dragleave", () => {
    modalDropZone.classList.remove("drag-over");
  });
  modalBody.addEventListener("drop", (e) => {
    e.preventDefault();
    modalDropZone.classList.remove("drag-over");
    if (e.dataTransfer.files?.[0]) {
      loadImageToCanvas(e.dataTransfer.files[0]);
    }
  });

  // Ctrl + V でスクショ貼り付け ➔ モーダルを自動で開いて表示
  document.addEventListener("paste", (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          openModal();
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

        modalDropZone.hidden = true;
        scrollArea.hidden = false;
        toggleZoomBtn.hidden = false;
        setZoomMode(false); // 最初は画面フィット表示
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  // 画面フィット / 原寸大(100%) 切り替え
  function setZoomMode(isActual) {
    state.isActualZoom = isActual;
    if (isActual) {
      canvas.classList.remove("fit-mode");
      canvas.classList.add("actual-mode");
      scrollArea.classList.add("zoom-actual");
      toggleZoomBtn.textContent = "🖼️ 画面全体に合わせる";
    } else {
      canvas.classList.remove("actual-mode");
      canvas.classList.add("fit-mode");
      scrollArea.classList.remove("zoom-actual");
      toggleZoomBtn.textContent = "🔍 原寸大(100%)表示に切替";
    }
  }

  toggleZoomBtn.addEventListener("click", () => {
    setZoomMode(!state.isActualZoom);
  });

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
    addPickedBtn.disabled = false;
    addedMsg.hidden = true;
  });

  // パレットに追加（モーダルを閉じずに連続取得可能）
  addPickedBtn.addEventListener("click", () => {
    if (state.pickedHex) {
      addCustomColorToPalette(state.pickedHex);
      addedMsg.hidden = false;
      setTimeout(() => {
        addedMsg.hidden = true;
      }, 1500);
    }
  });
}

// ==========================================
// ルール一覧の描画
// ==========================================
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

// 色選択ドロップダウン＋プレビュードット生成（ざっくり色域なし）
function createColorSelector(category, rule, side) {
  const wrap = document.createElement("div");
  wrap.className = "color-select-wrap";

  const dot = document.createElement("span");
  dot.className = "live-dot";

  const select = document.createElement("select");
  select.className = `rule-select ${side}-select`;

  const paletteColors = getAvailablePaletteColors();

  if (side === "from") {
    // プレースホルダー（未選択）
    const placeholderOpt = document.createElement("option");
    placeholderOpt.value = "";
    placeholderOpt.textContent = "-- 変更前の色を選択 --";
    select.appendChild(placeholderOpt);

    // 全体指定オプション
    const anyOpt = document.createElement("option");
    anyOpt.value = "any";
    anyOpt.textContent = category === "bg" ? "すべての背景（色を問わない）" : "すべての色（色を問わない）";
    select.appendChild(anyOpt);

    // パレット色グループ
    const palGroup = document.createElement("optgroup");
    palGroup.label = "パレットの色を指定";
    paletteColors.forEach((hex) => {
      const opt = document.createElement("option");
      opt.value = `hex:${hex.toUpperCase()}`;
      opt.textContent = hex.toUpperCase();
      palGroup.appendChild(opt);
    });
    select.appendChild(palGroup);

    // 自由色指定
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "自由色指定（ピッカー）";
    select.appendChild(customOpt);

    // 選択値の復元
    if (rule.fromType === "") {
      select.value = "";
      dot.style.backgroundColor = "transparent";
    } else if (rule.fromType === "any") {
      select.value = "any";
      dot.style.backgroundColor = "transparent";
    } else if (rule.fromType === "custom") {
      select.value = "custom";
      dot.style.backgroundColor = rule.fromHex;
    } else if (rule.fromType === "palette") {
      select.value = `hex:${rule.fromHex.toUpperCase()}`;
      if (!select.value) {
        select.value = "custom";
        rule.fromType = "custom";
      }
      dot.style.backgroundColor = rule.fromHex;
    }
  } else {
    // プレースホルダー（未選択）
    const placeholderOpt = document.createElement("option");
    placeholderOpt.value = "";
    placeholderOpt.textContent = "-- 変更後の色を選択 --";
    select.appendChild(placeholderOpt);

    // パレット色グループ
    const palGroup = document.createElement("optgroup");
    palGroup.label = "テーマ・マイパレットから選択";
    paletteColors.forEach((hex) => {
      const opt = document.createElement("option");
      opt.value = `hex:${hex.toUpperCase()}`;
      opt.textContent = hex.toUpperCase();
      palGroup.appendChild(opt);
    });
    select.appendChild(palGroup);

    // 自由色指定
    const customOpt = document.createElement("option");
    customOpt.value = "custom";
    customOpt.textContent = "自由色指定（ピッカー）";
    select.appendChild(customOpt);

    // 選択値の復元
    if (rule.toType === "") {
      select.value = "";
      dot.style.backgroundColor = "transparent";
    } else if (rule.toType === "custom") {
      select.value = "custom";
      dot.style.backgroundColor = rule.toHex;
    } else if (rule.toType === "palette") {
      select.value = `hex:${rule.toHex.toUpperCase()}`;
      if (!select.value) {
        select.value = "custom";
        rule.toType = "custom";
      }
      dot.style.backgroundColor = rule.toHex;
    }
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

// ルールの追加・変更・削除イベント
function initRuleEvents() {
  // 追加ボタン（未選択の空枠を追加）
  document.querySelectorAll(".btn-add-rule").forEach((btn) => {
    btn.addEventListener("click", () => {
      const cat = btn.dataset.category;
      const newRule = {
        id: state.nextRuleId++,
        shapeTarget: "line",
        fromType: "",
        fromHex: "#FFFFFF",
        toType: "",
        toHex: "#000000",
        rangeMode: "all",
        startPage: 1,
        endPage: 10
      };
      state.rules[cat].push(newRule);
      renderCategoryRules(cat, `${cat}RulesList`);
      generateVBA();
    });
  });

  // 各リスト内の変更イベント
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
        } else {
          rule.fromType = val; // "", "any", "custom"
        }
        renderCategoryRules(cat, listId);
      } else if (e.target.classList.contains("to-select")) {
        const val = e.target.value;
        if (val.startsWith("hex:")) {
          rule.toType = "palette";
          rule.toHex = val.replace("hex:", "");
        } else {
          rule.toType = val; // "", "custom"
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

  // 「変更前」と「変更後」の両方が選択されている有効ルールのみ抽出
  const validBgRules = state.rules.bg.filter((r) => r.fromType !== "" && r.toType !== "");
  const validTextRules = state.rules.text.filter((r) => r.fromType !== "" && r.toType !== "");
  const validShapeRules = state.rules.shape.filter((r) => r.fromType !== "" && r.toType !== "");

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
  if (validBgRules.length > 0) {
    lines.push("");
    lines.push("        ' --- Background Color Rules ---");
    validBgRules.forEach((rule) => {
      const conds = [];
      if (rule.rangeMode === "pages") {
        conds.push(`(idx >= ${rule.startPage} And idx <= ${rule.endPage})`);
      }
      if (rule.fromType !== "any") {
        const { r, g, b } = hexToRgbObj(rule.fromHex);
        conds.push(`IsColorMatch(sld.Background.Fill.ForeColor.RGB, ${r}, ${g}, ${b}, ${tolerance})`);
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
  if (validTextRules.length > 0 || validShapeRules.length > 0) {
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
  if (validTextRules.length > 0 || validShapeRules.length > 0) {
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

    const lineRules = validShapeRules.filter((r) => r.shapeTarget === "line");
    const fillRules = validShapeRules.filter((r) => r.shapeTarget === "fill");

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

    if (validTextRules.length > 0) {
      lines.push("");
      lines.push("    ' Text Font Color");
      lines.push("    If shp.HasTextFrame Then");
      lines.push("        If shp.TextFrame.HasText Then");
      lines.push("            Dim i As Long");
      lines.push("            Dim chRng As TextRange");
      lines.push("            For i = 1 To shp.TextFrame.TextRange.Characters.Count");
      lines.push("                Set chRng = shp.TextFrame.TextRange.Characters(i, 1)");
      lines.push("                curColor = chRng.Font.Color.RGB");
      validTextRules.forEach((rule, i) => {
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

    // 色判定ヘルパー関数（ピンポイントRGB判定のみ）
    lines.push("");
    lines.push(`' --- Color Matching Helper ---
Private Function IsColorMatch(rgbVal As Long, tr As Long, tg As Long, tb As Long, tol As Long) As Boolean
    Dim r As Long, g As Long, b As Long
    r = rgbVal Mod 256: g = (rgbVal \\ 256) Mod 256: b = (rgbVal \\ 65536) Mod 256
    IsColorMatch = (Abs(r - tr) <= tol And Abs(g - tg) <= tol And Abs(b - tb) <= tol)
End Function`);
  }

  document.getElementById("vbaOutput").value = lines.join("\n");
}

function buildFullRuleCondition(varName, rule, tolerance) {
  const parts = [];
  if (rule.rangeMode === "pages") {
    parts.push(`(idx >= ${rule.startPage} And idx <= ${rule.endPage})`);
  }
  if (rule.fromType !== "any") {
    const { r, g, b } = hexToRgbObj(rule.fromHex);
    parts.push(`IsColorMatch(${varName}, ${r}, ${g}, ${b}, ${tolerance})`);
  }
  return parts.length > 0 ? parts.join(" And ") : "True";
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