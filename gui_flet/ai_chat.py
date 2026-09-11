"""
VitalEngine AI Chat Page — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config
import threading
from engine.ai_chat_engine import AIChatEngine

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


class AIChatPage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)

        # Pull hardware data from the shared cache (no re-scan here)
        hw_data = shell.get_hardware_data() if hasattr(shell, "get_hardware_data") else {}
        self.engine = AIChatEngine(hardware_data=hw_data)
        
        self.chat_history = None
        self.input_field = None
        self.send_btn = None
        
        self._build_ui()
        
    def _build_ui(self):
        self.chat_history = ft.Column(spacing=12, scroll=ft.ScrollMode.ADAPTIVE, expand=True)
        
        self._add_message(
            "model", 
            "Hello! I am your AI Hardware Diagnostic Copilot. I have analyzed your system specs.\n"
            "How can I assist you with performance tuning, component diagnostics, or upgrade advice?"
        )
        
        suggestions = [
            "Why is my RAM utilization high?",
            "How can I optimize GPU render performance?",
            "Explain my CPU architecture",
            "Is my storage temperature within safety bounds?"
        ]
        
        suggested_row = ft.Row(spacing=8, scroll=ft.ScrollMode.ADAPTIVE)
        for s in suggestions:
            chip = ft.Container(
                content=ft.Text(s, size=10, weight=ft.FontWeight.W_700, color=COLOR_ACCENT),
                padding=ft.Padding.symmetric(horizontal=12, vertical=6),
                border_radius=8,
                bgcolor=COLOR_ACCENT_SOFT,
                border=ft.Border.all(1, COLOR_ACCENT_GLOW),
                on_click=lambda e, query=s: self._send_query(query),
            )
            suggested_row.controls.append(chip)
            
        self.input_field = ft.TextField(
            hint_text="Ask a hardware or diagnostic question...",
            expand=True,
            on_submit=lambda e: self._send_query(self.input_field.value),
            content_padding=ft.Padding.symmetric(vertical=10, horizontal=14),
            border_radius=10,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=12),
        )
        
        self.send_btn = ft.IconButton(
            icon=ft.Icons.SEND_ROUNDED,
            icon_color=COLOR_ACCENT,
            on_click=lambda e: self._send_query(self.input_field.value),
            height=42,
            width=42,
        )
        
        input_panel = ft.Row(
            controls=[self.input_field, self.send_btn],
            spacing=10,
        )
        
        self.content = ft.Column(
            controls=[
                ft.Text("AI DIAGNOSTIC COPILOT", size=15, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                ft.Text("Ask questions about hardware issues, benchmarks, or recommended component upgrades", size=11, color=COLOR_TEXT_MUTED),
                ft.Divider(height=1, color=COLOR_BORDER),
                ft.Container(content=self.chat_history, expand=True, padding=ft.Padding.only(bottom=10)),
                suggested_row,
                ft.Container(height=4),
                input_panel
            ],
            expand=True,
            spacing=10,
        )
        
    def _send_query(self, query: str):
        query = query.strip()
        if not query: return
        
        self.input_field.value = ""
        self._add_message("user", query)
        _safe_update(self.main_page)
        
        loader = ft.Row(
            controls=[
                ft.Container(
                    content=ft.Text("✦", size=14, color=COLOR_ACCENT),
                    width=28,
                    height=28,
                    border_radius=6,
                    bgcolor=COLOR_ACCENT_SOFT,
                    alignment=ft.alignment.Alignment(0, 0),
                ),
                ft.ProgressRing(width=16, height=16, stroke_width=2, color=COLOR_ACCENT),
            ],
            spacing=12,
        )
        self.chat_history.controls.append(loader)
        _safe_update(self.main_page)
        
        def job():
            try:
                result = self.engine.send_message(query)
                response = result.get("response", "(no response)")
                tools = result.get("tools", [])
                if tools:
                    tool_lines = "\n".join(f"🛠 {t['name']}" for t in tools)
                    response = f"{response}\n\nSuggested tools:\n{tool_lines}"
            except Exception as e:
                response = f"❌ AI Error: {e}"

            try:
                self.chat_history.controls.pop()
            except Exception:
                pass
            self._add_message("model", response)
            _safe_update(self.main_page)
            
        threading.Thread(target=job, daemon=True).start()
        
    def _add_message(self, role: str, text: str):
        is_user = (role == "user")
        avatar = "👤" if is_user else "✦"
        # Defensive: if a prior PySide-side history ever contains a non-string
        # payload (e.g. an attached image part), render a friendly placeholder.
        if not isinstance(text, str):
            text = "🖼️  Image / file attachment (visible in the PySide app)"
        
        bubble = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Container(
                        content=ft.Text(avatar, size=13, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                        width=30,
                        height=30,
                        border_radius=8,
                        bgcolor=COLOR_BLUE if is_user else COLOR_ACCENT,
                        alignment=ft.alignment.Alignment(0, 0),
                    ),
                    ft.Column(
                        controls=[
                            ft.Text("You" if is_user else "AI Assistant", size=10, weight=ft.FontWeight.W_800, color=COLOR_TEXT_MUTED),
                            ft.Text(text, size=12, color=COLOR_TEXT_PRIMARY, selectable=True, width=680),
                        ],
                        spacing=3,
                        expand=True,
                    )
                ],
                alignment=ft.MainAxisAlignment.START,
                vertical_alignment=ft.CrossAxisAlignment.START,
                spacing=12,
            ),
            bgcolor=COLOR_SURFACE if is_user else COLOR_CARD,
            padding=14,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        self.chat_history.controls.append(bubble)
