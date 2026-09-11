"""
VitalEngine Benchmark Page Orchestrator — Flet Edition
Manages sub-tabs: Run, Results, Compare, History, Stress Test.
"""

import flet as ft
import config
from engine.benchmark_store import BenchmarkStore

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
)


class BenchmarkPage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)
        
        self.store = BenchmarkStore()
        self.active_sub_tab = 0
        self.pages = [None] * 5
        self.nav_btns = {}
        self.content_area = None
        
        self._build_ui()

    # ── Shell lifecycle hooks (fixes tab-switch freeze) ──────────────────────
    def on_tab_shown(self):
        """Forward visibility to the active sub-page."""
        active = self.pages[self.active_sub_tab]
        if active is not None:
            try:
                if hasattr(active, "on_tab_shown"):
                    active.on_tab_shown()
            except Exception:
                pass

    def on_tab_hidden(self):
        """Forward hidden state to the active sub-page."""
        active = self.pages[self.active_sub_tab]
        if active is not None:
            try:
                if hasattr(active, "on_tab_hidden"):
                    active.on_tab_hidden()
            except Exception:
                pass

    def _build_ui(self):
        tabs = [
            ("Benchmark Suite", 0),
            ("Results Overview", 1),
            ("System Comparison", 2),
            ("Score History", 3),
            ("Stress Test", 4)
        ]
        
        nav_controls = []
        for name, idx in tabs:
            btn = ft.Container(
                content=ft.Text(name, size=11, weight=ft.FontWeight.W_700),
                padding=ft.Padding.symmetric(horizontal=16, vertical=8),
                border_radius=8,
                on_click=lambda e, i=idx: self._switch_tab(i),
            )
            nav_controls.append(btn)
            self.nav_btns[idx] = btn
            
        nav_bar = ft.Container(
            content=ft.Row(controls=nav_controls, spacing=6),
            bgcolor=COLOR_CARD,
            padding=4,
            border_radius=10,
            border=ft.Border.all(1, COLOR_BORDER),
            height=44,
        )
        
        self.content_area = ft.Container(expand=True)
        
        self.content = ft.Column(
            controls=[
                ft.Row(controls=[nav_bar], alignment=ft.MainAxisAlignment.START),
                ft.Container(height=10),
                self.content_area
            ],
            spacing=0,
            expand=True,
        )
        
        self._switch_tab(0, update_page=False)
        
    def _switch_tab(self, idx: int, update_page: bool = True):
        old_idx = self.active_sub_tab
        self.active_sub_tab = idx

        for i, btn in self.nav_btns.items():
            is_active = (i == idx)
            btn.content.color = COLOR_TEXT_PRIMARY if is_active else COLOR_TEXT_MUTED
            btn.content.weight = ft.FontWeight.W_800 if is_active else ft.FontWeight.W_600
            btn.bgcolor = COLOR_ACCENT_SOFT if is_active else None
            btn.border = ft.Border.all(1, COLOR_ACCENT_GLOW) if is_active else None

        # Stop background loops on the sub-page we're leaving (same Flet
        # cached-control did_mount quirk applies here too).
        old = self.pages[old_idx]
        if old is not None and old is not self.pages[idx]:
            try:
                if hasattr(old, "on_tab_hidden"):
                    old.on_tab_hidden()
            except Exception:
                pass

        if self.pages[idx] is None:
            self._instantiate_page(idx)

        self.content_area.content = self.pages[idx]
        try:
            if hasattr(self.pages[idx], "on_tab_shown"):
                self.pages[idx].on_tab_shown()
        except Exception:
            pass

        if update_page:
            try:
                # `page` is a property that raises when detached — guard it.
                if self.page is not None:
                    self.main_page.update()
            except Exception:
                pass
            
    def _instantiate_page(self, idx: int):
        page_control = ft.Container(
            content=ft.Text(f"Loading Benchmark View #{idx}...", color=COLOR_TEXT_MUTED),
            alignment=ft.alignment.Alignment(0, 0),
        )
        
        if idx == 0:
            from gui_flet.benchmark_run import BenchmarkRunPage
            page_control = BenchmarkRunPage(self)
        elif idx == 1:
            from gui_flet.benchmark_results import BenchmarkResultsPage
            page_control = BenchmarkResultsPage(self)
        elif idx == 2:
            from gui_flet.benchmark_compare import BenchmarkComparePage
            page_control = BenchmarkComparePage(self)
        elif idx == 3:
            from gui_flet.benchmark_history import BenchmarkHistoryPage
            page_control = BenchmarkHistoryPage(self)
        elif idx == 4:
            from gui_flet.benchmark_stress import BenchmarkStressPage
            page_control = BenchmarkStressPage(self)
            
        self.pages[idx] = page_control
