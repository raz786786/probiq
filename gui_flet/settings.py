"""
VitalEngine Settings Tab — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import config
import os
import json
from engine.ai_providers import AI_PROVIDERS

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


class SettingsPage(ft.Container):

    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)
        
        self.color_options = [COLOR_ACCENT, COLOR_BLUE, COLOR_PURPLE_DARK, COLOR_AMBER, COLOR_RED]
        self.selected_color = config.ACCENT_COLOR
        self.color_circles = {}
        
        self._build_ui()
        
    def _build_ui(self):
        self.provider_dropdown = ft.Dropdown(
            label="Default AI Provider",
            options=[ft.dropdown.Option(k, v["name"]) for k, v in AI_PROVIDERS.items()],
            value=config.AI_PROVIDER,
            on_select=self._on_provider_change,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        
        self.model_dropdown = ft.Dropdown(
            label="Default AI Model",
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        self._populate_models(config.AI_PROVIDER, config.AI_MODEL)
        
        self.key_inputs = {
            "gemini": ft.TextField(label="Gemini API Key", value=config.GEMINI_API_KEY, password=True, can_reveal_password=True, expand=True, border_color=COLOR_BORDER, focused_border_color=COLOR_ACCENT, text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11), label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)),
            "groq": ft.TextField(label="Groq API Key", value=config.GROQ_API_KEY, password=True, can_reveal_password=True, expand=True, border_color=COLOR_BORDER, focused_border_color=COLOR_ACCENT, text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11), label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)),
            "openrouter": ft.TextField(label="OpenRouter API Key", value=config.OPENROUTER_API_KEY, password=True, can_reveal_password=True, expand=True, border_color=COLOR_BORDER, focused_border_color=COLOR_ACCENT, text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11), label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)),
            "nvidia": ft.TextField(label="NVIDIA API Key", value=config.NVIDIA_API_KEY, password=True, can_reveal_password=True, expand=True, border_color=COLOR_BORDER, focused_border_color=COLOR_ACCENT, text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11), label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)),
            "nova": ft.TextField(label="Nova API Key", value=config.NOVA_API_KEY, password=True, can_reveal_password=True, expand=True, border_color=COLOR_BORDER, focused_border_color=COLOR_ACCENT, text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11), label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)),
        }
        
        ai_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("AI PROVIDER & CHAT INTEGRATION", size=10, weight=ft.FontWeight.W_900, color=COLOR_ACCENT),
                    ft.Row(controls=[self.provider_dropdown, self.model_dropdown], spacing=12),
                    ft.Divider(height=1, color=COLOR_BORDER),
                    ft.Text("API CREDENTIALS & KEYS", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    self.key_inputs["gemini"],
                    self.key_inputs["groq"],
                    self.key_inputs["openrouter"],
                    self.key_inputs["nvidia"],
                    self.key_inputs["nova"],
                ],
                spacing=10,
            ),
            bgcolor=COLOR_CARD,
            padding=18,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        
        self.theme_dropdown = ft.Dropdown(
            label="Theme Mode",
            options=[
                ft.dropdown.Option("dark", "OLED Dark Mode"),
                ft.dropdown.Option("light", "Light Mode"),
            ],
            value=config.THEME,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        
        self.profile_dropdown = ft.Dropdown(
            label="User Profile Level",
            options=[
                ft.dropdown.Option("Beginner", "Beginner (Simplified UI)"),
                ft.dropdown.Option("Power User", "Power User (Standard)"),
                ft.dropdown.Option("IT Professional", "IT Professional (Advanced)"),
            ],
            value=config.USER_PROFILE,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        
        self.history_mode_dropdown = ft.Dropdown(
            label="Run Tab Reference Data",
            options=[
                ft.dropdown.Option("recent", "Most Recent Run"),
                ft.dropdown.Option("baseline", "Baseline Run"),
            ],
            value=config.RUN_TAB_HISTORY_MODE,
            expand=True,
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            label_style=ft.TextStyle(color=COLOR_TEXT_MUTED, size=11),
        )
        
        color_row = ft.Row(spacing=10)
        for col_hex in self.color_options:
            circle = self._create_color_circle(col_hex)
            color_row.controls.append(circle)
            self.color_circles[col_hex] = circle
            
        appearance_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("APPEARANCE & UI THEMING", size=10, weight=ft.FontWeight.W_900, color=COLOR_ACCENT),
                    ft.Row(controls=[self.theme_dropdown, self.profile_dropdown], spacing=12),
                    ft.Row(controls=[self.history_mode_dropdown, ft.Container(expand=True)], spacing=12),
                    ft.Divider(height=1, color=COLOR_BORDER),
                    ft.Column(
                        controls=[
                            ft.Text("Accent Color Palette", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                            color_row,
                        ],
                        spacing=6,
                    )
                ],
                spacing=10,
            ),
            bgcolor=COLOR_CARD,
            padding=18,
            border_radius=12,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        
        save_btn = ft.ElevatedButton(
            content="SAVE PREFERENCES",
            icon=ft.Icons.SAVE_ROUNDED,
            on_click=self._save_settings,
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            height=40,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
        )
        
        self.content = ft.Column(
            controls=[
                ai_card,
                appearance_card,
                ft.Row(controls=[save_btn], alignment=ft.MainAxisAlignment.END),
            ],
            spacing=16,
            scroll=ft.ScrollMode.AUTO,
        )
        
    def _create_color_circle(self, color_hex: str):
        is_selected = (color_hex == self.selected_color)
        circle = ft.Container(
            width=28,
            height=28,
            bgcolor=color_hex,
            border_radius=14,
            border=ft.Border.all(2, COLOR_TEXT_PRIMARY) if is_selected else None,
            on_click=lambda e, c=color_hex: self._select_color(c),
        )
        return circle
        
    def _select_color(self, color_hex: str):
        old_color = self.selected_color
        self.selected_color = color_hex
        
        if old_color in self.color_circles:
            self.color_circles[old_color].border = None
            if True:  # main_page always bound; safe even if child control detached
                self.color_circles[old_color].update()
            
        self.color_circles[color_hex].border = ft.Border.all(2, COLOR_TEXT_PRIMARY)
        if True:  # main_page always bound; safe even if child control detached
            self.color_circles[color_hex].update()
        
    def _on_provider_change(self, e):
        self._populate_models(self.provider_dropdown.value, None)
        if True:  # main_page always bound; safe even if child control detached
            self.model_dropdown.update()
        
    def _populate_models(self, provider_id: str, selected_model_id: str = None):
        provider = AI_PROVIDERS.get(provider_id)
        if not provider:
            return
            
        models = provider.get("models", [])
        self.model_dropdown.options = [
            ft.dropdown.Option(m["id"], f"{m['label']} ({m['tag']})") for m in models
        ]
        
        if selected_model_id and any(m["id"] == selected_model_id for m in models):
            self.model_dropdown.value = selected_model_id
        elif models:
            self.model_dropdown.value = models[0]["id"]
            
    def _save_settings(self, e):
        config.AI_PROVIDER = self.provider_dropdown.value
        config.AI_MODEL = self.model_dropdown.value
        
        config.GEMINI_API_KEY = self.key_inputs["gemini"].value
        config.GROQ_API_KEY = self.key_inputs["groq"].value
        config.OPENROUTER_API_KEY = self.key_inputs["openrouter"].value
        config.NVIDIA_API_KEY = self.key_inputs["nvidia"].value
        config.NOVA_API_KEY = self.key_inputs["nova"].value
        
        config.THEME = self.theme_dropdown.value
        config.USER_PROFILE = self.profile_dropdown.value
        config.RUN_TAB_HISTORY_MODE = self.history_mode_dropdown.value
        config.ACCENT_COLOR = self.selected_color
        
        os.environ["GEMINI_API_KEY"] = config.GEMINI_API_KEY
        os.environ["GROQ_API_KEY"] = config.GROQ_API_KEY
        os.environ["OPENROUTER_API_KEY"] = config.OPENROUTER_API_KEY
        os.environ["NVIDIA_API_KEY"] = config.NVIDIA_API_KEY
        os.environ["NOVA_API_KEY"] = config.NOVA_API_KEY
        
        api_env_path = os.path.join(config.APP_DIR, "api_keys.env")
        try:
            with open(api_env_path, "w") as f:
                f.write(f"GEMINI_API_KEY={config.GEMINI_API_KEY}\n")
                f.write(f"GROQ_API_KEY={config.GROQ_API_KEY}\n")
                f.write(f"OPENROUTER_API_KEY={config.OPENROUTER_API_KEY}\n")
                f.write(f"NVIDIA_API_KEY={config.NVIDIA_API_KEY}\n")
                f.write(f"NOVA_API_KEY={config.NOVA_API_KEY}\n")
        except:
            pass
            
        settings_path = os.path.join(config.DATA_DIR, "user_settings.json")
        data = {
            "AI_PROVIDER": config.AI_PROVIDER,
            "AI_MODEL": config.AI_MODEL,
            "GEMINI_API_KEY": config.GEMINI_API_KEY,
            "GROQ_API_KEY": config.GROQ_API_KEY,
            "OPENROUTER_API_KEY": config.OPENROUTER_API_KEY,
            "NVIDIA_API_KEY": config.NVIDIA_API_KEY,
            "NOVA_API_KEY": config.NOVA_API_KEY,
            "THEME": config.THEME,
            "USER_PROFILE": config.USER_PROFILE,
            "RUN_TAB_HISTORY_MODE": config.RUN_TAB_HISTORY_MODE,
            "ACCENT_COLOR": config.ACCENT_COLOR
        }
        
        try:
            with open(settings_path, 'w') as f:
                json.dump(data, f, indent=2)
        except Exception as ex:
            if True:  # main_page always bound; safe even if child control detached
                _show(self.main_page, ft.SnackBar(content=ft.Text(f"Failed to save settings: {ex}"), open=True))
            return

        # Apply the new palette + theme mode (rebuilds pages so tokens refresh)
        shell = getattr(self, "shell", None)
        if shell is not None and hasattr(shell, "rebuild_theme"):
            try:
                shell.rebuild_theme(config.THEME)
                self.main_page.update()
            except Exception:
                pass
        
        dlg = ft.AlertDialog(
            title=ft.Text("Settings Saved", color=COLOR_TEXT_PRIMARY),
            content=ft.Text("Your configuration has been updated successfully.", color=COLOR_TEXT_MUTED),
            bgcolor=COLOR_CARD,
            actions=[
                ft.TextButton("OK", on_click=lambda e: _close(self.main_page, dlg)),
            ],
        )
        if True:  # main_page always bound; safe even if child control detached
            _show(self.main_page, dlg)
            self.main_page.update()
