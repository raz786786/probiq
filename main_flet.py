"""
VitalEngine - Flet Edition Entry Point
"""

import sys
import os
import multiprocessing

# Add project root to path
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import flet as ft
import config
from gui_flet.shell import VitalEngineShell
from gui_flet import theme as th

def main(page: ft.Page):
    # Load configuration settings
    config.load_user_settings()

    # Apply the active palette to the design-token module (dark/light)
    th.apply_theme(config.THEME)

    # Configure main window properties
    page.title = f"{config.APP_NAME} v{config.APP_VERSION}"
    page.window.width = 1280
    page.window.height = 820
    page.window.min_width = 1050
    page.window.min_height = 700
    page.window.maximized = True
    page.padding = 0
    page.spacing = 0
    page.expand = True

    # Register the UI font (Plus Jakarta Sans) and the telemetry mono font
    # (Fira Code). If a font can't be fetched the client silently falls back
    # to its default family.
    page.fonts = {
        th.FONT_FAMILY: "https://raw.githubusercontent.com/google/fonts/main/ofl/plusjakartasans/PlusJakartaSans%5Bwght%5D.ttf",
        th.FONT_MONO: "https://raw.githubusercontent.com/google/fonts/main/ofl/firacode/FiraCode%5Bwght%5D.ttf",
    }

    # Theme configuration
    page.theme_mode = ft.ThemeMode.DARK if config.THEME == "dark" else ft.ThemeMode.LIGHT

    # Apply accent color settings
    accent = config.ACCENT_COLOR
    page.theme = ft.Theme(
        color_scheme_seed=accent,
        use_material3=True,
        font_family=th.FONT_FAMILY,
    )
    page.dark_theme = ft.Theme(
        color_scheme_seed=accent,
        use_material3=True,
        font_family=th.FONT_FAMILY,
    )

    # Instantiate navigation shell
    shell = VitalEngineShell(page)
    page.add(shell)
    shell._select_tab("dashboard")
    page.update()

if __name__ == "__main__":
    multiprocessing.freeze_support()
    try:
        multiprocessing.set_start_method('spawn', force=True)
    except RuntimeError:
        pass

    ft.run(main)
