"""
VitalEngine Flet navigation shell (sidebar + topbar + dynamic routing)
ui-ux-pro-max "Modern Dark Cinema" — glass surfaces, emerald glow accents.

CRITICAL: Flet 0.86 skips did_mount() for cached controls that are re-attached
(see session.py — a control present in both removed_controls and added_controls
only gets will_unmount, never did_mount again). Live pages therefore implement
`on_tab_shown()` / `on_tab_hidden()` and the shell calls them explicitly on
every tab switch, so telemetry keeps running even after tab round-trips.
"""

import os
import sys
import time
import threading
import importlib
import flet as ft
import config
from typing import Dict

# Dynamic theme access: every reference below reads the CURRENT palette,
# so the sidebar/topbar chrome refreshes instantly on theme toggle.
import gui_flet.theme as th

# Back-compat alias used in a couple of spots below
_safe_update = th.safe_update


class VitalEngineShell(ft.Row):
    def __init__(self, page: ft.Page):
        super().__init__()
        self.main_page = page
        self.active_tab = "dashboard"
        self.pages: Dict[str, ft.Control] = {}
        self.nav_buttons = {}

        # Shared hardware-detection cache: pages read via get_hardware_data()
        self.hardware_data: Dict = {}
        self.score_data: Dict = {}
        self._hardware_loading = False  # guard so only one background fetch runs

        self.spacing = 0
        self.expand = True
        self._init_layout()
        self._start_hardware_prefetch()
        self._start_heartbeat()

    def _start_heartbeat(self):
        """Bulletproof live telemetry.

        Every second, ensure the visible page's monitor loop is actually
        running. If a telemetry thread died for any reason (a transient psutil
        error, a swallowed exception, a missed lifecycle event), it is
        restarted — so dashboard/network values keep updating no matter what.
        """
        def _beat():
            while True:
                try:
                    time.sleep(1)
                except Exception:
                    return
                page = self.pages.get(self.active_tab)
                if page is None or not hasattr(page, "on_tab_shown"):
                    continue
                try:
                    thread = (
                        getattr(page, "telemetry_thread", None)
                        or getattr(page, "_monitor_thread", None)
                    )
                    if thread is None or not thread.is_alive():
                        page.on_tab_shown()
                except Exception:
                    pass

        threading.Thread(target=_beat, daemon=True).start()

    # ── Shared hardware data (lazy + cached, fetched once) ──────────────────

    def get_hardware_data(self) -> Dict:
        """Return hardware specs. Kicks off a background fetch on first call."""
        if not self.hardware_data and not self._hardware_loading:
            self._start_hardware_prefetch()
        return self.hardware_data

    def get_score_data(self) -> Dict:
        if not self.score_data and not self._hardware_loading:
            self._start_hardware_prefetch()
        return self.score_data

    def _start_hardware_prefetch(self):
        """Detect hardware + compute scores once, in a background thread."""
        if self._hardware_loading:
            return
        self._hardware_loading = True

        import threading

        def _job():
            # modules.hardware_detector now uses a thread-local WMI connection
            # (get_wmi), so no manual COM init is required here.
            try:
                from modules.hardware_detector import HardwareDetector
                from modules.scoring_system import ScoringSystem
                detector = HardwareDetector()
                data = detector.get_all_hardware() or {}
                self.hardware_data = data

                try:
                    scorer = ScoringSystem()
                    scores = {
                        'cpu': scorer.score_cpu(data.get('cpu', {}), None),
                        'gpu': scorer.score_gpu((data.get('gpu') or [{}])[0] if data.get('gpu') else {}, None),
                        'ram': scorer.score_ram(data.get('ram', {})),
                        'storage': scorer.score_storage(data.get('storage', [])),
                    }
                    self.score_data = scorer.calculate_overall_score(scores) or {}
                except Exception:
                    self.score_data = {}

                # Push to dashboard if already instantiated
                dash = self.pages.get("dashboard")
                if dash is not None:
                    try:
                        if hasattr(dash, "on_hardware_data"):
                            dash.on_hardware_data(self.hardware_data, self.score_data)
                    except Exception:
                        pass

                # Top-bar health badge
                try:
                    score = int(round(
                        self.score_data.get("overall_score",
                            self.score_data.get("health_score", 0))
                        or 0
                    ))
                    if score:
                        self.update_health_badge(score)
                except Exception:
                    pass

                # Refresh AI engine hardware context if chat page already open
                chat = self.pages.get("ai_chat")
                if chat is not None and hasattr(chat, "engine"):
                    try:
                        chat.engine.hardware_data = self.hardware_data
                    except Exception:
                        pass

                if self.page:
                    try:
                        _safe_update(self.main_page)
                    except Exception:
                        pass
            except Exception:
                # Hardware detection must never kill the app
                self.hardware_data = self.hardware_data or {}
        threading.Thread(target=_job, daemon=True).start()

    # ── Layout: glass sidebar + topbar ──────────────────────────────────────

    def _init_layout(self):
        # Fresh chrome state (safe to re-run on theme rebuilds)
        self.nav_buttons = {}

        # ── 1. LOGO ROW ───────────────────────────────────────────────────────
        logo_icon = ft.Container(
            content=ft.Icon(ft.Icons.MONITOR_HEART_ROUNDED, size=22, color=th.COLOR_ACCENT),
            width=42,
            height=42,
            alignment=ft.alignment.Alignment(0, 0),
            border_radius=13,
            bgcolor=th.COLOR_ACCENT_SOFT,
            border=ft.Border.all(1, th.COLOR_ACCENT_GLOW),
            shadow=ft.BoxShadow(
                blur_radius=14, color=th.COLOR_ACCENT_GLOW, offset=ft.Offset(0, 0),
            ),
        )

        logo_text = ft.Column(
            controls=[
                ft.Text("VITALENGINE", size=14, weight=ft.FontWeight.W_900,
                        color=th.COLOR_TEXT_PRIMARY,
                        font_family=th.FONT_FAMILY),
                ft.Text("HARDWARE DIAGNOSTICS", size=9, weight=ft.FontWeight.W_700,
                        color=th.COLOR_ACCENT),
            ],
            spacing=1,
            alignment=ft.MainAxisAlignment.CENTER,
        )

        logo_row = ft.Row(controls=[logo_icon, logo_text], spacing=12)

        # ── 2. SIDEBAR MENU ───────────────────────────────────────────────────
        menu_items_main = [
            ("Dashboard", ft.Icons.DASHBOARD_ROUNDED, "dashboard"),
            ("Diagnostics", ft.Icons.HEALING_ROUNDED, "diagnostics"),
            ("Benchmark", ft.Icons.SPEED_ROUNDED, "benchmark"),
            ("Utilities", ft.Icons.BUILD_CIRCLE_ROUNDED, "utilities"),
            ("Network Suite", ft.Icons.LAN_ROUNDED, "network"),
            ("AI Assistant", ft.Icons.AUTO_AWESOME_ROUNDED, "ai_chat"),
        ]

        menu_items_system = [
            ("Health Score", ft.Icons.FAVORITE_ROUNDED, "health"),
            ("Settings", ft.Icons.SETTINGS_ROUNDED, "settings"),
        ]

        sidebar_controls = [
            ft.Container(content=logo_row, padding=ft.Padding.only(left=6, bottom=24, top=6)),
            th.section_label("NAVIGATION"),
        ]

        for name, icon, key in menu_items_main:
            sidebar_controls.append(self._create_nav_button(name, icon, key))

        sidebar_controls.append(ft.Container(height=12))
        sidebar_controls.append(th.section_label("SYSTEM OVERVIEW"))

        for name, icon, key in menu_items_system:
            sidebar_controls.append(self._create_nav_button(name, icon, key))

        sidebar_controls.append(ft.Container(expand=True))

        # ── Theme toggle ─────────────────────────────────────────────────────
        self.theme_btn = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Icon(
                        ft.Icons.LIGHT_MODE_ROUNDED if self.main_page.theme_mode == ft.ThemeMode.DARK else ft.Icons.DARK_MODE_ROUNDED,
                        size=16, color=th.COLOR_TEXT_MUTED,
                    ),
                    ft.Text("Toggle Theme", size=11, weight=ft.FontWeight.W_600, color=th.COLOR_TEXT_MUTED),
                ],
                spacing=10,
            ),
            padding=ft.Padding.symmetric(horizontal=12, vertical=9),
            border_radius=10,
            bgcolor=th.COLOR_SURFACE,
            border=ft.Border.all(1, th.COLOR_BORDER),
            on_click=self._toggle_theme,
            ink=True,
        )
        sidebar_controls.append(self.theme_btn)

        # ── Footer (status, version) ─────────────────────────────────────────
        footer = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Container(height=12),
                    ft.Row(
                        controls=[
                            ft.Container(width=6, height=6, border_radius=3, bgcolor=th.COLOR_GREEN,
                                         shadow=ft.BoxShadow(blur_radius=6, color=th.COLOR_GREEN_GLOW)),
                            ft.Text("System Online", size=10, weight=ft.FontWeight.W_600, color=th.COLOR_TEXT_MUTED),
                        ],
                        spacing=8,
                    ),
                    ft.Text(
                        f"v{config.APP_VERSION}",
                        size=9, weight=ft.FontWeight.W_500, color=th.COLOR_TEXT_SOFT,
                    ),
                ],
                spacing=4,
            ),
            padding=ft.Padding.only(top=6, bottom=2),
            border=ft.Border.only(top=ft.BorderSide(1, th.COLOR_BORDER)),
        )
        sidebar_controls.append(footer)

        sidebar = ft.Container(
            content=ft.Column(controls=sidebar_controls, spacing=4, expand=True),
            width=250,
            padding=ft.Padding.all(16),
            bgcolor=th.COLOR_SIDEBAR,
            border=ft.Border.only(right=ft.BorderSide(1, th.COLOR_BORDER)),
        )

        # ── 3. CONTENT HEADER / TOPBAR ────────────────────────────────────────
        self.header_title = ft.Text("Dashboard", size=19, weight=ft.FontWeight.W_800,
                                    color=th.COLOR_TEXT_PRIMARY, font_family=th.FONT_FAMILY)
        self.header_subtitle = ft.Text("Real-Time Telemetry & Hardware Hub", size=11, color=th.COLOR_TEXT_MUTED)

        sys_status_badge = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Container(width=6, height=6, bgcolor=th.COLOR_GREEN, border_radius=3,
                                 shadow=ft.BoxShadow(blur_radius=6, color=th.COLOR_GREEN_GLOW)),
                    ft.Text("SYSTEM ONLINE", size=10, weight=ft.FontWeight.W_800, color=th.COLOR_GREEN),
                ],
                spacing=6,
            ),
            padding=ft.Padding.symmetric(horizontal=12, vertical=6),
            bgcolor=th.COLOR_GREEN_SOFT,
            border_radius=9,
            border=ft.Border.all(1, th.COLOR_GREEN_GLOW),
        )

        self.health_badge_text = ft.Text("Health: —/100", size=11, weight=ft.FontWeight.W_800, color=th.COLOR_ACCENT)
        self.health_badge = ft.Container(
            content=self.health_badge_text,
            padding=ft.Padding.symmetric(horizontal=12, vertical=6),
            bgcolor=th.COLOR_ACCENT_SOFT,
            border_radius=9,
            border=ft.Border.all(1, th.COLOR_ACCENT_GLOW),
        )

        topbar = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Column(
                        controls=[self.header_title, self.header_subtitle],
                        spacing=2,
                    ),
                    ft.Row(controls=[sys_status_badge, self.health_badge], spacing=10),
                ],
                alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            ),
            height=60,
            padding=ft.Padding.symmetric(horizontal=24),
            bgcolor=th.COLOR_SURFACE,
            border=ft.Border.only(bottom=ft.BorderSide(1, th.COLOR_BORDER)),
        )

        # ── 4. MAIN CONTENT ROUTER ────────────────────────────────────────────
        self.content_area = ft.Container(expand=True)

        right_panel = ft.Container(
            content=ft.Column(
                controls=[topbar, self.content_area],
                spacing=0,
                expand=True,
            ),
            expand=True,
            bgcolor=th.COLOR_BG,
        )

        self.controls = [sidebar, right_panel]

    def _create_nav_button(self, name: str, icon: str, key: str):
        is_active = (key == self.active_tab)

        indicator = ft.Container(
            width=3, height=20, border_radius=2,
            bgcolor=th.COLOR_ACCENT if is_active else "transparent",
        )

        btn = ft.Container(
            content=ft.Row(
                controls=[
                    indicator,
                    ft.Icon(icon, size=18, color=th.COLOR_ACCENT if is_active else th.COLOR_TEXT_MUTED),
                    ft.Text(name, size=12, weight=ft.FontWeight.W_700 if is_active else ft.FontWeight.W_500,
                            color=th.COLOR_TEXT_PRIMARY if is_active else th.COLOR_TEXT_MUTED),
                ],
                spacing=12,
            ),
            padding=ft.Padding.symmetric(horizontal=14, vertical=11),
            border_radius=11,
            bgcolor=th.COLOR_ACCENT_SOFT if is_active else None,
            border=ft.Border.all(1, th.COLOR_ACCENT_GLOW) if is_active else None,
            on_click=lambda e: self._select_tab(key),
            on_hover=lambda e: self._on_nav_hover(e, key),
            animate=ft.Animation(150, ft.AnimationCurve.EASE_OUT),
        )

        self.nav_buttons[key] = btn
        btn.data = {"indicator": indicator, "key": key}
        return btn

    def _on_nav_hover(self, e, key: str):
        """Subtle hover tint on nav items (skipped for the active pill)."""
        if key == self.active_tab:
            return
        btn = self.nav_buttons.get(key)
        if btn is None:
            return
        try:
            hovered = str(getattr(e, "data", "false")).lower() == "true"
            btn.bgcolor = th.COLOR_ACCENT_SOFT if hovered else None
            btn.update()
        except Exception:
            pass

    # ── Routing with explicit live-lifecycle dispatch ────────────────────────

    def _select_tab(self, key: str):
        old_key = self.active_tab
        self.active_tab = key

        # Stop background loops on the page we're leaving.
        old_page = self.pages.get(old_key)
        if old_page is not None:
            try:
                if hasattr(old_page, "on_tab_hidden"):
                    old_page.on_tab_hidden()
            except Exception:
                pass

        if old_key in self.nav_buttons:
            self._update_button_state(old_key, False)
        if key in self.nav_buttons:
            self._update_button_state(key, True)

        self.header_title.value = key.title().replace("_", " ")
        self.header_subtitle.value = f"VitalEngine {key.title().replace('_', ' ')} Module"

        if key not in self.pages:
            self._instantiate_page(key)

        self.content_area.content = self.pages[key]

        # Start background loops on the page we're showing.
        new_page = self.pages[key]
        try:
            if hasattr(new_page, "on_tab_shown"):
                new_page.on_tab_shown()
        except Exception:
            pass

        _safe_update(self.main_page)

    def _update_button_state(self, key: str, is_active: bool):
        btn = self.nav_buttons[key]
        row = btn.content
        indicator = row.controls[0]
        icon = row.controls[1]
        text = row.controls[2]

        indicator.bgcolor = th.COLOR_ACCENT if is_active else "transparent"
        icon.color = th.COLOR_ACCENT if is_active else th.COLOR_TEXT_MUTED
        text.color = th.COLOR_TEXT_PRIMARY if is_active else th.COLOR_TEXT_MUTED
        text.weight = ft.FontWeight.W_700 if is_active else ft.FontWeight.W_500
        btn.bgcolor = th.COLOR_ACCENT_SOFT if is_active else None
        btn.border = ft.Border.all(1, th.COLOR_ACCENT_GLOW) if is_active else None
        try:
            btn.update()
        except Exception:
            pass

    def _instantiate_page(self, key: str):
        page_control = ft.Container(
            content=ft.Text(f"Loading {key}...", size=16, color=th.COLOR_TEXT_MUTED),
            alignment=ft.alignment.Alignment(0, 0),
            expand=True,
        )

        if key == "dashboard":
            from gui_flet.dashboard import DashboardPage
            page_control = DashboardPage(self)
        elif key == "settings":
            from gui_flet.settings import SettingsPage
            page_control = SettingsPage(self)
        elif key == "diagnostics":
            from gui_flet.diagnostics import DiagnosticsPage
            page_control = DiagnosticsPage(self)
        elif key == "health":
            from gui_flet.health import HealthPage
            page_control = HealthPage(self)
        elif key == "utilities":
            from gui_flet.utilities import UtilitiesPage
            page_control = UtilitiesPage(self)
        elif key == "benchmark":
            from gui_flet.benchmark import BenchmarkPage
            page_control = BenchmarkPage(self)
        elif key == "network":
            from gui_flet.network import NetworkSuitePage
            page_control = NetworkSuitePage(self)
        elif key == "ai_chat":
            from gui_flet.ai_chat import AIChatPage
            page_control = AIChatPage(self)

        self.pages[key] = page_control

    # ── Theme ────────────────────────────────────────────────────────────────

    def _toggle_theme(self, e):
        if self.main_page.theme_mode == ft.ThemeMode.DARK:
            self.rebuild_theme("light")
        else:
            self.rebuild_theme("dark")

    def rebuild_theme(self, new_mode: str):
        """Apply a palette mode (dark/light) and rebuild the ENTIRE UI.

        Theme tokens are read at widget-creation time, so a theme switch must
        rebuild the shell chrome (sidebar/topbar/content background) as well as
        the pages. Every loaded gui_flet page module is reloaded so its imported
        color constants re-bind to the fresh palette, then everything is
        re-instantiated from scratch. Shared with the Settings page.
        """
        config.THEME = new_mode
        th.apply_theme(new_mode)

        target = ft.ThemeMode.DARK if new_mode == "dark" else ft.ThemeMode.LIGHT
        if self.main_page.theme_mode != target:
            self.main_page.theme_mode = target

        # Persist the choice so it survives restarts.
        settings_path = os.path.join(config.DATA_DIR, "user_settings.json")
        try:
            import json
            data = {}
            if os.path.exists(settings_path):
                with open(settings_path, 'r') as f:
                    data = json.load(f)
            data["THEME"] = config.THEME
            with open(settings_path, 'w') as f:
                json.dump(data, f, indent=2)
        except Exception:
            pass

        # Stop live telemetry on every existing page before discarding the
        # instances (avoids leaking telemetry threads when the theme toggle is
        # clicked while a live tab like Dashboard/Network is showing).
        for page_obj in list(self.pages.values()):
            stop = getattr(page_obj, "on_tab_hidden", None)
            if callable(stop):
                try:
                    stop()
                except Exception:
                    pass

        # Reload every loaded gui_flet page module so its imported color
        # constants are re-bound from the fresh palette.
        for mod_name in list(sys.modules):
            if mod_name.startswith("gui_flet.") and mod_name not in (
                "gui_flet.theme", "gui_flet.shell"
            ):
                try:
                    importlib.reload(sys.modules[mod_name])
                except Exception:
                    pass

        # Rebuild the whole chrome (sidebar, topbar, content area) with the
        # fresh palette values, then re-instantiate the active page. The theme
        # toggle button is re-created here, so its icon/mode are correct.
        self._init_layout()
        self.pages.clear()
        self._select_tab(self.active_tab)

        # Re-push cached hardware/score data so the fresh dashboard and the
        # top-bar health badge populate immediately (the prefetch only runs
        # once per app lifetime).
        if self.hardware_data or self.score_data:
            try:
                score = int(round(
                    self.score_data.get("overall_score",
                                        self.score_data.get("health_score", 0))
                    or 0
                ))
                if score:
                    self.update_health_badge(score)
            except Exception:
                pass
            dash = self.pages.get("dashboard")
            if dash is not None:
                try:
                    if hasattr(dash, "on_hardware_data"):
                        dash.on_hardware_data(self.hardware_data, self.score_data)
                except Exception:
                    pass

        self.main_page.update()

    def update_health_badge(self, score: int):
        """Update the top-bar health badge with a targeted control patch.

        Called every telemetry tick (from a background thread) — a full
        page.update() here would double the per-second update payload, so we
        patch just the badge text control. The thread-safe helper marshals the
        patch onto the event loop, which the desktop client actually renders.
        """
        self.health_badge_text.value = f"Health: {score}/100"
        try:
            th.safe_update(self.main_page, self.health_badge_text)
        except Exception:
            try:
                _safe_update(self.main_page)
            except Exception:
                pass
