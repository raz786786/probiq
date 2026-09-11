import config
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QFrame, QStackedWidget, QPushButton
)
from PySide6.QtCore import Qt, QEvent
from engine.benchmark_store import BenchmarkStore

class BenchmarkTab(QWidget):
    def __init__(self, main_window):
        super().__init__()
        self.main_window = main_window
        self.store = BenchmarkStore()
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(32, 32, 32, 32)
        self.layout.setSpacing(24)
        
        # Navigation Pill Bar
        self.nav_bar = QFrame()
        self.nav_bar.setFixedHeight(48)
        nav_layout = QHBoxLayout(self.nav_bar)
        nav_layout.setContentsMargins(4, 4, 4, 4)
        nav_layout.setSpacing(4)
        
        self.nav_btns = {}
        tabs = [
            ("Run", 0), ("Results", 1), ("Compare", 2),
            ("History", 3), ("AI Analysis", 4), ("Stress Test", 5)
        ]
        
        for name, idx in tabs:
            btn = QPushButton(name)
            btn.setCheckable(True)
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda checked, i=idx: self._switch_tab(i))
            nav_layout.addWidget(btn)
            self.nav_btns[idx] = btn
            
        nav_layout.addStretch()
        self.layout.addWidget(self.nav_bar)
        
        # Stacked Widget
        self.stack = QStackedWidget()
        
        # Lazy page construction: store None placeholders and factory callables
        self.pages = [None] * 6
        self._page_factories = [
            lambda: self._make_page(0),
            lambda: self._make_page(1),
            lambda: self._make_page(2),
            lambda: self._make_page(3),
            lambda: self._make_page(4),
            lambda: self._make_page(5),
        ]
        
        # Add placeholder widgets so QStackedWidget indices stay correct
        for _ in range(6):
            placeholder = QWidget()
            self.stack.addWidget(placeholder)
        
        self.layout.addWidget(self.stack)
        
        self._apply_nav_styles()
        self._switch_tab(0)

    def _make_page(self, idx):
        """Factory that lazily imports and creates a page by index."""
        if idx == 0:
            from gui.benchmark_run import BenchmarkRunPage
            return BenchmarkRunPage(self.store, self.main_window)
        elif idx == 1:
            from gui.benchmark_results import BenchmarkResultsPage
            return BenchmarkResultsPage(self.store, self.main_window)
        elif idx == 2:
            from gui.benchmark_compare import BenchmarkComparePage
            return BenchmarkComparePage(self.store, self.main_window)
        elif idx == 3:
            from gui.benchmark_history import BenchmarkHistoryPage
            return BenchmarkHistoryPage(self.store, self.main_window)
        elif idx == 4:
            from gui.benchmark_ai import BenchmarkAIPage
            return BenchmarkAIPage(self.store, self.main_window)
        elif idx == 5:
            from gui.benchmark_stress import BenchmarkStressPage
            return BenchmarkStressPage(self.store, self.main_window)

    def _switch_tab(self, idx):
        # Lazily create the page on first visit
        if self.pages[idx] is None:
            page = self._page_factories[idx]()
            self.pages[idx] = page
            # Replace the placeholder in the stack
            old = self.stack.widget(idx)
            self.stack.removeWidget(old)
            old.deleteLater()
            self.stack.insertWidget(idx, page)
            # Connect cross-page signals when relevant pages are created
            if idx == 1:
                page.request_new_run.connect(lambda: self._switch_tab(0))
                self.store.new_run_completed.connect(lambda r: self._switch_tab(1))
        
        self.stack.setCurrentIndex(idx)
        for i, btn in self.nav_btns.items():
            btn.setChecked(i == idx)
        self._apply_nav_styles()

    def _apply_nav_styles(self):
        t = config.get_theme_colors()
        self.nav_bar.setStyleSheet(f"""
            QFrame {{
                background: {t['bg_card']};
                border: 1px solid {t['border_light']};
                border-radius: 24px;
            }}
        """)
        
        for i, btn in self.nav_btns.items():
            if btn.isChecked():
                btn.setStyleSheet(f"""
                    QPushButton {{
                        background: {t.get('info', '#3B82F6')};
                        color: #ffffff;
                        border: none;
                        border-radius: 20px;
                        padding: 0 20px;
                        font-weight: 600;
                        font-size: 13px;
                    }}
                """)
            else:
                btn.setStyleSheet(f"""
                    QPushButton {{
                        background: transparent;
                        color: {t['text_muted']};
                        border: none;
                        border-radius: 20px;
                        padding: 0 20px;
                        font-weight: 500;
                        font-size: 13px;
                    }}
                    QPushButton:hover {{
                        color: {t['text_main']};
                        background: rgba(255,255,255,0.05);
                    }}
                """)

    def on_theme_changed(self):
        self._apply_nav_styles()
        if hasattr(self, 'pages'):
            for page in self.pages:
                if page is not None and hasattr(page, 'on_theme_changed'):
                    page.on_theme_changed()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.on_theme_changed()
            self.update()
        super().changeEvent(event)
