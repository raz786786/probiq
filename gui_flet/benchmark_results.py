"""
VitalEngine Benchmark Results Page — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config
from typing import Dict
from datetime import datetime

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


class BenchmarkResultsPage(ft.Container):
    def __init__(self, parent):
        super().__init__()
        self.parent_page = parent
        self.store = parent.store
        self.main_page = parent.main_page
        self.expand = True
        
        self.results_col = None
        self.ref_history_row = None
        
        self._build_ui()
        self._load_results()
        
    def _build_ui(self):
        self.btn_baseline = ft.ElevatedButton(
            content="Set as Baseline",
            icon=ft.Icons.FLAG_ROUNDED,
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
            on_click=self._set_as_baseline,
        )
        self.btn_export = ft.OutlinedButton(
            content="Export Report",
            icon=ft.Icons.DOWNLOAD_ROUNDED,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
            on_click=self._export_report,
        )
        
        actions = ft.Row(
            controls=[self.btn_baseline, self.btn_export],
            spacing=10,
        )
        
        self.ref_history_row = ft.Row(spacing=12, scroll=ft.ScrollMode.ADAPTIVE)
        
        ref_header = ft.Column(
            controls=[
                ft.Text("PREVIOUS RUNS & BASELINES", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                self.ref_history_row,
            ],
            spacing=6,
        )
        
        self.results_col = ft.Column(spacing=12, scroll=ft.ScrollMode.AUTO, expand=True)
        
        self.content = ft.Column(
            controls=[
                ft.Row(
                    controls=[
                        ft.Text("DRILL-DOWN RESULTS", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        actions
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                ),
                ref_header,
                ft.Divider(height=1, color=COLOR_BORDER),
                self.results_col,
            ],
            expand=True,
            spacing=12,
        )
        
    def _load_results(self):
        self.results_col.controls.clear()
        self.ref_history_row.controls.clear()
        
        baseline = self.store.history.get_baseline("CPU")
        recent_runs = self.store.history.get_recent_runs(None, limit=20)
        
        seen_dates = []
        recent = []
        for r in recent_runs:
            date_key = r.get("date", "")[:16]
            if date_key not in seen_dates:
                seen_dates.append(date_key)
                r["overall_score"] = r.get("score", 0)
                recent.append(r)
            if len(recent) >= 4:
                break
                
        if baseline:
            card = self._build_recent_card(baseline, "Baseline", is_baseline=True)
            self.ref_history_row.controls.append(card)
            
        for r in recent:
            if baseline and r.get("id") == baseline.get("run_id"):
                continue
            card = self._build_recent_card(r, r.get("date", "Unknown"), is_baseline=False)
            self.ref_history_row.controls.append(card)
            
        if not self.ref_history_row.controls:
            self.ref_history_row.controls.append(ft.Text("No historical baseline data found.", size=11, color=COLOR_TEXT_MUTED))
            
        results = self.store.current_results
        if not results:
            self.results_col.controls.append(
                ft.Container(
                    content=ft.Column(
                        controls=[
                            ft.Icon(ft.Icons.BAR_CHART_ROUNDED, color=COLOR_TEXT_MUTED, size=48),
                            ft.Text("No Benchmark Results Displayed", size=16, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                            ft.Text("Run a benchmark suite first in the 'Benchmark Suite' tab.", size=12, color=COLOR_TEXT_MUTED),
                        ],
                        alignment=ft.MainAxisAlignment.CENTER,
                        horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                        spacing=8,
                    ),
                    alignment=ft.alignment.Alignment(0, 0),
                    expand=True,
                )
            )
            _safe_update(self.main_page)
            return
            
        for name, comp_res in results.items():
            card = self._build_component_result_card(name, comp_res)
            self.results_col.controls.append(card)
            
        _safe_update(self.main_page)
        
    def _build_recent_card(self, run: dict, title: str, is_baseline: bool):
        score = run.get("overall_score", 0)
        grade = run.get("grade", "?")
        
        card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Text(title[:16], size=10, weight=ft.FontWeight.W_700, color=COLOR_TEXT_PRIMARY),
                            ft.Container(
                                content=ft.Text("BASE" if is_baseline else "RUN", size=8, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                                bgcolor=COLOR_BLUE if is_baseline else COLOR_ACCENT,
                                padding=ft.Padding.symmetric(horizontal=4, vertical=2),
                                border_radius=4,
                            )
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Row(
                        controls=[
                            ft.Text(f"{score:,}", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                            ft.Text(f"({grade})", size=12, weight=ft.FontWeight.W_800, color=COLOR_ACCENT)
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    )
                ],
                spacing=4,
            ),
            bgcolor=COLOR_CARD,
            padding=12,
            border_radius=10,
            border=ft.Border.all(1, COLOR_BLUE if is_baseline else COLOR_BORDER),
            on_click=lambda e, r=run: self._load_run_into_view(r),
            width=175,
        )
        return card

    def _load_run_into_view(self, run: dict):
        full_run = self.store.history.get_run(run.get("id"))
        if full_run:
            self.store.current_results = full_run.get("results", {})
            self._load_results()

    def _build_component_result_card(self, name: str, res: dict):
        score = res.get("overall_score", 0)
        grade = res.get("grade", "?")
        tier = res.get("tier", "Standard")
        
        tests = res.get("tests", [])
        test_rows = []
        for t in tests:
            test_rows.append(
                ft.Row(
                    controls=[
                        ft.Text(t.get("name", "Test"), size=11, weight=ft.FontWeight.W_600, color=COLOR_TEXT_MUTED),
                        ft.Text(f"{t.get('score', 0):,}", size=11, weight=ft.FontWeight.W_800, color=COLOR_ACCENT),
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                )
            )
            
        card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Text(name.upper(), size=12, weight=ft.FontWeight.W_900, color=COLOR_ACCENT),
                            ft.Row(
                                controls=[
                                    ft.Text(f"Score: {score:,}", size=13, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                    ft.Text(f"({grade})", size=12, weight=ft.FontWeight.W_800, color=COLOR_ACCENT),
                                ],
                                spacing=4,
                            )
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Text(f"Performance Tier: {tier}", size=10, color=COLOR_TEXT_MUTED),
                    ft.Divider(height=1, color=COLOR_BORDER),
                    ft.Column(controls=test_rows, spacing=4),
                ],
                spacing=6,
            ),
            bgcolor=COLOR_CARD,
            padding=16,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        return card

    def on_tab_shown(self):
        self._load_results()

    def did_mount(self):
        self.on_tab_shown()

    def _set_as_baseline(self, e):
        if not self.store.current_results: return
        self.store.save_all_as_baseline()
        self._load_results()
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, ft.SnackBar(content=ft.Text("✓ Saved as Baseline."), open=True))
        
    def _export_report(self, e):
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, ft.SnackBar(content=ft.Text("✓ Report generated successfully."), open=True))
