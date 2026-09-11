"""
Main GUI Window — VitalEngine (PySide6)
Modern collapsible Mica-style sidebar + refined topbar.

Public API preserved for other modules:
    select_frame_by_name(name), update_status(msg),
    set_hardware_data(data), set_score_data(data), on_theme_changed(),
    plus attributes: pages, nav_buttons, stacked_widget,
    hardware_data, score_data, health_badge, status_label, ai_engine.
"""

from PySide6.QtWidgets import (
    QMainWindow, QWidget, QHBoxLayout, QVBoxLayout, QLabel,
    QPushButton, QStackedWidget, QFrame, QSizePolicy
)
from PySide6.QtCore import Qt, QThread, Signal, QRectF
from PySide6.QtGui import QPainter, QColor, QLinearGradient, QPainterPath
import config
from typing import Dict
from utils.logger import setup_logger

logger = setup_logger(__name__)


# ── Mica-style sidebar background ────────────────────────────────────────────

class _MicaSidebar(QFrame):
    """Sidebar with a painted vertical gradient (Windows 11 Mica feel)."""

    def paintEvent(self, event):
        t = config.get_theme_colors()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        grad = QLinearGradient(0, 0, 0, self.height())
        grad.setColorAt(0.0, QColor(t["sidebar_grad_top"]))
        grad.setColorAt(1.0, QColor(t["sidebar_grad_bottom"]))
        painter.fillRect(self.rect(), grad)
        # Right divider
        painter.setPen(QColor(t["border_light"]))
        painter.drawLine(self.width() - 1, 0, self.width() - 1, self.height())
        painter.end()


# ── Nav row (icon + label, collapsible) ───────────────────────────────────────

class _NavRow(QPushButton):
    """Checkable nav button with separate icon + label for clean collapse."""

    def __init__(self, icon: str, label: str, parent=None):
        super().__init__(parent)
        self.setProperty("class", "NavButton")
        self.setCheckable(True)
        self.setCursor(Qt.PointingHandCursor)
        self._label_text = label

        hl = QHBoxLayout(self)
        hl.setContentsMargins(12, 9, 12, 9)
        hl.setSpacing(11)

        self._icon = QLabel(icon)
        self._icon.setStyleSheet("font-size: 15px; background: transparent; border: none;")
        self._icon.setFixedWidth(20)
        self._icon.setAlignment(Qt.AlignCenter)

        self._text = QLabel(label)
        self._text.setStyleSheet(
            "font-size: 13px; font-weight: 600; background: transparent; border: none;"
        )

        hl.addWidget(self._icon)
        hl.addWidget(self._text, stretch=1)

    def set_collapsed(self, collapsed: bool):
        self._text.setVisible(not collapsed)
        # Re-center icon when collapsed
        self.layout().setContentsMargins(12 if not collapsed else 0, 9, 12 if not collapsed else 0, 9)


# ── Hardware pre-fetch thread ─────────────────────────────────────────────────

class HardwarePreFetchThread(QThread):
    hardware_ready = Signal(dict)
    scores_ready = Signal(dict)
    error_occurred = Signal(str)

    def run(self):
        try:
            from modules.hardware_detector import HardwareDetector
            detector = HardwareDetector()
            data = detector.get_all_hardware()
            self.hardware_ready.emit(data)

            from modules.scoring_system import ScoringSystem
            scorer = ScoringSystem()
            scores = {
                'cpu': scorer.score_cpu(data.get('cpu', {}), None),
                'gpu': scorer.score_gpu(data.get('gpu', [{}])[0] if data.get('gpu') else {}, None),
                'ram': scorer.score_ram(data.get('ram', {})),
                'storage': scorer.score_storage(data.get('storage', [])),
            }
            score_data = scorer.calculate_overall_score(scores)
            self.scores_ready.emit(score_data)
        except Exception as e:
            logger.error(f"Error in hardware pre-fetch: {e}")
            self.error_occurred.emit(str(e))


# ── Main window ────────────────────────────────────────────────────────────────

class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle(f"{config.APP_NAME} v{config.APP_VERSION}")
        self.setMinimumSize(1200, 800)

        self.is_dark_mode = config.THEME == "dark"
        self.hardware_data = {}
        self.score_data = {}
        self.nav_buttons = {}
        self.ai_engine = None
        self._collapsed = False

        self.central_widget = QWidget()
        self.setCentralWidget(self.central_widget)
        self.main_layout = QHBoxLayout(self.central_widget)
        self.main_layout.setContentsMargins(0, 0, 0, 0)
        self.main_layout.setSpacing(0)

        self.create_sidebar()
        self.create_content_area()

        self.fetch_thread = HardwarePreFetchThread()
        self.fetch_thread.hardware_ready.connect(self.set_hardware_data)
        self.fetch_thread.scores_ready.connect(self.set_score_data)
        self.fetch_thread.start()

        logger.info("VitalEngine main window initialized")

    # ── Sidebar ──────────────────────────────────────────────────────────────

    def create_sidebar(self):
        self.sidebar = _MicaSidebar()
        self.sidebar.setObjectName("Sidebar")
        self.sidebar.setFixedWidth(244)

        layout = QVBoxLayout(self.sidebar)
        layout.setContentsMargins(14, 22, 14, 18)
        layout.setSpacing(6)

        # ── Logo row ─────────────────────────────────────────────────────────
        logo_row = QHBoxLayout()
        logo_row.setContentsMargins(2, 0, 0, 18)
        logo_row.setSpacing(11)

        self.logo_icon = QLabel("☤")
        self.logo_icon.setFixedSize(38, 38)
        self.logo_icon.setAlignment(Qt.AlignCenter)
        self.logo_icon.setObjectName("LogoIcon")

        logo_texts = QVBoxLayout()
        logo_texts.setSpacing(0)
        self.logo_title = QLabel("VITALENGINE")
        self.logo_title.setStyleSheet("font-size: 14px; font-weight: 800; letter-spacing: 0.02em;")
        self.logo_sub = QLabel("DIAGNOSTIC TOOL")
        self.logo_sub.setProperty("class", "Muted")
        self.logo_sub.setStyleSheet("font-size: 9px; font-weight: 700; letter-spacing: 0.12em;")
        logo_texts.addWidget(self.logo_title)
        logo_texts.addWidget(self.logo_sub)

        logo_row.addWidget(self.logo_icon)
        logo_row.addLayout(logo_texts)
        logo_row.addStretch()
        layout.addLayout(logo_row)

        # ── Nav ──────────────────────────────────────────────────────────────
        self._add_section_header(layout, "MAIN")
        nav_items = [
            ("Dashboard", "⊞", "dashboard"),
            ("Diagnostics", "☤", "diagnostics"),
            ("Benchmark", "⌁", "benchmark"),
            ("Utilities", "⎈", "utilities"),
            ("Network Suite", "⛖", "network"),
            ("AI Chat", "✧", "ai_chat"),
        ]
        for label, icon, key in nav_items:
            self._create_nav_btn(layout, icon, label, key)

        self._add_section_header(layout, "SYSTEM")
        system_items = [
            ("Health Score", "♥", "health"),
            ("Settings", "⚙", "settings"),
        ]
        for label, icon, key in system_items:
            self._create_nav_btn(layout, icon, label, key)

        layout.addStretch()

        # ── Footer ───────────────────────────────────────────────────────────
        footer = QFrame()
        footer.setStyleSheet("background: transparent; border: none;")
        footer_layout = QVBoxLayout(footer)
        footer_layout.setContentsMargins(0, 8, 0, 0)
        footer_layout.setSpacing(8)

        self.theme_btn = QPushButton("  ☽  Dark Mode")
        self.theme_btn.setProperty("class", "NavButton")
        self.theme_btn.setCursor(Qt.PointingHandCursor)
        self.theme_btn.clicked.connect(self.toggle_theme)
        footer_layout.addWidget(self.theme_btn)

        status_row = QHBoxLayout()
        status_row.setContentsMargins(12, 0, 0, 0)
        dot = QLabel("●")
        dot.setObjectName("StatusDot")
        self.status_label = QLabel("System Ready")
        self.status_label.setProperty("class", "Muted")
        self.status_label.setStyleSheet("font-size: 11px;")
        status_row.addWidget(dot)
        status_row.addWidget(self.status_label)
        status_row.addStretch()
        footer_layout.addLayout(status_row)

        version = QLabel(f"v{config.APP_VERSION}")
        version.setProperty("class", "Muted")
        version.setAlignment(Qt.AlignCenter)
        version.setStyleSheet("font-size: 10px;")
        footer_layout.addWidget(version)

        layout.addWidget(footer)

        # Collapse toggle (floating on the right edge)
        self.collapse_btn = QPushButton("‹")
        self.collapse_btn.setFixedSize(22, 22)
        self.collapse_btn.setCursor(Qt.PointingHandCursor)
        self.collapse_btn.clicked.connect(self.toggle_collapse)
        self._style_collapse_btn()

        self.main_layout.addWidget(self.sidebar)

        # Position collapse button over the sidebar's right edge
        # (added to main window as a child overlay)
        self.collapse_btn.setParent(self)
        self.collapse_btn.raise_()

    def _style_collapse_btn(self):
        t = config.get_theme_colors()
        self.collapse_btn.setStyleSheet(
            f"QPushButton {{ background-color: {t['bg_card']}; "
            f"border: 1px solid {t['border_hover']}; border-radius: 11px; "
            f"font-size: 13px; font-weight: 700; color: {t['text_muted']}; }}"
            f"QPushButton:hover {{ background-color: {t['bg_elevated']}; "
            f"color: {t['accent']}; }}"
        )

    def resizeEvent(self, event):
        super().resizeEvent(event)
        # Keep collapse button anchored to the sidebar edge, vertically centered
        if hasattr(self, "collapse_btn") and hasattr(self, "sidebar"):
            x = self.sidebar.width() - 11
            y = (self.sidebar.height() // 2) - 11 + self.sidebar.y()
            self.collapse_btn.move(x, y)
            self.collapse_btn.raise_()

    def toggle_collapse(self):
        self._collapsed = not self._collapsed
        new_w = 74 if self._collapsed else 244
        self.sidebar.setFixedWidth(new_w)
        self.logo_title.setVisible(not self._collapsed)
        self.logo_sub.setVisible(not self._collapsed)
        for row in self.nav_buttons.values():
            row.set_collapsed(self._collapsed)
        self.theme_btn.setText("☽" if not self._collapsed else "")
        self.status_label.setVisible(not self._collapsed)
        self.collapse_btn.setText("›" if self._collapsed else "‹")

    # ── Theme ───────────────────────────────────────────────────────────────

    def toggle_theme(self):
        from PySide6.QtWidgets import QApplication
        from gui.themes import DARK_THEME_QSS, LIGHT_THEME_QSS

        self.is_dark_mode = not self.is_dark_mode
        config.THEME = "dark" if self.is_dark_mode else "light"
        app = QApplication.instance()
        if self.is_dark_mode:
            self.theme_btn.setText("  ☽  Dark Mode" if not self._collapsed else "☽")
            app.setStyleSheet(DARK_THEME_QSS)
        else:
            self.theme_btn.setText("  ☀  Light Mode" if not self._collapsed else "☀")
            app.setStyleSheet(LIGHT_THEME_QSS)
        self._style_collapse_btn()

    def on_theme_changed(self):
        from PySide6.QtWidgets import QApplication
        from gui.themes import DARK_THEME_QSS, LIGHT_THEME_QSS
        self.is_dark_mode = config.THEME == "dark"
        app = QApplication.instance()
        if self.is_dark_mode:
            self.theme_btn.setText("  ☽  Dark Mode" if not self._collapsed else "☽")
            app.setStyleSheet(DARK_THEME_QSS)
        else:
            self.theme_btn.setText("  ☀  Light Mode" if not self._collapsed else "☀")
            app.setStyleSheet(LIGHT_THEME_QSS)
        self._style_collapse_btn()

    def _rebuild_tabs(self):
        """Deprecated — dynamic QSS handles theme changes."""
        pass

    # ── Helpers ─────────────────────────────────────────────────────────────

    def _add_section_header(self, layout, text):
        lbl = QLabel(text)
        lbl.setProperty("class", "Muted")
        lbl.setStyleSheet(
            "font-size: 10px; font-weight: 800; letter-spacing: 0.14em; "
            "margin-top: 10px; margin-bottom: 4px; padding-left: 12px;"
        )
        layout.addWidget(lbl)

    def _create_nav_btn(self, layout, icon, label, key):
        row = _NavRow(icon, label)
        row.clicked.connect(lambda: self.select_frame_by_name(key))
        layout.addWidget(row)
        self.nav_buttons[key] = row

    # ── Content area ────────────────────────────────────────────────────────

    def create_content_area(self):
        content_container = QWidget()
        content_layout = QVBoxLayout(content_container)
        content_layout.setContentsMargins(0, 0, 0, 0)
        content_layout.setSpacing(0)

        # Topbar
        self.topbar = QFrame()
        self.topbar.setObjectName("Topbar")
        self.topbar.setFixedHeight(58)
        topbar_layout = QHBoxLayout(self.topbar)
        topbar_layout.setContentsMargins(26, 0, 26, 0)
        topbar_layout.setSpacing(12)

        title_block = QVBoxLayout()
        title_block.setSpacing(0)
        self.topbar_title = QLabel("Dashboard")
        self.topbar_title.setProperty("class", "Title")
        self.topbar_title.setStyleSheet("font-size: 18px; font-weight: 800;")
        self.topbar_sub = QLabel("VitalEngine")
        self.topbar_sub.setProperty("class", "Muted")
        self.topbar_sub.setStyleSheet("font-size: 11px;")
        title_block.addWidget(self.topbar_title)
        title_block.addWidget(self.topbar_sub)
        topbar_layout.addLayout(title_block)
        topbar_layout.addStretch()

        sys_badge = QLabel("● All Systems Normal")
        sys_badge.setProperty("class", "SysBadge")

        self.health_badge = QLabel("Health: --/100")
        self.health_badge.setProperty("class", "HealthBadge")

        topbar_layout.addWidget(sys_badge)
        topbar_layout.addWidget(self.health_badge)

        content_layout.addWidget(self.topbar)

        # Router
        self.stacked_widget = QStackedWidget()
        content_layout.addWidget(self.stacked_widget)
        self.main_layout.addWidget(content_container)

        self.pages = {}
        self.select_frame_by_name("dashboard")

    def select_frame_by_name(self, name):
        for key, btn in self.nav_buttons.items():
            btn.setChecked(key == name)

        self.topbar_title.setText(name.title().replace("_", " "))

        if name not in self.pages:
            self._instantiate_tab(name)

        if name in self.pages:
            self.stacked_widget.setCurrentWidget(self.pages[name])

    def _instantiate_tab(self, name):
        page = QWidget()
        layout = QVBoxLayout(page)
        lbl = QLabel(f"Placeholder for {name}")
        lbl.setAlignment(Qt.AlignCenter)
        lbl.setProperty("class", "Title")
        layout.addWidget(lbl)

        if name == "dashboard":
            from gui.dashboard_tab import DashboardTab
            page = DashboardTab(self)
        elif name == "utilities":
            from gui.utilities_tab import UtilitiesTab
            page = UtilitiesTab(self)
        elif name == "diagnostics":
            from gui.diagnostics_tab import DiagnosticsTab
            page = DiagnosticsTab(self)
        elif name == "benchmark":
            from gui.benchmark_tab import BenchmarkTab
            page = BenchmarkTab(self)
        elif name == "network":
            from gui.network_tab import NetworkSuiteTab
            page = NetworkSuiteTab(self)
        elif name == "health":
            from gui.health_tab import HealthScoreTab
            page = HealthScoreTab(self)
        elif name == "settings":
            from gui.settings_tab import SettingsTab
            page = SettingsTab(self)
        elif name == "ai_chat":
            from gui.ai_chat_tab import AIChatTab
            from engine.ai_chat_engine import AIChatEngine
            if getattr(self, "ai_engine", None) is None:
                self.ai_engine = AIChatEngine(
                    hardware_data=self.hardware_data if hasattr(self, "hardware_data") else {}
                )
            page = AIChatTab(self, self.ai_engine)

        self.pages[name] = page
        self.stacked_widget.addWidget(page)

        if name == "dashboard" and self.hardware_data:
            page.update_hardware_display(self.hardware_data)
        if name == "dashboard" and self.score_data:
            page.update_scores(self.score_data)

    def update_status(self, message: str):
        self.status_label.setText(message)

    def set_hardware_data(self, data: Dict):
        self.hardware_data = data
        if "dashboard" in self.pages:
            self.pages["dashboard"].update_hardware_display(data)

    def set_score_data(self, data: Dict):
        self.score_data = data
        if "dashboard" in self.pages:
            self.pages["dashboard"].update_scores(data)
        score = data.get("overall_score", data.get("health_score", 0))
        self.health_badge.setText(f"Health: {score}/100")
