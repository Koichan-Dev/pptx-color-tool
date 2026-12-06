import math
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
from collections import Counter
from PIL import Image, ImageTk


class ColorExtractorApp:
    MAX_DISPLAY_COLORS = 300  # 画面表示の上限（一括コピーは全色対応）
    MIN_SCALE = 0.05          # 最小倍率 (5%)
    MAX_SCALE = 32.0          # 最大倍率 (3200%)

    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("範囲選択 HEXカラー抽出ツール（ズーム・移動対応）")
        self.root.geometry("1150x720")

        self.orig_image: Image.Image | None = None
        self.display_photo: ImageTk.PhotoImage | None = None

        # 表示変換パラメータ（キャンバス座標 = 画像座標 * scale + offset）
        self.scale: float = 1.0
        self.offset_x: float = 0.0
        self.offset_y: float = 0.0

        # 選択範囲（元画像のピクセル座標で保持）
        self.selecting: bool = False
        self.sel_start_img: tuple[float, float] = (0.0, 0.0)
        self.selection_img: tuple[float, float, float, float] | None = None
        self.rect_id: int | None = None

        # パン（移動）用状態
        self.space_pressed: bool = False
        self.panning: bool = False
        self.pan_last_x: int = 0
        self.pan_last_y: int = 0

        self.extracted_hex_codes: list[str] = []

        self._build_ui()
        self._bind_shortcuts()

    def _build_ui(self):
        # 上部ツールバー
        toolbar = ttk.Frame(self.root, padding=8)
        toolbar.pack(side=tk.TOP, fill=tk.X)

        ttk.Button(toolbar, text="画像を開く", command=self.open_image).pack(side=tk.LEFT, padx=(0, 8))
        self.copy_all_btn = ttk.Button(
            toolbar, text="全HEXコードをコピー", command=self.copy_all_colors, state=tk.DISABLED
        )
        self.copy_all_btn.pack(side=tk.LEFT, padx=(0, 12))

        # ズーム操作ボタン群
        ttk.Separator(toolbar, orient=tk.VERTICAL).pack(side=tk.LEFT, fill=tk.Y, padx=6)
        ttk.Button(toolbar, text="−", width=3, command=lambda: self.zoom_by(1 / 1.25)).pack(side=tk.LEFT, padx=2)
        self.zoom_var = tk.StringVar(value="100%")
        ttk.Label(toolbar, textvariable=self.zoom_var, width=6, anchor=tk.CENTER).pack(side=tk.LEFT)
        ttk.Button(toolbar, text="＋", width=3, command=lambda: self.zoom_by(1.25)).pack(side=tk.LEFT, padx=2)
        ttk.Button(toolbar, text="100%", width=5, command=self.zoom_actual_size).pack(side=tk.LEFT, padx=(6, 2))
        ttk.Button(toolbar, text="フィット", width=8, command=self.fit_to_canvas).pack(side=tk.LEFT, padx=(2, 12))

        self.status_var = tk.StringVar(
            value="画像を開いてください（左ドラッグ：選択 / ホイール：拡大縮小 / 右ドラッグ・Space+左ドラッグ：移動）"
        )
        ttk.Label(toolbar, textvariable=self.status_var).pack(side=tk.LEFT)

        # メイン領域（左：画像キャンバス、右：色一覧）
        main_pane = ttk.PanedWindow(self.root, orient=tk.HORIZONTAL)
        main_pane.pack(fill=tk.BOTH, expand=True, padx=8, pady=(0, 8))

        # 左ペイン：画像表示用キャンバス
        left_frame = ttk.Frame(main_pane)
        self.canvas = tk.Canvas(left_frame, bg="#2b2b2b", cursor="crosshair", highlightthickness=0)
        self.canvas.pack(fill=tk.BOTH, expand=True)

        # 左クリック：選択（Space押下中は移動）
        self.canvas.bind("<ButtonPress-1>", self.on_left_down)
        self.canvas.bind("<B1-Motion>", self.on_left_drag)
        self.canvas.bind("<ButtonRelease-1>", self.on_left_up)

        # 右クリック / 中クリック：移動（Windows/Linux/macOS対応）
        for btn in (2, 3):
            self.canvas.bind(f"<ButtonPress-{btn}>", self.on_pan_start)
            self.canvas.bind(f"<B{btn}-Motion>", self.on_pan_move)
            self.canvas.bind(f"<ButtonRelease-{btn}>", self.on_pan_end)

        # キャンバスリサイズ・ホイールズーム
        self.canvas.bind("<Configure>", lambda e: self.redraw())
        self.canvas.bind("<Enter>", lambda e: self._bind_canvas_wheel())
        self.canvas.bind("<Leave>", lambda e: self._unbind_wheel())

        main_pane.add(left_frame, weight=3)

        # 右ペイン：抽出結果リスト（スクロール対応）
        right_frame = ttk.Frame(main_pane, width=320)
        ttk.Label(right_frame, text="抽出された色（クリックで個別コピー）", font=("", 10, "bold")).pack(
            anchor=tk.W, pady=(0, 4)
        )

        list_container = ttk.Frame(right_frame)
        list_container.pack(fill=tk.BOTH, expand=True)

        self.list_canvas = tk.Canvas(list_container, highlightthickness=0)
        scrollbar = ttk.Scrollbar(list_container, orient=tk.VERTICAL, command=self.list_canvas.yview)
        self.colors_frame = ttk.Frame(self.list_canvas)

        self.colors_frame.bind(
            "<Configure>",
            lambda e: self.list_canvas.configure(scrollregion=self.list_canvas.bbox("all")),
        )
        self.list_canvas.create_window((0, 0), window=self.colors_frame, anchor="nw")
        self.list_canvas.configure(yscrollcommand=scrollbar.set)

        self.list_canvas.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)

        self.list_canvas.bind("<Enter>", lambda e: self._bind_list_wheel())
        self.list_canvas.bind("<Leave>", lambda e: self._unbind_wheel())

        main_pane.add(right_frame, weight=1)

    def _bind_shortcuts(self):
        self.root.bind("<KeyPress-space>", self._on_space_down)
        self.root.bind("<KeyRelease-space>", self._on_space_up)

    def _on_space_down(self, _event):
        if not self.space_pressed:
            self.space_pressed = True
            self.canvas.config(cursor="fleur")

    def _on_space_up(self, _event):
        self.space_pressed = False
        if not self.panning:
            self.canvas.config(cursor="crosshair")

    # --- マウスホイール制御（カーソル位置に応じてズーム／スクロールを切替） ---

    def _bind_canvas_wheel(self):
        self.root.bind_all("<MouseWheel>", self._on_canvas_wheel)
        self.root.bind_all("<Button-4>", lambda e: self._zoom_at_pointer(1.15))
        self.root.bind_all("<Button-5>", lambda e: self._zoom_at_pointer(1 / 1.15))

    def _bind_list_wheel(self):
        self.root.bind_all("<MouseWheel>", self._on_list_wheel)
        self.root.bind_all("<Button-4>", lambda e: self.list_canvas.yview_scroll(-1, "units"))
        self.root.bind_all("<Button-5>", lambda e: self.list_canvas.yview_scroll(1, "units"))

    def _unbind_wheel(self):
        self.root.unbind_all("<MouseWheel>")
        self.root.unbind_all("<Button-4>")
        self.root.unbind_all("<Button-5>")

    def _on_canvas_wheel(self, event):
        factor = 1.15 if event.delta > 0 else 1 / 1.15
        self._zoom_at_pointer(factor)

    def _on_list_wheel(self, event):
        delta = -1 if event.delta > 0 else 1
        self.list_canvas.yview_scroll(delta, "units")

    # --- 画像読み込み・描画 ---

    def open_image(self):
        file_path = filedialog.askopenfilename(
            title="画像を選択",
            filetypes=[("画像ファイル", "*.png *.jpg *.jpeg *.bmp *.gif *.webp"), ("すべてのファイル", "*.*")],
        )
        if not file_path:
            return

        try:
            self.orig_image = Image.open(file_path).convert("RGB")
        except Exception as e:
            messagebox.showerror("エラー", f"画像を開けませんでした:\n{e}")
            return

        self.selection_img = None
        self._clear_color_list()
        self.copy_all_btn.config(state=tk.DISABLED)
        self.fit_to_canvas()
        self.status_var.set("左ドラッグで範囲選択 / ホイールで拡大縮小 / 右ドラッグで移動")

    def fit_to_canvas(self):
        if self.orig_image is None:
            return
        self.canvas.update_idletasks()
        cw = max(self.canvas.winfo_width(), 600)
        ch = max(self.canvas.winfo_height(), 500)
        ow, oh = self.orig_image.size

        self.scale = self._clamp(min(cw / ow, ch / oh, 1.0), self.MIN_SCALE, self.MAX_SCALE)
        # キャンバス中央に配置
        self.offset_x = (cw - ow * self.scale) / 2
        self.offset_y = (ch - oh * self.scale) / 2
        self.redraw()

    def zoom_actual_size(self):
        if self.orig_image is None:
            return
        cw = self.canvas.winfo_width()
        ch = self.canvas.winfo_height()
        self._set_zoom(1.0, cw / 2, ch / 2)

    def zoom_by(self, factor: float):
        if self.orig_image is None:
            return
        cw = self.canvas.winfo_width()
        ch = self.canvas.winfo_height()
        self._set_zoom(self.scale * factor, cw / 2, ch / 2)

    def _zoom_at_pointer(self, factor: float):
        if self.orig_image is None:
            return
        cx = self.canvas.winfo_pointerx() - self.canvas.winfo_rootx()
        cy = self.canvas.winfo_pointery() - self.canvas.winfo_rooty()
        self._set_zoom(self.scale * factor, cx, cy)

    def _set_zoom(self, new_scale: float, anchor_cx: float, anchor_cy: float):
        new_scale = self._clamp(new_scale, self.MIN_SCALE, self.MAX_SCALE)
        if abs(new_scale - self.scale) < 1e-6:
            return

        # 拡大縮小の中心点（画像座標）が動かないようオフセットを再計算
        img_x = (anchor_cx - self.offset_x) / self.scale
        img_y = (anchor_cy - self.offset_y) / self.scale

        self.scale = new_scale
        self.offset_x = anchor_cx - img_x * self.scale
        self.offset_y = anchor_cy - img_y * self.scale
        self.redraw()

    def redraw(self):
        self.canvas.delete("all")
        self.rect_id = None
        self.zoom_var.set(f"{int(round(self.scale * 100))}%")

        if self.orig_image is None:
            return

        cw = self.canvas.winfo_width()
        ch = self.canvas.winfo_height()
        if cw <= 1 or ch <= 1:
            return

        ow, oh = self.orig_image.size

        # キャンバス内に見えている元画像の領域だけを算出して切り出し描画（高倍率でも高速・省メモリ）
        vis_x1 = max(0, int(math.floor((0 - self.offset_x) / self.scale)))
        vis_y1 = max(0, int(math.floor((0 - self.offset_y) / self.scale)))
        vis_x2 = min(ow, int(math.ceil((cw - self.offset_x) / self.scale)))
        vis_y2 = min(oh, int(math.ceil((ch - self.offset_y) / self.scale)))

        if vis_x2 > vis_x1 and vis_y2 > vis_y1:
            cropped = self.orig_image.crop((vis_x1, vis_y1, vis_x2, vis_y2))
            disp_w = max(1, int(round((vis_x2 - vis_x1) * self.scale)))
            disp_h = max(1, int(round((vis_y2 - vis_y1) * self.scale)))

            # 100%以上はピクセル境界がくっきり見えるよう NEAREST、縮小時は滑らかな BILINEAR
            resample = Image.Resampling.NEAREST if self.scale >= 1.0 else Image.Resampling.BILINEAR
            resized = cropped.resize((disp_w, disp_h), resample)
            self.display_photo = ImageTk.PhotoImage(resized)

            draw_x = vis_x1 * self.scale + self.offset_x
            draw_y = vis_y1 * self.scale + self.offset_y
            self.canvas.create_image(draw_x, draw_y, anchor=tk.NW, image=self.display_photo)

        # 選択枠の再描画（ズームや移動をしても画像に追従）
        if self.selection_img is not None:
            ix1, iy1, ix2, iy2 = self.selection_img
            cx1, cy1 = self._img_to_canvas(ix1, iy1)
            cx2, cy2 = self._img_to_canvas(ix2, iy2)
            self.rect_id = self.canvas.create_rectangle(
                cx1, cy1, cx2, cy2, outline="#00FFAA", width=2, dash=(4, 2)
            )

    # --- 座標変換ヘルパー ---

    def _canvas_to_img(self, cx: float, cy: float) -> tuple[float, float]:
        assert self.orig_image is not None
        ow, oh = self.orig_image.size
        ix = self._clamp((cx - self.offset_x) / self.scale, 0, ow)
        iy = self._clamp((cy - self.offset_y) / self.scale, 0, oh)
        return ix, iy

    def _img_to_canvas(self, ix: float, iy: float) -> tuple[float, float]:
        return ix * self.scale + self.offset_x, iy * self.scale + self.offset_y

    # --- パン（移動）イベント ---

    def on_pan_start(self, event):
        if self.orig_image is None:
            return
        self.panning = True
        self.pan_last_x = event.x
        self.pan_last_y = event.y
        self.canvas.config(cursor="fleur")

    def on_pan_move(self, event):
        if not self.panning:
            return
        dx = event.x - self.pan_last_x
        dy = event.y - self.pan_last_y
        self.pan_last_x = event.x
        self.pan_last_y = event.y

        self.offset_x += dx
        self.offset_y += dy
        self.redraw()

    def on_pan_end(self, _event):
        self.panning = False
        if not self.space_pressed:
            self.canvas.config(cursor="crosshair")

    # --- 左ドラッグイベント（範囲選択 / Space押下中は移動） ---

    def on_left_down(self, event):
        if self.orig_image is None:
            return
        if self.space_pressed:
            self.on_pan_start(event)
            return

        self.selecting = True
        ix, iy = self._canvas_to_img(event.x, event.y)
        self.sel_start_img = (ix, iy)
        self.selection_img = (ix, iy, ix, iy)
        self.redraw()

    def on_left_drag(self, event):
        if self.panning:
            self.on_pan_move(event)
            return
        if not self.selecting or self.orig_image is None:
            return

        ix, iy = self._canvas_to_img(event.x, event.y)
        sx, sy = self.sel_start_img
        self.selection_img = (sx, sy, ix, iy)

        cx1, cy1 = self._img_to_canvas(sx, sy)
        cx2, cy2 = self._img_to_canvas(ix, iy)
        if self.rect_id is not None:
            self.canvas.coords(self.rect_id, cx1, cy1, cx2, cy2)
        else:
            self.rect_id = self.canvas.create_rectangle(
                cx1, cy1, cx2, cy2, outline="#00FFAA", width=2, dash=(4, 2)
            )

    def on_left_up(self, event):
        if self.panning:
            self.on_pan_end(event)
            return
        if not self.selecting or self.orig_image is None:
            return

        self.selecting = False
        ix, iy = self._canvas_to_img(event.x, event.y)
        sx, sy = self.sel_start_img

        left, right = sorted([sx, ix])
        top, bottom = sorted([sy, iy])

        if right - left < 0.5 or bottom - top < 0.5:
            self.selection_img = None
            self.redraw()
            return

        ow, oh = self.orig_image.size
        orig_left = int(self._clamp(math.floor(left), 0, ow - 1))
        orig_top = int(self._clamp(math.floor(top), 0, oh - 1))
        orig_right = int(self._clamp(math.ceil(right), orig_left + 1, ow))
        orig_bottom = int(self._clamp(math.ceil(bottom), orig_top + 1, oh))

        self.selection_img = (orig_left, orig_top, orig_right, orig_bottom)
        self.redraw()

        cropped = self.orig_image.crop((orig_left, orig_top, orig_right, orig_bottom))
        self._extract_and_display_colors(cropped)

    # --- 色抽出・クリップボードコピー ---

    def _extract_and_display_colors(self, region: Image.Image):
        pixels = list(region.getdata())
        counts = Counter(pixels).most_common()

        self.extracted_hex_codes = [f"#{r:02X}{g:02X}{b:02X}" for (r, g, b), _ in counts]
        total_unique = len(self.extracted_hex_codes)

        self._clear_color_list()
        self.copy_all_btn.config(state=tk.NORMAL if total_unique > 0 else tk.DISABLED)

        for (r, g, b), cnt in counts[: self.MAX_DISPLAY_COLORS]:
            hex_code = f"#{r:02X}{g:02X}{b:02X}"
            row = ttk.Frame(self.colors_frame, padding=(2, 2))
            row.pack(fill=tk.X, expand=True)

            swatch = tk.Label(row, bg=hex_code, width=4, relief=tk.SOLID, borderwidth=1)
            swatch.pack(side=tk.LEFT, padx=(0, 8))

            btn = ttk.Button(
                row,
                text=f"{hex_code}  ({cnt}px)",
                command=lambda code=hex_code: self.copy_single_color(code),
                width=22,
            )
            btn.pack(side=tk.LEFT, fill=tk.X, expand=True)

        if total_unique > self.MAX_DISPLAY_COLORS:
            note = ttk.Label(
                self.colors_frame,
                text=f"...他 {total_unique - self.MAX_DISPLAY_COLORS:,} 色\n（「全HEXコードをコピー」で全色取得できます）",
                foreground="gray",
                padding=6,
            )
            note.pack(anchor=tk.W)

        self.list_canvas.yview_moveto(0)
        self.status_var.set(f"抽出完了：{total_unique:,} 色を検出（{region.width}×{region.height}px）")

    def _clear_color_list(self):
        for widget in self.colors_frame.winfo_children():
            widget.destroy()

    def copy_single_color(self, hex_code: str):
        self._copy_to_clipboard(hex_code)
        self.status_var.set(f"コピーしました: {hex_code}")

    def copy_all_colors(self):
        if not self.extracted_hex_codes:
            return
        text = "\n".join(self.extracted_hex_codes)
        self._copy_to_clipboard(text)
        self.status_var.set(f"全 {len(self.extracted_hex_codes):,} 色のHEXコードをクリップボードにコピーしました。")

    def _copy_to_clipboard(self, text: str):
        self.root.clipboard_clear()
        self.root.clipboard_append(text)
        self.root.update()

    @staticmethod
    def _clamp(val: float, min_val: float, max_val: float) -> float:
        return max(min_val, min(val, max_val))


if __name__ == "__main__":
    root = tk.Tk()
    app = ColorExtractorApp(root)
    root.mainloop()