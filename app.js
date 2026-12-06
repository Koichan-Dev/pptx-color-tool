// フォールバック用テーマデータ（themes.json が読み込めない環境用）
const FALLBACK_THEMES_DATA = {
  baseColors: ["#FFFFFF", "#000000"],
  themes: [
    {
      name: "Office",
      colors: ["#F0F1F2", "#C00000", "#FF0000", "#FFC000", "#FFFF00", "#92D050", "#00B050", "#00B0F0", "#0070C0","#002060","#7030A0","#E9EBED"]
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
  isActualZoom: false,
  activePopoverTarget: null // { category, ruleId, side, triggerBtn }
};

// 初期化
document.addEventListener("DOMContentLoaded", async () => {
  await loadThemes();
  initThemeSelector();
  renderPalettes();
  initColorAdderAndModal();
  initPalettePopover();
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

// ==========================================
// ECMA-376 (OpenXML) 準拠 HSL輝度変換＆5段階濃淡生成
// ==========================================
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }
  return { h, s, l };
}

function hslToRgb(h, s, l) {
  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  return {
    r: Math.round(r * 255),
    g: Math.round(g * 255),
    b: Math.round(b * 255)
  };
}

/**
 * ECMA-376仕様に基づき、1つの基本色から5段階の濃淡バリエーションを生成する
 * mode: "tint" -> L' = L + (1.0 - L) * t
 * mode: "shade" -> L' = L * (1.0 - t)
 */
function generateFiveShadesForColor(baseHex) {
  const { r, g, b } = hexToRgbObj(baseHex);
  const { h, s, l } = rgbToHsl(r, g, b);

  let steps;
  if (l >= 0.999) {
    // 真っ白 (#FFFFFF): 暗くする5段階
    steps = [
      { mode: "shade", t: 0.05, label: "黒 +5%" },
      { mode: "shade", t: 0.15, label: "黒 +15%" },
      { mode: "shade", t: 0.25, label: "黒 +25%" },
      { mode: "shade", t: 0.35, label: "黒 +35%" },
      { mode: "shade", t: 0.50, label: "黒 +50%" }
    ];
  } else if (l <= 0.001) {
    // 真っ黒 (#000000): 明るくする5段階
    steps = [
      { mode: "tint", t: 0.50, label: "白 +50%" },
      { mode: "tint", t: 0.35, label: "白 +35%" },
      { mode: "tint", t: 0.25, label: "白 +25%" },
      { mode: "tint", t: 0.15, label: "白 +15%" },
      { mode: "tint", t: 0.05, label: "白 +5%" }
    ];
  } else {
    // 通常テーマ色: 明るく3段階 ＋ 暗く2段階
    steps = [
      { mode: "tint", t: 0.80, label: "白 +80%" },
      { mode: "tint", t: 0.60, label: "白 +60%" },
      { mode: "tint", t: 0.40, label: "白 +40%" },
      { mode: "shade", t: 0.25, label: "黒 +25%" },
      { mode: "shade", t: 0.50, label: "黒 +50%" }
    ];
  }

  return steps.map((step) => {
    const newL =
      step.mode === "tint"
        ? l + (1.0 - l) * step.t
        : l * (1.0 - step.t);
    const clampedL = Math.max(0, Math.min(1, newL));
    const rgb = hslToRgb(h, s, clampedL);
    return {
      hex: rgbToHex(rgb.r, rgb.g, rgb.b),
      label: step.label
    };
  });
}

// 現在のテーマの基本11色を取得
function getCurrentBaseThemeColors() {
  const base = state.themesData.baseColors || ["#FFFFFF", "#000000"];
  const themeColors = state.themesData.themes[state.selectedThemeIndex]?.colors || [];
  return [...base, ...themeColors].map((c) => c.toUpperCase());
}

/**
 * PowerPoint本家風 6行マトリクスDOMを生成する共通ビルダー
 * options: { selectedHex, onHover(hex, desc), onSelect(hex) }
 */
function buildPowerPointMatrixElement(options) {
  const wrap = document.createElement("div");
  wrap.className = "ppt-matrix-wrap";

  const baseColors = getCurrentBaseThemeColors();
  const baseRow = document.createElement("div");
  baseRow.className = "ppt-base-row";
  baseRow.style.gridTemplateColumns = `repeat(${baseColors.length}, 22px)`;

  const shadesGrid = document.createElement("div");
  shadesGrid.className = "ppt-shades-grid";
  shadesGrid.style.gridTemplateColumns = `repeat(${baseColors.length}, 22px)`;

  baseColors.forEach((hex) => {
    // 1行目: 基本色セル
    const baseCell = document.createElement("button");
    baseCell.type = "button";
    baseCell.className = "ppt-cell";
    baseCell.style.backgroundColor = hex;
    baseCell.title = `${hex} (基本色)`;
    if (options.selectedHex && options.selectedHex.toUpperCase() === hex) {
      baseCell.classList.add("is-selected");
    }

    baseCell.addEventListener("mouseenter", () => {
      options.onHover?.(hex, `${hex} (基本色)`);
    });
    baseCell.addEventListener("click", () => {
      options.onSelect?.(hex);
    });
    baseRow.appendChild(baseCell);

    // 2〜6行目: 5段階濃淡カラム
    const col = document.createElement("div");
    col.className = "ppt-shade-col";
    const shades = generateFiveShadesForColor(hex);

    shades.forEach((shade) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "ppt-cell";
      cell.style.backgroundColor = shade.hex;
      cell.title = `${shade.hex} (${shade.label})`;
      if (options.selectedHex && options.selectedHex.toUpperCase() === shade.hex) {
        cell.classList.add("is-selected");
      }

      cell.addEventListener("mouseenter", () => {
        options.onHover?.(shade.hex, `${shade.hex} (${shade.label})`);
      });
      cell.addEventListener("click", () => {
        options.onSelect?.(shade.hex);
      });
      col.appendChild(cell);
    });

    shadesGrid.appendChild(col);
  });

  wrap.appendChild(baseRow);
  wrap.appendChild(shadesGrid);
  return wrap;
}

// ==========================================
// STEP 1: テーマ選択＆パレット描画
// ==========================================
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
    closePalettePopover();
  });
}

function renderPalettes() {
  const matrixContainer = document.getElementById("themeMatrixContainer");
  const hoverInfoEl = document.getElementById("step1HoverInfo");
  matrixContainer.innerHTML = "";

  const matrixEl = buildPowerPointMatrixElement({
    selectedHex: null,
    onHover: (hex, desc) => {
      hoverInfoEl.textContent = desc;
    },
    onSelect: (hex) => {
      navigator.clipboard?.writeText(hex);
      hoverInfoEl.textContent = `${hex} をコピーしました！`;
    }
  });
  matrixContainer.appendChild(matrixEl);

  // マイパレット描画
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
    });
    chip.appendChild(rm);
  }

  return chip;
}

function addCustomColorToPalette(hex) {
  const normalized = normalizeHex(hex);
  if (!normalized) return false;
  const existing = state.customColors.map((c) => c.toUpperCase());
  if (!existing.includes(normalized)) {
    state.customColors.push(normalized);
    renderPalettes();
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
    closePalettePopover();
    modal.hidden = false;
  }

  function closeModal() {
    modal.hidden = true;
  }

  openModalBtn.addEventListener("click", openModal);
  closeModalBtn.addEventListener("click", closeModal);

  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!modal.hidden) closeModal();
      closePalettePopover();
    }
  });

  selectNewImageBtn.addEventListener("click", () => fileInput.click());
  modalDropZone.addEventListener("click", () => fileInput.click());

  fileInput.addEventListener("change", (e) => {
    if (e.target.files?.[0]) loadImageToCanvas(e.target.files[0]);
  });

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
        setZoomMode(false);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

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
// PowerPoint本家風 ミニパレット・ポップアップ制御
// ==========================================
function initPalettePopover() {
  const popover = document.getElementById("floatingPalettePopover");
  const customPickerBtn = document.getElementById("popoverCustomPickerBtn");
  const anyColorBtn = document.getElementById("popoverAnyColorBtn");

  // ポップアップ外クリックで閉じる
  document.addEventListener("click", (e) => {
    if (popover.hidden) return;
    if (popover.contains(e.target)) return;
    if (e.target.closest(".btn-color-trigger")) return;
    closePalettePopover();
  });

  // スクロール時に位置ズレを防ぐため閉じる
  window.addEventListener("resize", closePalettePopover);

  // 「自由色指定（カラーピッカー）」クリック時
  customPickerBtn.addEventListener("click", () => {
    const target = state.activePopoverTarget;
    if (!target) return;
    const rule = state.rules[target.category].find((r) => r.id === target.ruleId);
    if (!rule) return;

    if (target.side === "from") {
      rule.fromType = "custom";
    } else {
      rule.toType = "custom";
    }

    closePalettePopover();
    renderCategoryRules(target.category, `${target.category}RulesList`);
    generateVBA();

    // 再描画された行のカラーピッカーを自動的に開く
    const row = document.querySelector(`.rule-row[data-category="${target.category}"][data-id="${target.ruleId}"]`);
    const picker = row?.querySelector(`.${target.side}-picker`);
    if (picker) {
      setTimeout(() => picker.click(), 30);
    }
  });

  // 「すべての色（色を問わない）」クリック時（変更前のみ）
  anyColorBtn.addEventListener("click", () => {
    const target = state.activePopoverTarget;
    if (!target || target.side !== "from") return;
    const rule = state.rules[target.category].find((r) => r.id === target.ruleId);
    if (!rule) return;

    rule.fromType = "any";
    closePalettePopover();
    renderCategoryRules(target.category, `${target.category}RulesList`);
    generateVBA();
  });
}

function openPalettePopover(category, ruleId, side, triggerBtn) {
  const popover = document.getElementById("floatingPalettePopover");

  // 同じボタンを再クリックした場合はトグルで閉じる
  if (
    !popover.hidden &&
    state.activePopoverTarget &&
    state.activePopoverTarget.category === category &&
    state.activePopoverTarget.ruleId === ruleId &&
    state.activePopoverTarget.side === side
  ) {
    closePalettePopover();
    return;
  }

  // 他の開いていたボタンのハイライト解除
  document.querySelectorAll(".btn-color-trigger.is-open").forEach((b) => b.classList.remove("is-open"));
  triggerBtn.classList.add("is-open");

  state.activePopoverTarget = { category, ruleId, side, triggerBtn };

  const rule = state.rules[category].find((r) => r.id === ruleId);
  const currentHex =
    side === "from"
      ? rule.fromType === "palette" || rule.fromType === "custom"
        ? rule.fromHex
        : null
      : rule.toType === "palette" || rule.toType === "custom"
      ? rule.toHex
      : null;

  // ステータスバー初期化
  const hoverDot = document.getElementById("popoverHoverDot");
  const hoverText = document.getElementById("popoverHoverText");
  hoverDot.style.backgroundColor = currentHex || "transparent";
  hoverText.textContent = currentHex ? `現在選択中: ${currentHex}` : "色を選択してください";

  // テーマ色6行マトリクス描画
  const matrixWrap = document.getElementById("popoverThemeMatrix");
  matrixWrap.innerHTML = "";
  const matrixEl = buildPowerPointMatrixElement({
    selectedHex: currentHex,
    onHover: (hex, desc) => {
      hoverDot.style.backgroundColor = hex;
      hoverText.textContent = desc;
    },
    onSelect: (hex) => {
      applyColorToRule(category, ruleId, side, "palette", hex);
      closePalettePopover();
    }
  });
  matrixWrap.appendChild(matrixEl);

  // マイパレット描画
  const customSection = document.getElementById("popoverCustomSection");
  const customSwatches = document.getElementById("popoverCustomSwatches");
  customSwatches.innerHTML = "";
  if (state.customColors.length > 0) {
    customSection.hidden = false;
    state.customColors.forEach((hex) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "popover-custom-cell";
      cell.style.backgroundColor = hex;
      cell.title = `${hex} (追加した色)`;
      if (currentHex && currentHex.toUpperCase() === hex.toUpperCase()) {
        cell.classList.add("is-selected");
      }
      cell.addEventListener("mouseenter", () => {
        hoverDot.style.backgroundColor = hex;
        hoverText.textContent = `${hex} (マイパレット)`;
      });
      cell.addEventListener("click", () => {
        applyColorToRule(category, ruleId, side, "palette", hex);
        closePalettePopover();
      });
      customSwatches.appendChild(cell);
    });
  } else {
    customSection.hidden = true;
  }

  // 「すべての色」ボタンの表示切り替え（変更前のみ）
  const anyColorBtn = document.getElementById("popoverAnyColorBtn");
  if (side === "from") {
    anyColorBtn.hidden = false;
    anyColorBtn.textContent =
      category === "bg" ? "🌐 すべての背景（色を問わない）" : "🌐 すべての色（色を問わない）";
  } else {
    anyColorBtn.hidden = true;
  }

  // ポップアップ表示＆画面端はみ出し補正
  popover.hidden = false;
  const btnRect = triggerBtn.getBoundingClientRect();
  const popRect = popover.getBoundingClientRect();

  let top = btnRect.bottom + 6;
  let left = btnRect.left;

  // 右端からはみ出す場合
  if (left + popRect.width > window.innerWidth - 12) {
    left = Math.max(12, window.innerWidth - popRect.width - 12);
  }
  // 下端からはみ出す場合はボタンの上に表示
  if (top + popRect.height > window.innerHeight - 12) {
    top = Math.max(12, btnRect.top - popRect.height - 6);
  }

  popover.style.top = `${top}px`;
  popover.style.left = `${left}px`;
}

function closePalettePopover() {
  const popover = document.getElementById("floatingPalettePopover");
  popover.hidden = true;
  document.querySelectorAll(".btn-color-trigger.is-open").forEach((b) => b.classList.remove("is-open"));
  state.activePopoverTarget = null;
}

function applyColorToRule(category, ruleId, side, type, hex) {
  const rule = state.rules[category].find((r) => r.id === ruleId);
  if (!rule) return;

  if (side === "from") {
    rule.fromType = type;
    if (hex) rule.fromHex = hex.toUpperCase();
  } else {
    rule.toType = type;
    if (hex) rule.toHex = hex.toUpperCase();
  }

  renderCategoryRules(category, `${category}RulesList`);
  generateVBA();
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

    // 変更前の色（ミニパレット起動ボタン）
    row.appendChild(createColorTriggerControl(category, rule, "from"));

    // 矢印
    const arrow = document.createElement("span");
    arrow.className = "arrow-text";
    arrow.textContent = "→";
    row.appendChild(arrow);

    // 変更後の色（ミニパレット起動ボタン）
    row.appendChild(createColorTriggerControl(category, rule, "to"));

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

// ミニパレット起動ボタン＋自由ピッカーの生成
function createColorTriggerControl(category, rule, side) {
  const wrap = document.createElement("div");
  wrap.className = "color-trigger-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "btn-color-trigger";

  const left = document.createElement("span");
  left.className = "trigger-left";

  const swatch = document.createElement("span");
  swatch.className = "trigger-swatch";

  const label = document.createElement("span");
  label.className = "trigger-label";

  const type = side === "from" ? rule.fromType : rule.toType;
  const hex = side === "from" ? rule.fromHex : rule.toHex;

  if (type === "") {
    swatch.classList.add("is-empty");
    label.classList.add("is-placeholder");
    label.textContent = side === "from" ? "変更前の色を選択" : "変更後の色を選択";
  } else if (type === "any") {
    swatch.classList.add("is-any");
    label.textContent = category === "bg" ? "すべての背景" : "すべての色";
  } else {
    swatch.style.backgroundColor = hex;
    label.classList.add("is-hex");
    label.textContent = hex.toUpperCase();
  }

  const caret = document.createElement("span");
  caret.className = "trigger-caret";
  caret.textContent = "▼";

  left.appendChild(swatch);
  left.appendChild(label);
  btn.appendChild(left);
  btn.appendChild(caret);

  btn.addEventListener("click", () => {
    openPalettePopover(category, rule.id, side, btn);
  });

  wrap.appendChild(btn);

  // 自由色指定が選ばれている場合はカラーピッカーを横に添える
  if (type === "custom") {
    const picker = document.createElement("input");
    picker.type = "color";
    picker.className = `inline-picker ${side}-picker`;
    picker.value = hex;
    picker.title = "カラーピッカーで微調整";
    wrap.appendChild(picker);
  }

  return wrap;
}

// ルールの追加・変更・削除イベント
function initRuleEvents() {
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
        const wrap = e.target.closest(".color-trigger-wrap");
        wrap.querySelector(".trigger-swatch").style.backgroundColor = rule.fromHex;
        wrap.querySelector(".trigger-label").textContent = rule.fromHex;
        generateVBA();
      } else if (e.target.classList.contains("to-picker")) {
        rule.toHex = e.target.value.toUpperCase();
        const wrap = e.target.closest(".color-trigger-wrap");
        wrap.querySelector(".trigger-swatch").style.backgroundColor = rule.toHex;
        wrap.querySelector(".trigger-label").textContent = rule.toHex;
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