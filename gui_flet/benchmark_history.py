"""
VitalEngine Benchmark History Page — Flet Edition (Bento UI/UX Pro Max)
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


class BenchmarkHistoryPage(ft.Container):

    def __init__(self, parent):
        super().__init__()
        self.parent_page = parent
        self.store = parent.store
        self.main_page = parent.main_page
        self.expand = True
        
        self.active_filter = "All Components"
        self.stats_row = None
        self.chart = None
        self.timeline = None
        self.filter_chips_row = None
        
        self._build_ui()
        self._load_history()

    def on_tab_shown(self):
        self._load_history()

    def did_mount(self):
        self.on_tab_shown()
        
    def _build_ui(self):
        filters = ["All Components", "CPU", "GPU", "RAM", "Storage"]
        self.filter_chips_row = ft.Row(spacing=8)
        self._build_filter_chips(filters)
        
        self.stats_row = ft.Row(spacing=12)
        
        self.chart_container = ft.Row(
            controls=[],
            alignment=ft.MainAxisAlignment.START,
            vertical_alignment=ft.CrossAxisAlignment.END,
            spacing=6,
            scroll=ft.ScrollMode.ADAPTIVE,
            expand=True,
        )
        
        y_axis = ft.Column(
            controls=[
                ft.Text("100k", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("50k", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("0k", size=9, color=COLOR_TEXT_MUTED),
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            height=130,
        )
        
        self.chart = ft.Container(
            content=ft.Row(
                controls=[
                    y_axis,
                    ft.VerticalDivider(width=1, color=COLOR_BORDER),
                    self.chart_container,
                ],
                spacing=10,
                expand=True,
                vertical_alignment=ft.CrossAxisAlignment.END,
            ),
            height=150,
            padding=ft.Padding.symmetric(vertical=10, horizontal=12),
            border=ft.Border.all(1, COLOR_BORDER),
            border_radius=10,
            bgcolor=COLOR_BG,
            expand=True,
        )
        
        chart_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("HISTORICAL PERFORMANCE TRENDS", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ft.Container(content=self.chart, height=180, padding=ft.Padding.only(top=8)),
                ]
            ),
            bgcolor=COLOR_CARD,
            padding=16,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        
        self.timeline = ft.Column(spacing=8, scroll=ft.ScrollMode.ADAPTIVE, expand=True)
        
        self.content = ft.Column(
            controls=[
                ft.Row(
                    controls=[
                        ft.Text("RUN HISTORY & TIMELINE", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        self.filter_chips_row
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                ),
                self.stats_row,
                chart_card,
                ft.Text("TIMELINE LOGS", size=11, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                ft.Divider(height=1, color=COLOR_BORDER),
                self.timeline,
            ],
            spacing=12,
            expand=True,
        )
        
    def _build_filter_chips(self, filters):
        self.filter_chips_row.controls.clear()
        for f in filters:
            is_active = (f == self.active_filter)
            btn = ft.Container(
                content=ft.Text(f, size=10, weight=ft.FontWeight.W_800 if is_active else ft.FontWeight.W_600,
                                color=COLOR_TEXT_PRIMARY if is_active else COLOR_TEXT_MUTED),
                padding=ft.Padding.symmetric(horizontal=10, vertical=6),
                border_radius=8,
                bgcolor=COLOR_ACCENT_SOFT if is_active else None,
                border=ft.Border.all(1, COLOR_ACCENT_GLOW) if is_active else ft.Border.all(1, COLOR_BORDER),
                on_click=lambda e, filter_name=f: self._set_filter(filter_name),
            )
            self.filter_chips_row.controls.append(btn)
            
    def _set_filter(self, name: str):
        self.active_filter = name
        self._build_filter_chips(["All Components", "CPU", "GPU", "RAM", "Storage"])
        self._load_history()
        _safe_update(self.main_page)
        
    def _load_history(self):
        self.timeline.controls.clear()
        self.stats_row.controls.clear()
        
        filter_str = self.active_filter if self.active_filter != "All Components" else "all"
        runs = self.store.history.get_recent_runs(None if filter_str == "all" else filter_str, limit=50)
        
        total_runs = len(runs)
        avg_score = sum(r['score'] for r in runs) / total_runs if total_runs else 0
        best_run = max(runs, key=lambda x: x['score']) if runs else None
        worst_run = min(runs, key=lambda x: x['score']) if runs else None
        
        self.stats_row.controls.append(self._create_stat_card("Total Runs", str(total_runs)))
        self.stats_row.controls.append(self._create_stat_card("Average Score", f"{int(avg_score):,}"))
        self.stats_row.controls.append(self._create_stat_card("Best Score", f"{best_run['score']:,}" if best_run else "N/A", best_run['date'][:10] if best_run else None))
        self.stats_row.controls.append(self._create_stat_card("Worst Score", f"{worst_run['score']:,}" if worst_run else "N/A", worst_run['date'][:10] if worst_run else None))
        
        self.chart_container.controls.clear()
        sorted_runs = sorted(runs, key=lambda x: x["date"])
        max_score = max([r["score"] for r in sorted_runs], default=100000)
        max_score = max(max_score, 100)
        
        for r in sorted_runs:
            val = r["score"]
            h = max(4, int((val / max_score) * 120))
            bar = ft.Container(
                width=12,
                height=h,
                bgcolor=COLOR_ACCENT,
                border_radius=2,
                tooltip=f"{r['component']}: {val:,} ({r['date'][:10]})",
            )
            self.chart_container.controls.append(bar)
        
        if not runs:
            self.timeline.controls.append(
                ft.Container(
                    content=ft.Text("No benchmark history found for this category.", size=11, color=COLOR_TEXT_MUTED),
                    padding=16,
                    alignment=ft.alignment.Alignment(0, 0),
                )
            )
            return
            
        for r in runs:
            row = ft.Container(
                content=ft.Row(
                    controls=[
                        ft.Column(
                            controls=[
                                ft.Text(f"{r['component']} Benchmark", size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                ft.Text(r["date"], size=10, color=COLOR_TEXT_MUTED),
                            ],
                            spacing=2,
                        ),
                        ft.Row(
                            controls=[
                                ft.Text(f"{r['score']:,}", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                                ft.Container(
                                    content=ft.Text(r["grade"], size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                                    bgcolor=COLOR_ACCENT,
                                    width=24,
                                    height=24,
                                    alignment=ft.alignment.Alignment(0, 0),
                                    border_radius=12,
                                )
                            ],
                            spacing=10,
                        )
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                ),
                bgcolor=COLOR_CARD,
                padding=12,
                border_radius=10,
                border=ft.Border.all(1, COLOR_BORDER),
            )
            self.timeline.controls.append(row)
            
    def _create_stat_card(self, title: str, val: str, subtitle: str = None):
        return ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text(title.upper(), size=9, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ft.Text(val, size=16, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                    ft.Text(subtitle if subtitle else "", size=9, color=COLOR_TEXT_MUTED) if subtitle else ft.Container(),
                ],
                spacing=2,
            ),
            bgcolor=COLOR_CARD,
            padding=12,
            border_radius=10,
            border=ft.Border.all(1, COLOR_BORDER),
            expand=True,
        )
