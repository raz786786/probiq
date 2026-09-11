"""
VitalEngine Benchmark Run Page — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config
import threading
import time
from engine.benchmark_runner import BenchmarkRunner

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


class BenchmarkRunPage(ft.Container):
    def __init__(self, parent):
        super().__init__()
        self.parent_page = parent
        self.store = parent.store
        self.main_page = parent.main_page
        self.expand = True
        
        self.selected_components = set(["CPU", "GPU", "RAM", "SSD", "System"])
        self.cards = {}
        
        self.run_btn = None
        self.progress_bar = None
        self.progress_lbl = None
        self.overall_score_lbl = None
        self.overall_grade_lbl = None
        self.overall_tier_lbl = None
        
        self.running = False
        self._build_ui()
        
    def _build_ui(self):
        components = [
            ("CPU Benchmark", "CPU", "Multi-core floating point arithmetic & encryption", ft.Icons.MEMORY_ROUNDED),
            ("GPU Benchmark", "GPU", "ModernGL offscreen compute & vertex fill rate", ft.Icons.MONITOR_ROUNDED),
            ("RAM Benchmark", "RAM", "Memory bandwidth, latency & throughput", ft.Icons.ALIGN_HORIZONTAL_LEFT_ROUNDED),
            ("Storage Benchmark", "SSD", "Sequential & random I/O read/write performance", ft.Icons.STORAGE_ROUNDED),
            ("Full System Combo", "System", "Composite full system benchmark score", ft.Icons.COMPUTER_ROUNDED),
        ]
        
        card_views = []
        for name, key, desc, icon in components:
            card = self._create_toggle_card(name, key, desc, icon)
            card_views.append(card)
            self.cards[key] = card
            
        cards_grid = ft.GridView(
            controls=card_views,
            max_extent=320,
            child_aspect_ratio=1.4,
            spacing=14,
            run_spacing=14,
            expand=True,
        )
        
        # ── 2. FOOTER SCORE BAR ───────────────────────────────────────────────
        self.overall_grade_lbl = ft.Text("?", size=22, weight=ft.FontWeight.W_900, color=COLOR_ACCENT)
        grade_circle = ft.Container(
            content=self.overall_grade_lbl,
            width=48,
            height=48,
            alignment=ft.alignment.Alignment(0, 0),
            border_radius=24,
            bgcolor=COLOR_ACCENT_SOFT,
            border=ft.Border.all(2, COLOR_ACCENT),
        )
        
        self.overall_score_lbl = ft.Text("No Benchmark Data", size=20, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY)
        self.overall_tier_lbl = ft.Text("Run a benchmark suite to measure compute score", size=11, color=COLOR_TEXT_MUTED)
        
        self.run_btn = ft.ElevatedButton(
            content="START BENCHMARK",
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            width=200,
            height=42,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=10)),
            on_click=self._start_benchmark,
        )
        
        self.progress_bar = ft.ProgressBar(value=0, color=COLOR_ACCENT, bgcolor=COLOR_CARD, visible=False, width=200)
        self.progress_lbl = ft.Text("", size=11, color=COLOR_TEXT_MUTED, visible=False)
        
        footer = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Row(
                        controls=[
                            grade_circle,
                            ft.Column(
                                controls=[self.overall_score_lbl, self.overall_tier_lbl],
                                spacing=2,
                            )
                        ],
                        spacing=14,
                    ),
                    ft.Column(
                        controls=[self.run_btn, self.progress_bar, self.progress_lbl],
                        horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                        spacing=6,
                    )
                ],
                alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            ),
            bgcolor=COLOR_CARD,
            padding=16,
            border_radius=14,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        
        self.content = ft.Column(
            controls=[
                ft.Text("HARDWARE BENCHMARK SUITE", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                ft.Text("Select target components and measure absolute hardware performance", size=11, color=COLOR_TEXT_MUTED),
                ft.Container(height=6),
                cards_grid,
                footer,
            ],
            expand=True,
            spacing=10,
        )
        
    def _create_toggle_card(self, name: str, key: str, desc: str, icon: str):
        is_selected = (key in self.selected_components)
        
        card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Row(
                                controls=[
                                    ft.Icon(icon, size=18, color=COLOR_ACCENT if is_selected else COLOR_TEXT_MUTED),
                                    ft.Text(name, size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                ],
                                spacing=8,
                            ),
                            ft.Checkbox(
                                value=is_selected,
                                active_color=COLOR_ACCENT,
                                on_change=lambda e, k=key: self._on_card_toggled(k, e.control.value),
                            )
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Text(desc, size=10, color=COLOR_TEXT_MUTED, max_lines=2),
                    ft.Container(expand=True),
                    ft.Row(
                        controls=[
                            ft.Text("Previous Score:", size=9, color=COLOR_TEXT_MUTED),
                            ft.Row(
                                controls=[
                                    ft.Text("No data", size=11, weight=ft.FontWeight.W_700, color=COLOR_TEXT_PRIMARY, key="score"),
                                    ft.Text("", size=10, weight=ft.FontWeight.W_800, color=COLOR_ACCENT, key="grade"),
                                ],
                                spacing=4,
                            )
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    )
                ],
                spacing=6,
            ),
            bgcolor=COLOR_CARD,
            padding=14,
            border_radius=12,
            border=ft.Border.all(1.5, COLOR_ACCENT if is_selected else COLOR_BORDER),
        )
        return card

    def on_tab_shown(self):
        self._load_reference_scores()
        _safe_update(self.main_page)

    def did_mount(self):
        self.on_tab_shown()

    def _on_card_toggled(self, key: str, value: bool):
        if value:
            self.selected_components.add(key)
        else:
            self.selected_components.discard(key)
            
        card = self.cards[key]
        card.border = ft.Border.all(1.5, COLOR_ACCENT if value else COLOR_BORDER)
        card.content.controls[0].controls[0].controls[0].color = COLOR_ACCENT if value else COLOR_TEXT_MUTED
        _safe_update(self.main_page)

    def _load_reference_scores(self):
        ref_mode = getattr(config, 'RUN_TAB_HISTORY_MODE', 'recent')
        if ref_mode == "baseline":
            ref_data = self.store.history.get_all_baselines()
        else:
            ref_data = self.store.history.get_latest_per_component()
            
        for key, card in self.cards.items():
            comp_data = ref_data.get(key, {})
            ref_score = comp_data.get("overall_score", 0) if ref_mode == "baseline" else comp_data.get("score", 0)
            ref_grade = comp_data.get("grade", "?")
            
            score_row = card.content.controls[3].controls[1]
            score_lbl = score_row.controls[0]
            grade_lbl = score_row.controls[1]
            
            if ref_score > 0:
                score_lbl.value = f"{ref_score:,}"
                grade_lbl.value = f"({ref_grade})"
                grade_lbl.color = COLOR_ACCENT
            else:
                score_lbl.value = "No data"
                grade_lbl.value = ""
                
        _safe_update(self.main_page)

    def _start_benchmark(self, e):
        if self.running: return
        if not self.selected_components:
            if True:  # main_page always bound; safe even if child control detached
                _show(self.main_page, ft.SnackBar(content=ft.Text("⚠️ Select at least one component to benchmark."), open=True))
            return
            
        self.running = True
        self.run_btn.visible = False
        self.progress_bar.visible = True
        self.progress_lbl.visible = True
        self.progress_bar.value = 0
        self.progress_lbl.value = "Initializing test engines..."
        _safe_update(self.main_page)
        
        def run_job():
            runner = BenchmarkRunner(progress_callback=self._update_progress)
            results = runner.run_all(list(self.selected_components))
            self.store.add_run(results)
            self._on_benchmark_done(results)
            
        threading.Thread(target=run_job, daemon=True).start()
        
    def _update_progress(self, msg: str, pct: int):
        self.progress_bar.value = pct / 100
        self.progress_lbl.value = f"[{pct}%] {msg}"
        _safe_update(self.main_page)
        
    def _on_benchmark_done(self, results: dict):
        self.running = False
        self.run_btn.visible = True
        self.progress_bar.visible = False
        self.progress_lbl.visible = False
        
        summary = results.get("summary", {})
        score = summary.get("overall_avg", 0)
        grade = summary.get("overall_grade", "?")
        tier = summary.get("overall_tier", "Standard")
        
        self.overall_score_lbl.value = f"Score: {score:,}"
        self.overall_grade_lbl.value = grade
        self.overall_tier_lbl.value = f"Performance Tier: {tier}"
        
        self._load_reference_scores()
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, ft.SnackBar(content=ft.Text("✓ Benchmark completed successfully!"), open=True))
            _safe_update(self.main_page)
