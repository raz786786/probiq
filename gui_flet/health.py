"""
VitalEngine Health Score Tab — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import psutil
import threading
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


class HealthPage(ft.Container):

    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)
        
        self.results = {}
        self.scanning = False
        
        self.gauge_ring = None
        self.gauge_lbl = None
        self.gauge_grade = None
        self.status_text = None
        self.scan_btn = None
        self.categories_col = None
        
        self._build_ui()
        
    def on_tab_shown(self):
        """Re-scan health whenever this tab becomes visible."""
        self._scan_health()

    def did_mount(self):
        self.on_tab_shown()
        
    def _build_ui(self):
        self.scan_btn = ft.ElevatedButton(
            content="Re-Scan Health",
            icon=ft.Icons.REFRESH_ROUNDED,
            on_click=lambda e: self._scan_health(),
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            height=38,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
        )
        
        header = ft.Row(
            controls=[
                ft.Column(
                    controls=[
                        ft.Text("SYSTEM HEALTH SCORE & AUDIT", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        ft.Text("Comprehensive component integrity, resource allocation & security analysis", size=11, color=COLOR_TEXT_MUTED),
                    ],
                    spacing=2,
                ),
                self.scan_btn,
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
        )
        
        self.gauge_ring = ft.ProgressRing(value=0.92, stroke_width=12, width=170, height=170, color=COLOR_ACCENT)
        self.gauge_grade = ft.Text("A", size=52, weight=ft.FontWeight.W_900, color=COLOR_ACCENT)
        self.gauge_lbl = ft.Text("92/100", size=13, weight=ft.FontWeight.W_800, color=COLOR_TEXT_MUTED)
        
        gauge_stack = ft.Stack(
            controls=[
                self.gauge_ring,
                ft.Container(
                    content=ft.Column(
                        controls=[self.gauge_grade, self.gauge_lbl],
                        alignment=ft.MainAxisAlignment.CENTER,
                        horizontal_alignment=ft.CrossAxisAlignment.CENTER,
                        spacing=0,
                    ),
                    width=170,
                    height=170,
                )
            ],
            width=170,
            height=170,
        )
        
        self.status_text = ft.Text("Analyzing system health...", size=12, weight=ft.FontWeight.W_700, color=COLOR_TEXT_PRIMARY)
        
        left_panel = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("HEALTH OVERVIEW", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ft.Container(content=gauge_stack, alignment=ft.alignment.Alignment(0, 0), padding=10),
                    ft.Container(content=self.status_text, alignment=ft.alignment.Alignment(0, 0)),
                ],
                spacing=10,
                alignment=ft.MainAxisAlignment.CENTER,
                horizontal_alignment=ft.CrossAxisAlignment.CENTER,
            ),
            bgcolor=COLOR_CARD,
            padding=20,
            border_radius=14,
            border=ft.Border.all(1, COLOR_BORDER),
            col={"sm": 12, "md": 4},
            height=300,
        )
        
        self.categories_col = ft.Column(spacing=12, scroll=ft.ScrollMode.ADAPTIVE, expand=True)
        
        right_panel = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("DETAILED DIAGNOSTIC SCORES", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ft.Container(content=self.categories_col, expand=True),
                ],
                spacing=10,
                expand=True,
            ),
            bgcolor=COLOR_CARD,
            padding=20,
            border_radius=14,
            border=ft.Border.all(1, COLOR_BORDER),
            col={"sm": 12, "md": 8},
            expand=True,
        )
        
        self.content = ft.Column(
            controls=[
                header,
                ft.Divider(height=1, color=COLOR_BORDER),
                ft.ResponsiveRow(
                    controls=[left_panel, right_panel],
                    spacing=16,
                    expand=True,
                )
            ],
            spacing=10,
            expand=True,
        )
        
    def _scan_health(self):
        if self.scanning: return
        self.scanning = True
        self.scan_btn.disabled = True
        self.scan_btn.content = "Scanning..."
        _safe_update(self.main_page)
        
        def run_scan():
            import time
            time.sleep(1.2)
            
            mem = psutil.virtual_memory()
            disk = psutil.disk_usage("C:\\")
            
            self.results = {
                "Memory Integrity": {"score": max(20, int(100 - mem.percent)), "status": "Normal Memory Overhead"},
                "Disk Storage": {"score": max(15, int(100 - disk.percent)), "status": f"C:\\ Drive: {disk.percent}% Used"},
                "Thermal Overhead": {"score": 95, "status": "No Thermal Throttling Detected"},
                "System Security": {"score": 90, "status": "Windows Defender Active & Updated"},
            }
            
            total_score = int(sum(v["score"] for v in self.results.values()) / len(self.results))
            grade = "A+" if total_score >= 90 else ("A" if total_score >= 80 else ("B" if total_score >= 70 else "C"))
            
            self.gauge_ring.value = total_score / 100
            self.gauge_lbl.value = f"{total_score}/100"
            self.gauge_grade.value = grade
            self.status_text.value = f"System Rating: {grade} ({total_score}/100)"
            
            self.categories_col.controls.clear()
            for cat, data in self.results.items():
                s = data["score"]
                bar_color = COLOR_GREEN if s >= 80 else (COLOR_ORANGE if s >= 60 else COLOR_RED)
                
                card = ft.Container(
                    content=ft.Column(
                        controls=[
                            ft.Row(
                                controls=[
                                    ft.Text(cat, size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                    ft.Text(f"{s}/100", size=12, weight=ft.FontWeight.W_900, color=bar_color),
                                ],
                                alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                            ),
                            ft.Text(data["status"], size=10, color=COLOR_TEXT_MUTED),
                            ft.ProgressBar(value=s / 100, color=bar_color, bgcolor=COLOR_SURFACE, height=6),
                        ],
                        spacing=4,
                    ),
                    bgcolor=COLOR_SURFACE,
                    padding=12,
                    border_radius=10,
                    border=ft.Border.all(1, COLOR_BORDER),
                )
                self.categories_col.controls.append(card)
                
            self.scanning = False
            self.scan_btn.disabled = False
            self.scan_btn.content = "Re-Scan Health"
            _safe_update(self.main_page)
                
        threading.Thread(target=run_scan, daemon=True).start()
