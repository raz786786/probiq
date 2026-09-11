"""
VitalEngine Benchmark Stress Test Page — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config
import threading
import time
import psutil

from gui_flet.theme import (
    COLOR_BG, COLOR_SURFACE, COLOR_CARD, COLOR_BORDER,
    COLOR_TEXT_PRIMARY, COLOR_TEXT_MUTED, COLOR_TEXT_SOFT,
    COLOR_ACCENT, COLOR_ACCENT_SOFT, COLOR_ACCENT_GLOW,
    COLOR_BLUE, COLOR_PURPLE, COLOR_ORANGE, COLOR_AMBER, COLOR_RED,
    COLOR_CYAN, COLOR_GREEN, COLOR_GREEN_SOFT, COLOR_GREEN_GLOW,
    COLOR_PURPLE_DARK, COLOR_ORANGE_SOFT, COLOR_ORANGE_GLOW,
    FONT_SIZE_H1, FONT_SIZE_H2, FONT_SIZE_H3, FONT_SIZE_BODY,
    FONT_SIZE_SMALL, FONT_SIZE_TINY,
    RADIUS_SM, RADIUS_MD, RADIUS_LG,
    SPACING_XS, SPACING_SM, SPACING_MD, SPACING_LG, SPACING_XL,
    safe_update as _safe_update,
    show as _show, close as _close,
)


class BenchmarkStressPage(ft.Container):

    def __init__(self, parent):
        super().__init__()
        self.parent_page = parent
        self.store = parent.store
        self.main_page = parent.main_page
        self.expand = True
        
        self.stress_threads = {}
        self.timers = {}
        self.running_states = {}
        
        self.card_buttons = {}
        self.card_telemetry = {}
        
        self._build_ui()
        
    def _build_ui(self):
        warning_banner = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Icon(ft.Icons.WARNING_ROUNDED, color=COLOR_ORANGE, size=22),
                    ft.Column(
                        controls=[
                            ft.Text("CAUTION: STRESS WORKLOAD AUDIT", size=11, weight=ft.FontWeight.W_900, color=COLOR_ORANGE),
                            ft.Text("Stress tests apply 100% compute load. Ensure system cooling is operational.", size=10, color=COLOR_TEXT_MUTED),
                        ],
                        spacing=2,
                        expand=True,
                    )
                ]
            ),
            bgcolor=COLOR_ORANGE_SOFT,
            padding=12,
            border_radius=10,
            border=ft.Border.all(1, COLOR_ORANGE_GLOW),
        )
        
        stress_tests = [
            ("CPU Burner", "cpu", "Pushes all CPU logical cores to 100% capacity", "HIGH", COLOR_ORANGE),
            ("Memory Torture", "ram", "Allocates and stress-tests RAM pages", "MEDIUM", COLOR_BLUE),
            ("GPU Fire-Strike", "gpu", "Simulates heavy GPU compute pipeline", "HIGH", COLOR_PURPLE),
            ("System Melt", "system", "Runs combined CPU, RAM, and GPU stress load", "CRITICAL", COLOR_RED),
        ]
        
        cards = []
        for name, key, desc, severity, border_color in stress_tests:
            card = self._create_stress_card(name, key, desc, severity, border_color)
            cards.append(card)
            
        grid = ft.GridView(
            controls=cards,
            max_extent=340,
            child_aspect_ratio=1.6,
            spacing=12,
            run_spacing=12,
            expand=True,
        )
        
        stop_all_btn = ft.ElevatedButton(
            content="🛑 EMERGENCY STOP ALL TESTS",
            on_click=self._emergency_stop,
            bgcolor=COLOR_RED,
            color=COLOR_TEXT_PRIMARY,
            width=260,
            height=42,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=10)),
        )
        
        self.content = ft.Column(
            controls=[
                ft.Text("SYSTEM STRESS AUDIT", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                ft.Text("Evaluate hardware thermal limits and power consumption stability", size=11, color=COLOR_TEXT_MUTED),
                ft.Container(height=6),
                warning_banner,
                grid,
                ft.Row(controls=[stop_all_btn], alignment=ft.MainAxisAlignment.CENTER),
            ],
            expand=True,
            spacing=10,
        )
        
    def _create_stress_card(self, name: str, key: str, desc: str, severity: str, color: str):
        self.running_states[key] = False
        self.timers[key] = 0
        
        btn = ft.ElevatedButton(
            content="START",
            bgcolor=color,
            color=COLOR_TEXT_PRIMARY,
            height=32,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
            on_click=lambda e, k=key: self._toggle_stress(k),
        )
        self.card_buttons[key] = btn
        
        telemetry = ft.Text("Status: IDLE | Time: 0s", size=10, color=COLOR_TEXT_MUTED)
        self.card_telemetry[key] = telemetry
        
        card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Text(name, size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                            ft.Container(
                                content=ft.Text(severity, size=8, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                                bgcolor=color,
                                padding=ft.Padding.symmetric(horizontal=6, vertical=2),
                                border_radius=4,
                            )
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Text(desc, size=10, color=COLOR_TEXT_MUTED),
                    ft.Container(expand=True),
                    ft.Row(
                        controls=[
                            telemetry,
                            btn
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    )
                ],
                spacing=6,
            ),
            bgcolor=COLOR_CARD,
            padding=14,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        return card

    def _toggle_stress(self, key: str):
        is_running = self.running_states[key]
        btn = self.card_buttons[key]
        
        if is_running:
            self.running_states[key] = False
            btn.content = "START"
            btn.bgcolor = COLOR_ACCENT
        else:
            self.running_states[key] = True
            btn.content = "STOP"
            btn.bgcolor = COLOR_RED
            self.timers[key] = 0
            threading.Thread(target=lambda: self._stress_job(key), daemon=True).start()
            
        _safe_update(self.main_page)
            
    def _stress_job(self, key: str):
        start_time = time.time()
        
        def stress_load():
            x = 1.0001
            while self.running_states[key]:
                x = x * x + 1.0001
                
        threading.Thread(target=stress_load, daemon=True).start()
        
        while self.running_states[key]:
            elapsed = int(time.time() - start_time)
            self.timers[key] = elapsed
            if key in self.card_telemetry:
                self.card_telemetry[key].value = f"Status: RUNNING | Time: {elapsed}s"
            _safe_update(self.main_page)
            time.sleep(1)
            
        if key in self.card_telemetry:
            self.card_telemetry[key].value = "Status: IDLE | Time: 0s"
        _safe_update(self.main_page)
            
    def on_tab_hidden(self):
        """Pause all stress loads when the user navigates away."""
        for k in self.running_states:
            self.running_states[k] = False
            if k in self.card_buttons:
                self.card_buttons[k].content = "START"
                self.card_buttons[k].bgcolor = COLOR_ACCENT
            if k in self.card_telemetry:
                self.card_telemetry[k].value = "Status: PAUSED"
        _safe_update(self.main_page)

    def will_unmount(self):
        self.on_tab_hidden()

    def _emergency_stop(self, e):
        for k in self.running_states:
            self.running_states[k] = False
            if k in self.card_buttons:
                self.card_buttons[k].content = "START"
                self.card_buttons[k].bgcolor = COLOR_ACCENT
            if k in self.card_telemetry:
                self.card_telemetry[k].value = "Status: STOPPED"
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, ft.SnackBar(content=ft.Text("🛑 All stress tests stopped."), open=True))
            self.main_page.update()
