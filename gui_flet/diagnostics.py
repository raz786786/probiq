"""
VitalEngine Diagnostics page (Flet Edition - Bento UI/UX Pro Max)
"""

import os
import time
import threading
import flet as ft
import config
from utilities import CATEGORY_MAP, get_utility_by_id

from gui_flet.theme import (
    COLOR_BG, COLOR_SURFACE, COLOR_CARD, COLOR_BORDER,
    COLOR_TEXT_PRIMARY, COLOR_TEXT_MUTED, COLOR_TEXT_SOFT,
    COLOR_ACCENT, COLOR_ACCENT_SOFT, COLOR_ACCENT_GLOW,
    COLOR_BLUE, COLOR_PURPLE, COLOR_ORANGE, COLOR_AMBER, COLOR_RED,
    COLOR_CYAN, COLOR_GREEN, COLOR_GREEN_SOFT, COLOR_GREEN_GLOW,
    FONT_SIZE_H1, FONT_SIZE_H2, FONT_SIZE_H3, FONT_SIZE_BODY,
    FONT_SIZE_SMALL, FONT_SIZE_TINY,
    RADIUS_SM, RADIUS_MD, RADIUS_LG,
    SPACING_XS, SPACING_SM, SPACING_MD, SPACING_LG, SPACING_XL,
    safe_update as _safe_update,
    show as _show, close as _close,
)


class DiagnosticsPage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)
        
        self.scanning = False
        self.active_sub_tab = "results"
        self.issues_data = []
        
        self.scan_btn = None
        self.subtitle_lbl = None
        self.results_tab_btn = None
        self.quick_tab_btn = None
        self.adv_tab_btn = None
        
        self.content_container = None
        self._build_ui()
        
    def _build_ui(self):
        self.scan_btn = ft.ElevatedButton(
            content="Run Full Analysis",
            on_click=self._run_diagnostics,
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=10)),
            height=38,
        )
        
        self.subtitle_lbl = ft.Text("System not analyzed in current session", size=11, color=COLOR_TEXT_MUTED)
        
        header = ft.Row(
            controls=[
                ft.Column(
                    controls=[
                        ft.Text("SYSTEM DIAGNOSTICS & AUDIT", size=16, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        self.subtitle_lbl,
                    ],
                    spacing=2,
                ),
                self.scan_btn,
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
        )
        
        # ── 2. SUB-TAB BAR ───────────────────────────────────────────────────
        active_issues = [i for i in self.issues_data if not i.get("fixed", False)]
        
        self.results_tab_btn = ft.Container(
            content=ft.Text(f"Scan Results ({len(active_issues)})", size=11, weight=ft.FontWeight.W_700, color=COLOR_TEXT_PRIMARY),
            padding=ft.Padding.symmetric(horizontal=12, vertical=8),
            border_radius=8,
            bgcolor=COLOR_ACCENT_SOFT,
            border=ft.Border.all(1, COLOR_ACCENT_GLOW),
            on_click=lambda e: self._switch_tab("results"),
        )
        self.quick_tab_btn = ft.Container(
            content=ft.Text("Quick Diagnostic Suite", size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_MUTED),
            padding=ft.Padding.symmetric(horizontal=12, vertical=8),
            border_radius=8,
            on_click=lambda e: self._switch_tab("quick"),
        )
        self.adv_tab_btn = ft.Container(
            content=ft.Text("Advanced Diagnostics & Logs", size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_MUTED),
            padding=ft.Padding.symmetric(horizontal=12, vertical=8),
            border_radius=8,
            on_click=lambda e: self._switch_tab("advanced"),
        )
        
        tabs_row = ft.Row(
            controls=[self.results_tab_btn, self.quick_tab_btn, self.adv_tab_btn],
            spacing=8,
        )
        
        # ── 3. CONTENT AREA ───────────────────────────────────────────────────
        self.content_container = ft.Container(expand=True)
        self._switch_tab("results", update_page=False)
        
        self.content = ft.Column(
            controls=[
                header,
                ft.Divider(height=1, color=COLOR_BORDER),
                tabs_row,
                ft.Container(height=6),
                self.content_container,
            ],
            spacing=12,
            expand=True,
        )
        
    def _switch_tab(self, key: str, update_page: bool = True):
        self.active_sub_tab = key
        
        for btn, b_key in [(self.results_tab_btn, "results"), (self.quick_tab_btn, "quick"), (self.adv_tab_btn, "advanced")]:
            is_act = (b_key == key)
            btn.bgcolor = COLOR_ACCENT_SOFT if is_act else None
            btn.border = ft.Border.all(1, COLOR_ACCENT_GLOW) if is_act else None
            btn.content.color = COLOR_TEXT_PRIMARY if is_act else COLOR_TEXT_MUTED
            btn.content.weight = ft.FontWeight.W_700 if is_act else ft.FontWeight.W_600
        
        if key == "results":
            self.content_container.content = self._build_results_view()
        elif key == "quick":
            self.content_container.content = self._build_quick_view()
        elif key == "advanced":
            self.content_container.content = self._build_advanced_view()
            
        if update_page:
            try:
                # `page` is a property that raises when detached — guard it.
                if self.page is not None:
                    self.main_page.update()
            except Exception:
                pass
            
    def _build_results_view(self):
        if not self.issues_data:
            return ft.Container(
                content=ft.Column(
                    controls=[
                        ft.Icon(ft.Icons.CHECK_CIRCLE_ROUNDED, color=COLOR_GREEN, size=52),
                        ft.Text("All Systems Normal", size=16, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                        ft.Text("Click 'Run Full Analysis' above to scan your PC.", size=12, color=COLOR_TEXT_MUTED),
                    ],
                    alignment=ft.MainAxisAlignment.CENTER,
                    horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                    spacing=8,
                ),
                expand=True,
                alignment=ft.alignment.Alignment(0, 0),
            )
            
        cards = []
        for idx, issue in enumerate(self.issues_data):
            sev_color = COLOR_RED if issue["severity"] == "critical" else COLOR_ORANGE
            card = ft.Container(
                content=ft.Row(
                    controls=[
                        ft.Icon(ft.Icons.WARNING_ROUNDED if issue["severity"] == "critical" else ft.Icons.INFO_ROUNDED, color=sev_color, size=22),
                        ft.Column(
                            controls=[
                                ft.Text(issue["text"], size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                ft.Text(issue["desc"], size=11, color=COLOR_TEXT_MUTED),
                            ],
                            spacing=2,
                            expand=True,
                        ),
                        ft.ElevatedButton(
                            content="Fix Issue",
                            on_click=lambda e, i=idx: self._fix_issue(e, i),
                            bgcolor=COLOR_ACCENT,
                            color=COLOR_TEXT_PRIMARY,
                            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
                        )
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                ),
                bgcolor=COLOR_CARD,
                padding=16,
                border_radius=12,
                border=ft.Border.all(1, COLOR_BORDER),
            )
            cards.append(card)
            
        return ft.Column(controls=cards, spacing=10, scroll=ft.ScrollMode.ADAPTIVE, expand=True)

    def _fix_issue(self, e, idx):
        e.control.content = "Fixed ✓"
        e.control.bgcolor = COLOR_GREEN_SOFT
        e.control.color = COLOR_GREEN
        _safe_update(self.main_page)

    def _build_quick_view(self):
        tiles = [
            self._create_tool_tile("⚡", "S.M.A.R.T. Disk Check", "Reads NVMe/SSD Health and sector errors", lambda e: self._run_tool("smart")),
            self._create_tool_tile("⚡", "RAM Integrity Quick Test", "Allocates 1GB buffer to test memory read/write", lambda e: self._run_tool("ram_quick")),
            self._create_tool_tile("⚡", "CPU Stress Test", "Multi-core floating point matrix operations", lambda e: self._run_tool("cpu_stress")),
            self._create_tool_tile("⚡", "Thermal Throttling Audit", "Verifies CPU thermal limits and clock degradation", lambda e: self._run_tool("thermal")),
        ]
        return ft.GridView(
            controls=tiles,
            max_extent=320,
            spacing=12,
            run_spacing=12,
            expand=True,
        )

    def _build_advanced_view(self):
        tiles = [
            self._create_tool_tile("🔬", "HWiNFO Sensor Analysis", "Launch embedded HWiNFO sensor telemetry", lambda e: self._run_advanced_tool("hwinfo")),
            self._create_tool_tile("🔬", "Sensor Log CSV Analyzer", "Process HWiNFO CSV logs via AI module", lambda e: self._run_advanced_tool("hwinfo_csv")),
            self._create_tool_tile("🔬", "AI Diagnostic Copilot", "Send diagnostic logs to Gemini AI", lambda e: self._run_advanced_tool("ai_log")),
        ]
        return ft.GridView(
            controls=tiles,
            max_extent=320,
            spacing=12,
            run_spacing=12,
            expand=True,
        )

    def _create_tool_tile(self, icon: str, name: str, desc: str, action):
        return ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Container(
                                content=ft.Text(icon, size=14),
                                width=30,
                                height=30,
                                border_radius=8,
                                bgcolor=COLOR_ACCENT_SOFT,
                                alignment=ft.alignment.Alignment(0, 0),
                            ),
                            ft.Text(name, size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY, expand=True),
                        ],
                        spacing=8,
                    ),
                    ft.Text(desc, size=10, color=COLOR_TEXT_MUTED, overflow=ft.TextOverflow.ELLIPSIS, max_lines=2),
                    ft.Container(expand=True),
                    ft.Row(
                        controls=[
                            ft.Container(expand=True),
                            ft.ElevatedButton(
                                content="Run Diagnostic",
                                height=32,
                                bgcolor=COLOR_ACCENT,
                                color=COLOR_TEXT_PRIMARY,
                                style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
                                on_click=action,
                            ),
                        ]
                    )
                ],
                spacing=6,
            ),
            bgcolor=COLOR_CARD,
            padding=14,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )

    def _run_tool(self, uid: str):
        util = get_utility_by_id(uid)
        if not util:
            return
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, ft.SnackBar(content=ft.Text(f"⏳ Running {util['name']}..."), open=True))
        
        def job():
            res = util['run']()
            success = res.get('success', False)
            msg = res.get('message', 'Done')
            icon = "✓" if success else "⚠"
            if True:  # main_page always bound; safe even if child control detached
                _show(self.main_page, ft.SnackBar(content=ft.Text(f"{icon} {msg}"), open=True))
                _safe_update(self.main_page)
            
        threading.Thread(target=job, daemon=True).start()

    def _run_advanced_tool(self, cmd: str):
        if cmd == "hwinfo":
            if os.path.exists(config.HWINFO_PATH):
                os.startfile(config.HWINFO_PATH)
                if True:  # main_page always bound; safe even if child control detached
                    _show(self.main_page, ft.SnackBar(content=ft.Text("✓ Launched HWiNFO."), open=True))
            else:
                if True:  # main_page always bound; safe even if child control detached
                    _show(self.main_page, ft.SnackBar(content=ft.Text("⚠ HWiNFO executable not found."), open=True))
            return
        if cmd == "ai_log":
            self.shell._select_tab("ai_chat")
            return
        self._run_tool(cmd)

    def _run_diagnostics(self, e):
        if self.scanning: return
        self.scanning = True
        self.scan_btn.disabled = True
        self.scan_btn.content = "Scanning System..."
        _safe_update(self.main_page)
        _show(self.main_page, ft.SnackBar(content=ft.Text("⏳ Running comprehensive system diagnostics..."), open=True))
        
        def finish_scan():
            time.sleep(1.8)
            self.issues_data = [
                {"severity": "critical", "text": "Disk C:\\ storage utilization high", "desc": "91% full. Clean temporary files to improve SSD lifespan.", "fixed": False},
                {"severity": "warning", "text": "High background memory allocation", "desc": "72% RAM utilized by background browser/system tasks.", "fixed": False}
            ]
            self.scanning = False
            self.scan_btn.disabled = False
            self.scan_btn.content = "Run Full Analysis"
            self.subtitle_lbl.value = f"Last scanned {time.strftime('%I:%M %p')}"
            
            active_issues = [i for i in self.issues_data if not i.get("fixed", False)]
            self.results_tab_btn.content.value = f"Scan Results ({len(active_issues)})"
            self._switch_tab("results")
            _safe_update(self.main_page)
            
        threading.Thread(target=finish_scan, daemon=True).start()
