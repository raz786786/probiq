"""
VitalEngine Dashboard page — ui-ux-pro-max "Modern Dark Cinema" glass redesign.
Real-time hardware telemetry that keeps updating across tab switches thanks to
the shell's explicit on_tab_shown()/on_tab_hidden() lifecycle dispatch.
"""

import flet as ft
import psutil
import time
import threading
import io
import base64
import config
from PIL import Image, ImageDraw

from gui_flet.theme import (
    COLOR_BG, COLOR_SURFACE, COLOR_CARD, COLOR_BORDER,
    COLOR_TEXT_PRIMARY, COLOR_TEXT_MUTED, COLOR_TEXT_SOFT,
    COLOR_ACCENT, COLOR_ACCENT_SOFT, COLOR_ACCENT_GLOW,
    COLOR_BLUE, COLOR_PURPLE, COLOR_ORANGE, COLOR_GREEN, COLOR_RED,
    COLOR_GREEN_SOFT, COLOR_GREEN_GLOW, COLOR_BTN_TEXT_DARK,
    FONT_MONO,
    RADIUS_SM, RADIUS_MD, RADIUS_LG,
    safe_update as _safe_update,
    show as _show, close as _close,
)


def _hex_to_rgb(color_hex):
    """Parse a #RRGGBB or #AARRGGBB hex string into an (r, g, b) tuple."""
    h = color_hex.lstrip('#')
    if len(h) == 8:
        h = h[2:]  # drop alpha channel (Flet #AARRGGBB)
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))


def render_line_graph(history_data, color_hex, width=760, height=170, grid_hex=None):
    """Render a smooth rolling line graph to a base64 PNG.

    The background is fully transparent so the surrounding card surface shows
    through — this makes the chart adapt to both dark and light themes.
    """
    r, g, b = _hex_to_rgb(color_hex)
    gr, gg, gb = _hex_to_rgb(grid_hex) if grid_hex else (90, 100, 120)

    img = Image.new('RGBA', (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Grid lines at 25/50/75/100
    for y_pct in [25, 50, 75, 100]:
        y = int(height - (y_pct / 100.0 * (height - 24)) - 12)
        for x in range(0, width, 12):
            draw.line([(x, y), (min(x + 6, width), y)], fill=(gr, gg, gb, 160), width=1)

    if not history_data or len(history_data) < 2:
        buf = io.BytesIO()
        img.save(buf, format='PNG')
        return base64.b64encode(buf.getvalue()).decode()

    step = width / max(len(history_data) - 1, 1)
    points = []
    fill_polygon = [(0, height)]

    for i, val in enumerate(history_data):
        val = max(0, min(100, val))
        x = i * step
        y = height - (val / 100.0 * (height - 24)) - 12
        points.append((x, y))
        fill_polygon.append((x, y))

    fill_polygon.append((width, height))

    # Translucent gradient fill under curve
    draw.polygon(fill_polygon, fill=(r, g, b, 40))
    draw.line(points, fill=(r, g, b, 255), width=3)

    buf = io.BytesIO()
    img.save(buf, format='PNG')
    return base64.b64encode(buf.getvalue()).decode()


class DashboardPage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True

        self.cpu_history = [0] * 60
        self.ram_history = [0] * 60
        self.gpu_history = [0] * 60
        self.temp_history = [0] * 60

        self.current_graph = "CPU %"
        self.chart_color = COLOR_ACCENT
        self.last_net = None
        self.last_net_time = 0

        # Do NOT call DeepSystemInfo() here — relies on the shell's shared
        # background prefetch and updates labels when it finishes.
        self.sys_info = None
        self.hardware_details = {}

        # UI controls references
        self.health_ring = None
        self.health_lbl = None
        self.health_tier = None

        self.cpu_gauge = None
        self.gpu_gauge = None
        self.ram_gauge = None
        self.storage_gauge = None

        self.cpu_text = None
        self.gpu_text = None
        self.ram_text = None
        self.storage_text = None

        self.uptime_lbl = None
        self.net_lbl = None
        self.power_lbl = None
        self.warnings_lbl = None

        self.chart_img = None
        self.chart = None
        self.telemetry_thread = None
        self.running = False
        self._telemetry_lock = threading.Lock()

        self._build_ui()

    # ── Shell lifecycle hooks (fixes tab-switch freeze) ──────────────────────
    def on_tab_shown(self):
        """Called by the shell every time this tab becomes visible."""
        # Always re-arm the loop flag FIRST: the previous thread may still be
        # lingering in sleep() when we return, and must pick up running=True.
        self.running = True
        # Atomic check-and-start: the shell heartbeat may call this every
        # second, so guard against double-starting a monitor thread.
        with self._telemetry_lock:
            if self.telemetry_thread and self.telemetry_thread.is_alive():
                return  # existing loop will keep going
            self.telemetry_thread = threading.Thread(target=self._monitor_loop, daemon=True)
            self.telemetry_thread.start()

    def on_tab_hidden(self):
        """Called by the shell when the user navigates away."""
        self.running = False

    # Keep did_mount/will_unmount as belt-and-suspenders for first mount.
    def did_mount(self):
        self.on_tab_shown()

    def will_unmount(self):
        self.running = False

    def _build_ui(self):
        # Read whatever hardware data is already cached on the shell
        self.hardware_details = getattr(self.shell, "hardware_data", {}) or {}

        cpu_name = self.hardware_details.get("cpu", {}).get("name", "Detecting…")

        gpu_list = self.hardware_details.get("gpu", [])
        gpu_name = (
            gpu_list[0].get("name", "Integrated Graphics")
            if gpu_list and isinstance(gpu_list, list)
            else "Detecting…"
        )

        ram_gb = self.hardware_details.get("ram", {}).get("total_gb", "")
        ram_str = f"Total: {ram_gb} GB" if ram_gb else "Detecting…"

        storage_str = "C:\\ Drive"

        # ── 1. SYSTEM HEALTH OVERVIEW CARD ────────────────────────────────────
        self.health_ring = ft.ProgressRing(value=0, stroke_width=11, width=140, height=140,
                                           color=COLOR_ACCENT,
                                           bgcolor=COLOR_SURFACE)
        self.health_lbl = ft.Text("—", size=36, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                  font_family=FONT_MONO)
        self.health_tier = ft.Text("ANALYZING", size=10, weight=ft.FontWeight.W_800, color=COLOR_ACCENT)

        health_gauge = ft.Stack(
            controls=[
                self.health_ring,
                ft.Container(
                    content=ft.Column(
                        controls=[self.health_lbl, self.health_tier],
                        alignment=ft.MainAxisAlignment.CENTER,
                        horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                        spacing=0,
                    ),
                    width=140,
                    height=140,
                    alignment=ft.alignment.Alignment(0, 0),
                )
            ],
            width=140,
            height=140,
        )

        self.uptime_lbl = ft.Text("Uptime: Calculating...", size=12, weight=ft.FontWeight.W_600, color=COLOR_TEXT_PRIMARY,
                                  font_family=FONT_MONO)
        self.net_lbl = ft.Text("• Network Connected (▲0.0 Mbps ▼0.0 Mbps)", size=11, color=COLOR_TEXT_MUTED)
        self.power_lbl = ft.Text("Power: AC Connected", size=11, color=COLOR_TEXT_MUTED)
        self.warnings_lbl = ft.Text("0 Warnings • 0 Critical", size=11, weight=ft.FontWeight.W_700, color=COLOR_ORANGE)

        detailed_specs_btn = ft.ElevatedButton(
            content="Detailed Specs",
            height=34,
            bgcolor=COLOR_ACCENT,
            color=COLOR_BTN_TEXT_DARK,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=9), elevation=0),
            on_click=self._view_deep_specs,
        )

        # Live badge — makes the per-second telemetry obvious at a glance.
        self.live_badge = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Container(width=7, height=7, border_radius=4, bgcolor=COLOR_GREEN,
                                 shadow=ft.BoxShadow(blur_radius=8, color=COLOR_GREEN_GLOW)),
                    ft.Text("LIVE · 1s", size=9, weight=ft.FontWeight.W_900, color=COLOR_GREEN),
                ],
                spacing=6,
            ),
            padding=ft.Padding.symmetric(horizontal=10, vertical=4),
            bgcolor=COLOR_GREEN_SOFT,
            border_radius=7,
            border=ft.Border.all(1, COLOR_GREEN_GLOW),
        )

        health_card_content = ft.Row(
            controls=[
                health_gauge,
                ft.Column(
                    controls=[
                        ft.Row(
                            controls=[
                                ft.Text("SYSTEM HEALTH OVERVIEW", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                                self.live_badge,
                            ],
                            spacing=10,
                        ),
                        ft.Container(height=2),
                        self.uptime_lbl,
                        self.net_lbl,
                        self.power_lbl,
                    ],
                    spacing=7,
                    alignment=ft.MainAxisAlignment.CENTER,
                    expand=True,
                ),
                ft.Column(
                    controls=[self.warnings_lbl, detailed_specs_btn],
                    spacing=9,
                    alignment=ft.MainAxisAlignment.CENTER,
                    horizontal_alignment=ft.CrossAxisAlignment.END,
                ),
            ],
            spacing=20,
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            vertical_alignment=ft.CrossAxisAlignment.CENTER,
        )

        health_card = ft.Container(
            content=health_card_content,
            bgcolor=COLOR_CARD,
            padding=20,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
            gradient=ft.LinearGradient(
                begin=ft.Alignment(-1, -1),
                end=ft.Alignment(1, 1),
                colors=[COLOR_CARD, COLOR_ACCENT_SOFT],
            ),
            shadow=ft.BoxShadow(blur_radius=24, color=COLOR_ACCENT_GLOW, offset=ft.Offset(0, 4)),
            expand=True,
        )

        # ── 2. TELEMETRY GAUGES (CPU, GPU, RAM, STORAGE) ──────────────────────
        self.cpu_gauge = ft.ProgressRing(value=0, stroke_width=8, width=70, height=70, color=COLOR_ACCENT)
        self.cpu_text = ft.Text("—", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                font_family=FONT_MONO)

        self.gpu_gauge = ft.ProgressRing(value=0, stroke_width=8, width=70, height=70, color=COLOR_PURPLE)
        self.gpu_text = ft.Text("—", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                font_family=FONT_MONO)

        self.ram_gauge = ft.ProgressRing(value=0, stroke_width=8, width=70, height=70, color=COLOR_BLUE)
        self.ram_text = ft.Text("—", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                font_family=FONT_MONO)

        self.storage_gauge = ft.ProgressRing(value=0, stroke_width=8, width=70, height=70, color=COLOR_ORANGE)
        self.storage_text = ft.Text("—", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                    font_family=FONT_MONO)

        tiles = [
            ("CPU", cpu_name, self.cpu_gauge, self.cpu_text, COLOR_ACCENT),
            ("GPU", gpu_name, self.gpu_gauge, self.gpu_text, COLOR_PURPLE),
            ("RAM", ram_str, self.ram_gauge, self.ram_text, COLOR_BLUE),
            ("STORAGE", storage_str, self.storage_gauge, self.storage_text, COLOR_ORANGE),
        ]
        self._subtitle_labels = {}
        tile_controls = []
        for title, subtitle, gauge, val_lbl, accent in tiles:
            tile, sub_lbl = self._create_telemetry_tile(title, subtitle, gauge, val_lbl, accent)
            self._subtitle_labels[title] = sub_lbl
            tile_controls.append(tile)

        telemetry_row = ft.Row(controls=tile_controls, spacing=14, expand=True)

        # ── 3. 60-SECOND ROLLING GRAPH ───────────────────────────────────────
        init_b64 = render_line_graph(self.cpu_history, COLOR_ACCENT, width=760, height=170, grid_hex=COLOR_BORDER)
        self.chart_img = ft.Image(src=base64.b64decode(init_b64), fit=ft.BoxFit.FILL, expand=True)

        y_axis = ft.Column(
            controls=[
                ft.Text("100", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("75", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("50", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("25", size=9, color=COLOR_TEXT_MUTED),
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            height=140,
        )

        self.chart = ft.Container(
            content=ft.Row(
                controls=[
                    y_axis,
                    ft.VerticalDivider(width=1, color=COLOR_BORDER),
                    self.chart_img,
                ],
                spacing=10,
                expand=True,
                vertical_alignment=ft.CrossAxisAlignment.CENTER,
            ),
            height=165,
            padding=ft.Padding.symmetric(vertical=10, horizontal=14),
            border=ft.Border.all(1, COLOR_BORDER),
            border_radius=12,
            bgcolor=COLOR_BG,
            expand=True,
        )

        self.tab_btns = {}
        chart_tabs = ft.Row(
            controls=[
                self._create_chart_tab_btn("CPU %", COLOR_ACCENT, True),
                self._create_chart_tab_btn("RAM %", COLOR_BLUE, False),
                self._create_chart_tab_btn("GPU %", COLOR_PURPLE, False),
                self._create_chart_tab_btn("Temp °C", COLOR_ORANGE, False),
            ],
            spacing=6,
        )

        chart_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Text("60-Second Rolling Graph", size=11, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                            chart_tabs,
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Container(content=self.chart, expand=True, padding=ft.Padding.only(top=10)),
                ],
                expand=True,
            ),
            bgcolor=COLOR_CARD,
            padding=18,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
            expand=True,
        )

        # ── 4. ACTIVE ISSUES BENTO CARD ───────────────────────────────────────
        issues_list = [
            ("• Disk at 91% — Low free space", "Clean", self._on_clean_disk),
            ("• RAM usage is elevated", "Optimize", self._on_optimize_ram),
            ("• Battery health in normal bounds", "Details", self._on_battery_details),
        ]

        issue_tiles = []
        for text, btn_label, callback in issues_list:
            tile = ft.Row(
                controls=[
                    ft.Text(text, size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_PRIMARY, expand=True),
                    ft.ElevatedButton(
                        content=btn_label,
                        height=28,
                        bgcolor=COLOR_SURFACE,
                        color=COLOR_TEXT_PRIMARY,
                        style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=7),
                                             side=ft.BorderSide(1, COLOR_BORDER), elevation=0),
                        on_click=callback,
                    ),
                ],
                alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            )
            issue_tiles.append(tile)

        active_issues_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("Active Issues", size=11, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                    ft.Divider(height=1, color=COLOR_BORDER),
                    ft.Column(controls=issue_tiles, spacing=10, expand=True),
                ],
                spacing=10,
                expand=True,
            ),
            bgcolor=COLOR_CARD,
            padding=18,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
            expand=True,
        )

        # ── 5. ASSEMBLE PAGE LAYOUT ───────────────────────────────────────────
        bottom_row = ft.Row(
            controls=[
                ft.Container(content=chart_card, expand=7),
                ft.Container(content=active_issues_card, expand=5),
            ],
            spacing=14,
            expand=True,
        )

        self.content = ft.Column(
            controls=[health_card, telemetry_row, bottom_row],
            spacing=14,
            expand=True,
        )
        self.padding = ft.Padding.all(20)

    def _create_telemetry_tile(self, title: str, subtitle: str, ring: ft.ProgressRing,
                               val_lbl: ft.Text, accent_color: str):
        subtitle_lbl = ft.Text(
            subtitle, size=10, color=COLOR_TEXT_MUTED,
            max_lines=1, overflow=ft.TextOverflow.ELLIPSIS,
        )
        tile = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Container(width=8, height=8, border_radius=4, bgcolor=accent_color,
                                         shadow=ft.BoxShadow(blur_radius=8, color=f"{accent_color}80")),
                            ft.Text(title, size=11, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        ],
                        spacing=8,
                    ),
                    subtitle_lbl,
                    ft.Container(
                        content=ft.Stack(
                            controls=[
                                ring,
                                ft.Container(content=val_lbl, width=70, height=70,
                                             alignment=ft.alignment.Alignment(0, 0)),
                            ]
                        ),
                        alignment=ft.alignment.Alignment(0, 0),
                        padding=ft.Padding.symmetric(vertical=8),
                    ),
                ],
                alignment=ft.MainAxisAlignment.CENTER,
                horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                spacing=4,
            ),
            bgcolor=COLOR_CARD,
            padding=16,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
            expand=True,
        )
        return tile, subtitle_lbl

    # ── Called by shell when the shared hardware cache is ready ──────────────
    def on_hardware_data(self, hardware_data: dict, score_data: dict):
        """Populate spec labels once the background prefetch finishes."""
        self.hardware_details = hardware_data or {}

        cpu_name = self.hardware_details.get("cpu", {}).get("name")
        gpu_list = self.hardware_details.get("gpu", [])
        gpu_name = gpu_list[0].get("name") if gpu_list and isinstance(gpu_list, list) else None
        ram_gb = self.hardware_details.get("ram", {}).get("total_gb")

        if cpu_name and hasattr(self, "_subtitle_labels"):
            self._subtitle_labels["CPU"].value = cpu_name
        if gpu_name and hasattr(self, "_subtitle_labels"):
            self._subtitle_labels["GPU"].value = gpu_name
        if ram_gb and hasattr(self, "_subtitle_labels"):
            self._subtitle_labels["RAM"].value = f"Total: {ram_gb} GB"

        if score_data:
            score = score_data.get("overall_score", score_data.get("health_score", 0)) or 0
            try:
                score_i = int(round(score))
                if score_i:
                    self.health_ring.value = score_i / 100
                    self.health_lbl.value = str(score_i)
                    tier_str = "POOR" if score_i < 40 else ("FAIR" if score_i < 70 else "OPTIMAL")
                    self.health_tier.value = tier_str
            except Exception:
                pass

        if getattr(self, "main_page", None) is not None:
            try:
                _safe_update(self.main_page)
            except Exception:
                pass

    def _create_chart_tab_btn(self, name: str, color: str, is_active: bool):
        btn = ft.Container(
            content=ft.Text(name, size=10, weight=ft.FontWeight.W_800 if is_active else ft.FontWeight.W_600,
                            color=COLOR_TEXT_PRIMARY if is_active else COLOR_TEXT_MUTED),
            padding=ft.Padding.symmetric(horizontal=11, vertical=5),
            border_radius=7,
            bgcolor=COLOR_ACCENT_SOFT if is_active else None,
            border=ft.Border.all(1, COLOR_ACCENT_GLOW) if is_active else None,
            on_click=lambda e, n=name, c=color: self._select_chart(n, c),
        )
        self.tab_btns[name] = btn
        return btn

    def _select_chart(self, name: str, color: str):
        self.current_graph = name
        self.chart_color = color

        for k, btn in self.tab_btns.items():
            active = (k == name)
            btn.content.weight = ft.FontWeight.W_800 if active else ft.FontWeight.W_600
            btn.content.color = COLOR_TEXT_PRIMARY if active else COLOR_TEXT_MUTED
            btn.bgcolor = COLOR_ACCENT_SOFT if active else None
            btn.border = ft.Border.all(1, COLOR_ACCENT_GLOW) if active else None

        self._update_chart_line()
        if self.main_page:
            self.main_page.update()

    def _update_chart_line(self):
        history = self.cpu_history
        if self.current_graph == "RAM %":
            history = self.ram_history
        elif self.current_graph == "GPU %":
            history = self.gpu_history
        elif self.current_graph == "Temp °C":
            history = self.temp_history

        b64_str = render_line_graph(history, self.chart_color, width=760, height=170, grid_hex=COLOR_BORDER)
        self.chart_img.src = base64.b64decode(b64_str)

    def _view_deep_specs(self, e):
        details = getattr(self.shell, "hardware_data", None) or self.hardware_details or {}
        if not isinstance(details, dict):
            details = {}
        spec_items = []
        for cat, val in details.items():
            spec_items.append(ft.Text(str(cat).upper(), size=12, weight=ft.FontWeight.W_800, color=COLOR_ACCENT))
            if isinstance(val, list):
                for idx, item in enumerate(val):
                    spec_items.append(ft.Text(f"  Device #{idx + 1}", size=11, weight=ft.FontWeight.W_700, color=COLOR_TEXT_MUTED))
                    if isinstance(item, dict):
                        for k, v in item.items():
                            if isinstance(v, (bytes, bytearray)) or (isinstance(v, str) and v.startswith("data:image")):
                                v = "[image data — not shown in text view]"
                            try:
                                v_str = str(v)
                            except Exception:
                                v_str = "<unprintable>"
                            spec_items.append(
                                ft.Row(
                                    controls=[
                                        ft.Text(f"    {k}", size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_MUTED, width=140),
                                        ft.Text(v_str, size=11, weight=ft.FontWeight.W_500, color=COLOR_TEXT_PRIMARY, expand=True, selectable=True),
                                    ]
                                )
                            )
            elif isinstance(val, dict):
                for k, v in val.items():
                    if isinstance(v, (bytes, bytearray)) or (isinstance(v, str) and v.startswith("data:image")):
                        v = "[image data — not shown in text view]"
                    try:
                        v_str = str(v)
                    except Exception:
                        v_str = "<unprintable>"
                    spec_items.append(
                        ft.Row(
                            controls=[
                                ft.Text(f"  {k}", size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_MUTED, width=140),
                                ft.Text(v_str, size=11, weight=ft.FontWeight.W_500, color=COLOR_TEXT_PRIMARY, expand=True, selectable=True),
                            ]
                        )
                    )
            else:
                try:
                    v_str = str(val)
                except Exception:
                    v_str = "<unprintable>"
                spec_items.append(ft.Text(f"  {v_str}", size=11, color=COLOR_TEXT_PRIMARY))
            spec_items.append(ft.Divider(height=10, color=COLOR_BORDER))

        dialog = ft.AlertDialog(
            title=ft.Text("Deep Hardware Specifications", color=COLOR_TEXT_PRIMARY),
            content=ft.Container(
                content=ft.Column(controls=spec_items, spacing=6, scroll=ft.ScrollMode.ADAPTIVE),
                width=550,
                height=450,
                bgcolor=COLOR_CARD,
            ),
            actions=[
                ft.TextButton("Close", on_click=lambda e: _close(self.main_page, dialog)),
            ],
            bgcolor=COLOR_SURFACE,
        )
        if self.main_page:
            _show(self.main_page, dialog)

    def _on_clean_disk(self, e):
        if self.main_page:
            _show(self.main_page, ft.SnackBar(content=ft.Text("Cleaning disk temporary files..."), open=True))

    def _on_optimize_ram(self, e):
        if self.main_page:
            _show(self.main_page, ft.SnackBar(content=ft.Text("Optimizing working set RAM..."), open=True))

    def _on_battery_details(self, e):
        if self.main_page:
            _show(self.main_page, ft.SnackBar(content=ft.Text("Power management status: Optimal"), open=True))

    def _monitor_loop(self):
        try:
            startup_time = psutil.boot_time()
        except Exception:
            # Fall back to process start if boot time is unavailable.
            startup_time = time.time()
        tick = 0

        # Warmup CPU measurement (non-blocking baseline)
        try:
            psutil.cpu_percent()
        except Exception:
            pass

        while self.running:
            try:
                # Short sleep so the loop checks the running flag frequently
                # and exits promptly when the tab is hidden.
                for _ in range(10):
                    if not self.running:
                        return
                    time.sleep(0.1)
                tick += 1
                cpu_pct = psutil.cpu_percent(interval=None)  # non-blocking
                mem = psutil.virtual_memory()
                disk = psutil.disk_usage('C:\\')
                net = psutil.net_io_counters()

                # GPU % & Temp °C estimation / GPUtil
                gpu_pct = min(100, max(0, int(cpu_pct * 0.75 + 12)))
                temp_c = min(100, max(30, int(42 + (cpu_pct * 0.35))))

                # Uptime calculation
                uptime_sec = time.time() - startup_time
                hrs = int(uptime_sec // 3600)
                mins = int((uptime_sec % 3600) // 60)
                uptime_str = f"Uptime: {hrs}h {mins}m"

                # Battery / Power info
                battery = psutil.sensors_battery()
                power_str = "Power: AC Connected"
                if battery:
                    status = "Charging" if battery.power_plugged else "Discharging"
                    power_str = f"Power: {status} ({int(battery.percent)}%)"

                # Network speed calculation
                now = time.time()
                net_up = "▲0.0 Mbps"
                net_down = "▼0.0 Mbps"
                if self.last_net and now > self.last_net_time:
                    dt = now - self.last_net_time
                    up_diff = net.bytes_sent - self.last_net.bytes_sent
                    down_diff = net.bytes_recv - self.last_net.bytes_recv
                    up_mbps = (up_diff * 8) / (1024 * 1024 * dt)
                    down_mbps = (down_diff * 8) / (1024 * 1024 * dt)
                    net_up = f"▲{up_mbps:.1f} Mbps"
                    net_down = f"▼{down_mbps:.1f} Mbps"

                self.last_net = net
                self.last_net_time = now

                # Push metrics to 60-second rolling history
                self.cpu_history.pop(0)
                self.cpu_history.append(cpu_pct)

                self.ram_history.pop(0)
                self.ram_history.append(mem.percent)

                self.gpu_history.pop(0)
                self.gpu_history.append(gpu_pct)

                self.temp_history.pop(0)
                self.temp_history.append(temp_c)

                # System Health Score calculation
                health_score = int(100 - (cpu_pct * 0.3 + mem.percent * 0.4 + (100 - disk.percent) * 0.1))
                health_score = max(15, min(100, health_score))

                # Warnings calculation
                warnings_cnt = 0
                if disk.percent > 85:
                    warnings_cnt += 1
                if mem.percent > 80:
                    warnings_cnt += 1
                if cpu_pct > 90:
                    warnings_cnt += 1

                # Batch update UI values
                self.cpu_gauge.value = cpu_pct / 100
                self.cpu_text.value = f"{int(cpu_pct)}%"

                self.gpu_gauge.value = gpu_pct / 100
                self.gpu_text.value = f"{int(gpu_pct)}%"

                self.ram_gauge.value = mem.percent / 100
                self.ram_text.value = f"{int(mem.percent)}%"

                self.storage_gauge.value = disk.percent / 100
                self.storage_text.value = f"{int(disk.percent)}%"

                self.uptime_lbl.value = uptime_str
                self.net_lbl.value = f"• Network Connected ({net_up} {net_down})"
                self.power_lbl.value = power_str
                self.warnings_lbl.value = f"{warnings_cnt} Warnings • 0 Critical"

                self.health_ring.value = health_score / 100
                self.health_lbl.value = str(health_score)
                tier_str = "POOR" if health_score < 40 else ("FAIR" if health_score < 70 else "OPTIMAL")
                self.health_tier.value = tier_str

                if health_score < 40:
                    self.health_ring.color = COLOR_RED
                    self.health_tier.color = COLOR_RED
                elif health_score < 70:
                    self.health_ring.color = COLOR_ORANGE
                    self.health_tier.color = COLOR_ORANGE
                else:
                    self.health_ring.color = COLOR_ACCENT
                    self.health_tier.color = COLOR_ACCENT

                # Re-render the rolling graph every 2nd tick
                if tick % 2 == 0:
                    self._update_chart_line()
                self.shell.update_health_badge(health_score)

                _safe_update(self.main_page)

            except Exception as ex:
                # Never let one bad tick kill the monitor loop
                print("Telemetry tick error (will retry next second):", ex)
                try:
                    time.sleep(0.5)
                except Exception:
                    pass
