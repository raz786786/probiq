"""
VitalEngine Benchmark Comparison Page — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config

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


class BenchmarkComparePage(ft.Container):

    def __init__(self, parent):
        super().__init__()
        self.parent_page = parent
        self.store = parent.store
        self.main_page = parent.main_page
        self.expand = True
        
        self.run_a_dropdown = None
        self.run_b_dropdown = None
        self.comparison_col = None
        self.all_runs = []
        
        self._build_ui()
        self._load_dropdown_options()

    def on_tab_shown(self):
        self._load_dropdown_options()

    def did_mount(self):
        self.on_tab_shown()
        
    def _build_ui(self):
        self.run_a_dropdown = ft.Dropdown(
            label="Run A (Baseline Target)",
            options=[],
            on_select=self._on_selection_change,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        self.run_b_dropdown = ft.Dropdown(
            label="Run B (Comparison Run)",
            options=[],
            on_select=self._on_selection_change,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        
        selectors = ft.Row(
            controls=[self.run_a_dropdown, ft.Text("VS", size=13, weight=ft.FontWeight.W_900, color=COLOR_ACCENT), self.run_b_dropdown],
            spacing=12,
        )
        
        self.comparison_col = ft.Column(spacing=10, scroll=ft.ScrollMode.ADAPTIVE, expand=True)
        
        self.content = ft.Column(
            controls=[
                ft.Text("SYSTEM BENCHMARK COMPARISON", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                ft.Text("Analyze compute performance deltas across hardware components", size=11, color=COLOR_TEXT_MUTED),
                ft.Container(height=6),
                selectors,
                ft.Divider(height=1, color=COLOR_BORDER),
                self.comparison_col,
            ],
            expand=True,
            spacing=10,
        )
        
    def _load_dropdown_options(self):
        self.all_runs = self.store.history.get_recent_runs(None, limit=50)
        
        seen_dates = []
        unique_runs = []
        for r in self.all_runs:
            date_key = r.get("date", "")[:16]
            if date_key not in seen_dates:
                seen_dates.append(date_key)
                r["overall_score"] = r.get("score", 0)
                unique_runs.append(r)
                
        self.all_runs = unique_runs
        
        options = [
            ft.dropdown.Option(str(r["id"]), f"{r['component']} - {r['date']} (Score: {r['overall_score']:,})")
            for r in self.all_runs
        ]
        
        self.run_a_dropdown.options = options
        self.run_b_dropdown.options = options
        
        if len(options) >= 2:
            self.run_a_dropdown.value = options[1].key
            self.run_b_dropdown.value = options[0].key
            self._render_comparison()
        elif len(options) == 1:
            self.run_a_dropdown.value = options[0].key
            self.run_b_dropdown.value = options[0].key
            self._render_comparison()
        else:
            self.comparison_col.controls.append(ft.Text("No comparison data available. Please run a benchmark first.", size=11, color=COLOR_TEXT_MUTED))
            
        _safe_update(self.main_page)
        
    def _on_selection_change(self, e):
        self._render_comparison()
        _safe_update(self.main_page)
        
    def _render_comparison(self):
        self.comparison_col.controls.clear()
        
        id_a = self.run_a_dropdown.value
        id_b = self.run_b_dropdown.value
        
        if not id_a or not id_b:
            return
            
        run_a = self.store.history.get_run(int(id_a))
        run_b = self.store.history.get_run(int(id_b))
        
        if not run_a or not run_b:
            return
            
        res_a = run_a.get("results", {})
        res_b = run_b.get("results", {})
        
        all_keys = set(res_a.keys()).union(set(res_b.keys()))
        if not all_keys:
            self.comparison_col.controls.append(ft.Text("No scores found inside these runs to compare.", size=11, color=COLOR_TEXT_MUTED))
            return
            
        for key in sorted(all_keys):
            score_a = res_a.get(key, {}).get("overall_score", 0)
            score_b = res_b.get(key, {}).get("overall_score", 0)
            
            delta = 0
            if score_a > 0:
                delta = ((score_b - score_a) / score_a) * 100
                
            delta_color = COLOR_GREEN if delta > 0.5 else (COLOR_RED if delta < -0.5 else COLOR_TEXT_MUTED)
            delta_symbol = "+" if delta > 0 else ""
            delta_text = f"{delta_symbol}{delta:.1f}%" if score_a > 0 else "N/A"
            
            max_val = max(score_a, score_b, 1)
            pct_a = score_a / max_val
            pct_b = score_b / max_val
            
            row = ft.Container(
                content=ft.Column(
                    controls=[
                        ft.Row(
                            controls=[
                                ft.Text(key.upper(), size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                ft.Text(delta_text, size=12, weight=ft.FontWeight.W_900, color=delta_color),
                            ],
                            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                        ),
                        ft.Row(
                            controls=[
                                ft.Text("Run A", size=10, color=COLOR_TEXT_MUTED, width=45),
                                ft.ProgressBar(value=pct_a, color=COLOR_BLUE, bgcolor=COLOR_SURFACE, expand=True),
                                ft.Text(f"{score_a:,}", size=11, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY, width=75, text_align=ft.TextAlign.RIGHT),
                            ]
                        ),
                        ft.Row(
                            controls=[
                                ft.Text("Run B", size=10, color=COLOR_TEXT_MUTED, width=45),
                                ft.ProgressBar(value=pct_b, color=COLOR_PURPLE, bgcolor=COLOR_SURFACE, expand=True),
                                ft.Text(f"{score_b:,}", size=11, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY, width=75, text_align=ft.TextAlign.RIGHT),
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
            self.comparison_col.controls.append(row)
