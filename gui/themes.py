"""
QSS Themes for VITALENGINE PySide6 UI
Modern "Mica + Clean Card" design language.

NOTE: All existing color-dict keys and QSS class/object names are preserved so
every tab (dashboard, benchmark, network, diagnostics, settings, ...) keeps
working. New tokens are additive only.
"""

# ─────────────────────────────────────────────────────────────────────────────
# DESIGN TOKENS
# ─────────────────────────────────────────────────────────────────────────────

DARK_COLORS = {
    # Base surfaces (deep, blue-tinted neutral — Windows 11 Mica feel)
    "bg_main": "#0B0E14",
    "bg_sidebar": "#0E1219",
    "bg_card": "#141925",
    "bg_elevated": "#1C2230",
    "bg_dialog": "#141925",

    # Borders
    "border_light": "#232A3A",
    "border_hover": "#323B52",

    # Text
    "text_main": "#F1F3F7",
    "text_muted": "#9CA3AF",
    "text_darker": "#6B7280",

    # Accent (unified brand blue across themes)
    "accent": "#3B82F6",
    "accent_hover": "#2563EB",
    "accent_soft": "rgba(59, 130, 246, 0.14)",
    "accent_glow": "rgba(59, 130, 246, 0.35)",

    # Buttons / inputs
    "btn_bg": "#1B2230",
    "input_bg": "#0F1420",

    # Badges (soft tinted)
    "badge_sys_bg": "rgba(34, 197, 94, 0.14)",
    "badge_health_bg": "rgba(59, 130, 246, 0.14)",

    # Glass surfaces
    "bg_card_glass": "rgba(20, 25, 37, 0.82)",

    # Semantic status colors
    "success": "#22C55E",
    "warning": "#F59E0B",
    "danger": "#EF4444",
    "info": "#38BDF8",
    "purple": "#A855F7",

    # Grade colors
    "grade_s": "#FFD700",
    "grade_a": "#22C55E",
    "grade_b": "#3B82F6",
    "grade_c": "#EAB308",
    "grade_d": "#F97316",
    "grade_f": "#EF4444",

    # Chart specific
    "chart_bg": "#0F1420",
    "chart_grid": "#232A3A",
    "chart_line": "#3B82F6",

    # Sidebar gradient (for painted Mica effect in components)
    "sidebar_grad_top": "#0F141D",
    "sidebar_grad_bottom": "#0B0E14",

    # Typography scale
    "font_body": "12px",
    "font_sub": "13px",
    "font_heading": "16px",
    "font_hero": "24px",
    "font_display": "32px",
}

LIGHT_COLORS = {
    # Base surfaces (soft, off-white)
    "bg_main": "#F4F6FB",
    "bg_sidebar": "#FFFFFF",
    "bg_card": "#FFFFFF",
    "bg_elevated": "#F1F4FA",
    "bg_dialog": "#FFFFFF",

    # Borders
    "border_light": "#E3E8F0",
    "border_hover": "#CBD3E0",

    # Text
    "text_main": "#111827",
    "text_muted": "#64748b",
    "text_darker": "#94a3b8",

    # Accent (slightly darker blue for contrast on white)
    "accent": "#2563EB",
    "accent_hover": "#1D4ED8",
    "accent_soft": "rgba(37, 99, 235, 0.10)",
    "accent_glow": "rgba(37, 99, 235, 0.22)",

    # Buttons / inputs
    "btn_bg": "#EEF2F8",
    "input_bg": "#F8FAFC",

    # Badges
    "badge_sys_bg": "rgba(34, 197, 94, 0.12)",
    "badge_health_bg": "rgba(37, 99, 235, 0.10)",

    # Glass surfaces
    "bg_card_glass": "rgba(255, 255, 255, 0.82)",

    # Semantic status colors
    "success": "#22C55E",
    "warning": "#EAB308",
    "danger": "#EF4444",
    "info": "#06B6D4",
    "purple": "#A855F7",

    # Grade colors
    "grade_s": "#FFD700",
    "grade_a": "#22C55E",
    "grade_b": "#3B82F6",
    "grade_c": "#EAB308",
    "grade_d": "#F97316",
    "grade_f": "#EF4444",

    # Chart specific
    "chart_bg": "#FFFFFF",
    "chart_grid": "#E3E8F0",
    "chart_line": "#2563EB",

    # Sidebar gradient
    "sidebar_grad_top": "#FFFFFF",
    "sidebar_grad_bottom": "#F4F6FB",

    # Typography scale
    "font_body": "12px",
    "font_sub": "13px",
    "font_heading": "16px",
    "font_hero": "24px",
    "font_display": "32px",
}


def generate_qss(c: dict) -> str:
    """Generate the full application QSS from a color-token dict."""
    return f"""
    * {{
        font-family: "Segoe UI Variable Text", "Segoe UI", "Inter", sans-serif;
        color: {c["text_main"]};
        outline: 0;
    }}

    QMainWindow, QWidget {{
        background-color: {c["bg_main"]};
        color: {c["text_main"]};
    }}

    /* Selection */
    QWidget::item:selected {{
        background-color: {c["accent"]};
        color: white;
    }}

    /* ── Dialogs & Message Boxes ─────────────────────────────── */
    QMessageBox, QDialog {{
        background-color: {c["bg_card"]};
        color: {c["text_main"]};
    }}
    QMessageBox QLabel {{
        color: {c["text_main"]};
        font-size: 13px;
        padding: 10px;
        background: transparent;
    }}
    QMessageBox QPushButton {{
        background-color: {c["accent"]};
        color: white;
        border: none;
        border-radius: 8px;
        padding: 9px 26px;
        font-weight: 600;
        min-width: 84px;
    }}
    QMessageBox QPushButton:hover {{ background-color: {c["accent_hover"]}; }}

    QToolTip {{
        background-color: {c["bg_elevated"]};
        color: {c["text_main"]};
        border: 1px solid {c["border_hover"]};
        padding: 7px 11px;
        border-radius: 8px;
        font-size: 12px;
    }}

    QScrollArea {{
        background-color: transparent;
        border: none;
    }}
    QScrollArea > QWidget > QWidget {{
        background-color: transparent;
    }}

    /* ── Sidebar, Topbar, and category rail ────────────────────── */
    #Sidebar, #Topbar, #RailPanel {{
        background-color: {c["bg_sidebar"]};
        border: none;
    }}
    #Sidebar, #RailPanel {{ border-right: 1px solid {c["border_light"]}; }}
    #Topbar {{ border-bottom: 1px solid {c["border_light"]}; }}

    #LogoIcon {{
        background-color: {c["accent"]};
        border-radius: 11px;
        font-size: 20px;
        color: white;
    }}
    #StatusDot {{
        color: {c["success"]};
        font-size: 12px;
    }}

    /* ── Cards ───────────────────────────────────────────────── */
    QFrame.CardFrame {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        border-radius: 14px;
    }}
    QFrame.CardFrame:hover {{
        border: 1px solid {c["border_hover"]};
    }}

    #GlassCard {{
        background-color: {c.get("bg_card_glass", c["bg_card"])};
        border-radius: 16px;
        border: 1px solid {c["border_light"]};
    }}

    QFrame.SegmentFrame {{
        background-color: {c["bg_elevated"]};
        border: 1px solid {c["border_light"]};
        border-radius: 12px;
    }}

    /* ── Buttons ─────────────────────────────────────────────── */
    QPushButton {{
        background-color: {c["btn_bg"]};
        color: {c["text_main"]};
        border: 1px solid {c["border_light"]};
        border-radius: 9px;
        padding: 8px 16px;
        font-weight: 600;
    }}
    QPushButton:hover {{
        background-color: {c["bg_elevated"]};
        border: 1px solid {c["border_hover"]};
    }}
    QPushButton:pressed {{ background-color: {c["border_light"]}; }}
    QPushButton:disabled {{ color: {c["text_darker"]}; }}

    QPushButton.PrimaryButton {{
        background-color: {c["accent"]};
        border: 1px solid {c["accent"]};
        color: white;
        font-weight: 600;
    }}
    QPushButton.PrimaryButton:hover {{ background-color: {c["accent_hover"]}; border: 1px solid {c["accent_hover"]}; }}
    QPushButton.PrimaryButton:pressed {{ background-color: {c["accent_hover"]}; }}

    QPushButton.SegmentBtn {{
        background-color: transparent;
        color: {c["text_muted"]};
        border: none;
        border-radius: 8px;
        padding: 8px 16px;
        font-weight: 600;
    }}
    QPushButton.SegmentBtn:hover {{ color: {c["text_main"]}; }}
    QPushButton.SegmentBtn:checked {{
        background-color: {c["accent"]};
        color: white;
    }}

    QPushButton.NavButton {{
        background-color: transparent;
        border: 1px solid transparent;
        color: {c["text_muted"]};
        text-align: left;
        padding: 10px 12px;
        border-radius: 10px;
        font-weight: 500;
    }}
    QPushButton.NavButton:hover {{
        background-color: {c["accent_soft"]};
        color: {c["text_main"]};
    }}
    QPushButton.NavButton:checked {{
        background-color: {c["accent"]};
        color: white;
        border: 1px solid {c["accent"]};
    }}

    /* ── Typography ──────────────────────────────────────────── */
    QLabel {{ background: transparent; }}
    QLabel.Title {{ font-size: 22px; font-weight: 800; color: {c["text_main"]}; letter-spacing: -0.01em; }}
    QLabel.Subtitle {{ font-size: 14px; font-weight: 700; color: {c["text_main"]}; }}
    QLabel.Muted {{ font-size: 12px; color: {c["text_muted"]}; }}
    QLabel.ValueBig {{ font-size: 28px; font-weight: 800; color: {c["text_main"]}; }}

    QLabel.SysBadge {{
        color: {c["success"]};
        background-color: {c["badge_sys_bg"]};
        padding: 6px 13px;
        border-radius: 20px;
        font-weight: 700;
        font-size: 11px;
    }}
    QLabel.HealthBadge {{
        color: {c["accent"]};
        background-color: {c["badge_health_bg"]};
        padding: 6px 13px;
        border-radius: 20px;
        font-weight: 700;
        font-size: 11px;
    }}

    QFrame.IssueRow {{
        border: 1px solid {c["border_light"]};
        border-radius: 10px;
        background-color: {c["bg_card"]};
    }}
    QPushButton.IssueBtn {{
        border: 1px solid {c["border_hover"]};
        background-color: transparent;
        border-radius: 8px;
    }}

    /* ── Inputs ──────────────────────────────────────────────── */
    QLineEdit, QTextEdit, QPlainTextEdit, QSpinBox, QDoubleSpinBox {{
        background-color: {c["input_bg"]};
        border: 1px solid {c["border_light"]};
        border-radius: 9px;
        padding: 9px 12px;
        color: {c["text_main"]};
        selection-background-color: {c["accent"]};
        selection-color: white;
    }}
    QLineEdit:focus, QTextEdit:focus, QPlainTextEdit:focus,
    QSpinBox:focus, QDoubleSpinBox:focus {{
        border: 1px solid {c["accent"]};
    }}
    QLineEdit:disabled {{ color: {c["text_darker"]}; }}

    /* ── Combo Boxes ─────────────────────────────────────────── */
    QComboBox {{
        background-color: {c["input_bg"]};
        border: 1px solid {c["border_light"]};
        border-radius: 9px;
        padding: 7px 12px;
        color: {c["text_main"]};
        font-size: 13px;
    }}
    QComboBox:hover {{ border: 1px solid {c["border_hover"]}; }}
    QComboBox:focus {{ border: 1px solid {c["accent"]}; }}
    QComboBox::drop-down {{
        subcontrol-origin: padding;
        subcontrol-position: top right;
        width: 28px;
        border-left: 1px solid {c["border_light"]};
        border-top-right-radius: 9px;
        border-bottom-right-radius: 9px;
        background: transparent;
    }}
    QComboBox::down-arrow {{
        image: none;
        border-left: 4px solid transparent;
        border-right: 4px solid transparent;
        border-top: 5px solid {c["text_muted"]};
        width: 0;
        height: 0;
        margin-top: 2px;
    }}
    QComboBox QAbstractItemView {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_hover"]};
        border-radius: 10px;
        color: {c["text_main"]};
        selection-background-color: {c["accent"]};
        selection-color: white;
        padding: 6px;
        outline: none;
    }}
    QComboBox QAbstractItemView::item {{
        padding: 8px 12px;
        min-height: 30px;
        color: {c["text_main"]};
        background: transparent;
        border-radius: 6px;
    }}
    QComboBox QAbstractItemView::item:hover {{
        background-color: {c["accent_soft"]};
        color: {c["text_main"]};
    }}
    QComboBox QAbstractItemView::item:selected {{
        background-color: {c["accent"]};
        color: white;
    }}

    /* ── Progress & Scrollbars ───────────────────────────────── */
    QProgressBar {{
        background-color: {c["border_light"]};
        border: none;
        border-radius: 6px;
        color: transparent;
        height: 8px;
    }}
    QProgressBar::chunk {{
        background-color: {c["accent"]};
        border-radius: 6px;
    }}

    QScrollBar:vertical {{
        border: none;
        background-color: transparent;
        width: 10px;
        margin: 4px 2px;
    }}
    QScrollBar::handle:vertical {{
        background-color: {c["border_hover"]};
        min-height: 28px;
        border-radius: 4px;
    }}
    QScrollBar::handle:vertical:hover {{ background-color: {c["text_darker"]}; }}
    QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{ height: 0; }}
    QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{ background: none; }}

    QScrollBar:horizontal {{
        border: none;
        background-color: transparent;
        height: 10px;
        margin: 2px 4px;
    }}
    QScrollBar::handle:horizontal {{
        background-color: {c["border_hover"]};
        min-width: 28px;
        border-radius: 4px;
    }}
    QScrollBar::handle:horizontal:hover {{ background-color: {c["text_darker"]}; }}
    QScrollBar::add-line:horizontal, QScrollBar::sub-line:horizontal {{ width: 0; }}
    QScrollBar::add-page:horizontal, QScrollBar::sub-page:horizontal {{ background: none; }}

    /* ── Segmented control (diagnostics) ─────────────────────── */
    QPushButton#SegButton {{
        background-color: transparent;
        color: {c["text_muted"]};
        border: none;
        border-radius: 9px;
        padding: 9px 18px;
        font-weight: 600;
    }}
    QPushButton#SegButton:hover {{ color: {c["text_main"]}; }}
    QPushButton#SegButton:checked {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        color: {c["text_main"]};
    }}

    /* ── Utility tiles ───────────────────────────────────────── */
    QFrame#ToolTile {{
        background-color: {c.get("bg_card_glass", c["bg_card"])};
        border-radius: 14px;
        border: 1px solid {c["border_light"]};
    }}
    QFrame#ToolTile:hover {{
        border: 1px solid {c["accent"]};
    }}

    QFrame#UtilCard {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        border-radius: 14px;
    }}

    QPushButton#RunLink {{
        background: transparent;
        border: none;
        color: {c["accent"]};
        font-weight: 700;
        font-size: 12px;
        text-align: left;
        padding: 0;
    }}
    QPushButton#RunLink:hover {{ color: {c["accent_hover"]}; }}

    QPushButton#GhostButton {{
        background-color: transparent;
        color: {c["accent"]};
        border: 1px solid {c["accent"]};
        border-radius: 8px;
        padding: 7px 18px;
        font-weight: 700;
        font-size: 12px;
    }}
    QPushButton#GhostButton:hover {{
        background-color: {c["accent_soft"]};
    }}

    /* ── Category rail (utilities sidebar) ───────────────────── */
    QPushButton#CatRailBtn {{
        background-color: transparent;
        border: 1px solid transparent;
        border-radius: 10px;
        color: {c["text_muted"]};
        text-align: left;
        padding: 9px 12px;
        font-weight: 600;
        font-size: 12px;
    }}
    QPushButton#CatRailBtn:hover {{
        background-color: {c["accent_soft"]};
        color: {c["text_main"]};
    }}
    QPushButton#CatRailBtn:checked {{
        background-color: {c["accent_soft"]};
        border: 1px solid {c["accent"]};
        color: {c["accent"]};
    }}

    /* ── Toast strip ─────────────────────────────────────────── */
    QFrame#ToastSuccess {{
        background-color: {c["badge_sys_bg"]};
        border: 1px solid rgba(34,197,94,0.35);
        border-radius: 10px;
    }}
    QFrame#ToastError {{
        background-color: rgba(239,68,68,0.14);
        border: 1px solid rgba(239,68,68,0.35);
        border-radius: 10px;
    }}

    /* ── Settings ────────────────────────────────────────────── */
    QFrame#SettingsContainer {{ background-color: transparent; }}
    QFrame#SettingsGroupBox {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        border-radius: 14px;
    }}

    /* ── Group boxes (fallback) ──────────────────────────────── */
    QGroupBox {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        border-radius: 14px;
        margin-top: 14px;
        padding: 14px 12px 12px 12px;
        font-weight: 700;
        color: {c["text_main"]};
    }}
    QGroupBox::title {{
        subcontrol-origin: margin;
        subcontrol-position: top left;
        left: 14px;
        padding: 0 6px;
        background-color: {c["bg_main"]};
    }}

    /* ── Lists / trees / tables ──────────────────────────────── */
    QListWidget, QTreeWidget, QTableWidget {{
        background-color: {c["bg_card"]};
        border: 1px solid {c["border_light"]};
        border-radius: 12px;
        color: {c["text_main"]};
        outline: 0;
    }}
    QListWidget::item, QTreeWidget::item {{
        padding: 7px 10px;
        border-radius: 7px;
    }}
    QListWidget::item:hover, QTreeWidget::item:hover {{
        background-color: {c["accent_soft"]};
    }}
    QListWidget::item:selected, QTreeWidget::item:selected {{
        background-color: {c["accent"]};
        color: white;
    }}

    QHeaderView::section {{
        background-color: {c["bg_elevated"]};
        color: {c["text_muted"]};
        padding: 8px 10px;
        border: none;
        border-right: 1px solid {c["border_light"]};
        border-bottom: 1px solid {c["border_light"]};
        font-weight: 700;
    }}

    QCheckBox, QRadioButton {{
        color: {c["text_main"]};
        spacing: 8px;
        background: transparent;
    }}
    QCheckBox::indicator, QRadioButton::indicator {{
        width: 18px;
        height: 18px;
        border: 1px solid {c["border_hover"]};
        border-radius: 5px;
        background-color: {c["input_bg"]};
    }}
    QRadioButton::indicator {{ border-radius: 9px; }}
    QCheckBox::indicator:hover, QRadioButton::indicator:hover {{ border: 1px solid {c["accent"]}; }}
    QCheckBox::indicator:checked {{
        background-color: {c["accent"]};
        border: 1px solid {c["accent"]};
        image: none;
    }}
    QRadioButton::indicator:checked {{
        background-color: {c["accent"]};
        border: 3px solid {c["input_bg"]};
    }}

    QTabWidget::pane {{
        border: 1px solid {c["border_light"]};
        border-radius: 12px;
        background-color: {c["bg_card"]};
        margin-top: -1px;
    }}
    QTabBar::tab {{
        background-color: transparent;
        color: {c["text_muted"]};
        padding: 9px 18px;
        border: none;
        font-weight: 600;
    }}
    QTabBar::tab:selected {{
        color: {c["accent"]};
        border-bottom: 2px solid {c["accent"]};
    }}
    QTabBar::tab:hover:!selected {{ color: {c["text_main"]}; }}
    """


DARK_THEME_QSS = generate_qss(DARK_COLORS)
LIGHT_THEME_QSS = generate_qss(LIGHT_COLORS)
