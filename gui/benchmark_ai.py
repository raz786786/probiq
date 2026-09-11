"""
Module 5: AI Analysis
Structured AI analysis cards with severity breakdown, RCA, and recommended actions.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QPushButton, QFrame, QScrollArea, QLineEdit, QMessageBox
)
from PySide6.QtCore import Qt
import config
from gui.benchmark_widgets import PaintedCard, SeverityMiniCard, GlassCard
import threading

class BenchmarkAIPage(QWidget):
    def __init__(self, store, main_window):
        super().__init__()
        self.store = store
        self.main_window = main_window
        
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)
        
        # Scroll Area
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("background: transparent; border: none;")
        self.content = QWidget()
        self.content_layout = QVBoxLayout(self.content)
        self.content_layout.setContentsMargins(0, 0, 0, 20)
        self.content_layout.setSpacing(16)
        scroll.setWidget(self.content)
        layout.addWidget(scroll, stretch=1)
        
        # Header Card
        self.header_card = GlassCard()
        hl = QVBoxLayout(self.header_card)
        hl.setContentsMargins(24, 20, 24, 20)
        hl.setSpacing(8)
        
        top_row = QHBoxLayout()
        icon = QLabel("✦")
        icon.setStyleSheet(f"color: {config.get_theme_colors().get('info', '#3B82F6')}; font-size: 20px;")
        title = QLabel("Benchmark Analysis Report")
        title.setStyleSheet("font-size: 16px; font-weight: 700;")
        badge = QLabel("Gemini Flash")
        t = config.get_theme_colors()
        badge.setStyleSheet(f"color: {t.get('info', '#3B82F6')}; background: {t.get('info', '#3B82F6')}20; padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 600;")
        
        top_row.addWidget(icon)
        top_row.addWidget(title)
        top_row.addStretch()
        top_row.addWidget(badge)
        hl.addLayout(top_row)
        
        self.summary_lbl = QLabel("Analysis of 8 benchmark components reveals 1 critical issue, 2 improvements, and 5 healthy components. Overall system health is degraded from previous run due to GPU performance drop.")
        self.summary_lbl.setWordWrap(True)
        self.summary_lbl.setProperty("class", "Muted")
        self.summary_lbl.setStyleSheet("font-size: 13px; line-height: 1.6;")
        hl.addWidget(self.summary_lbl)
        
        self.content_layout.addWidget(self.header_card)
        
        # Severity Breakdown Card
        self.sev_card = GlassCard()
        sl = QHBoxLayout(self.sev_card)
        sl.setContentsMargins(20, 16, 20, 16)
        sl.setSpacing(16)
        
        self.sev_crit = SeverityMiniCard(1, "Critical", "danger")
        self.sev_imp = SeverityMiniCard(2, "Improved", "success")
        self.sev_health = SeverityMiniCard(5, "Healthy", "info")
        
        sl.addWidget(self.sev_crit, stretch=1)
        sl.addWidget(self.sev_imp, stretch=1)
        sl.addWidget(self.sev_health, stretch=1)
        
        self.content_layout.addWidget(self.sev_card)
        
        # Root Cause Analysis Card
        self.rca_card = GlassCard()
        rcl = QVBoxLayout(self.rca_card)
        rcl.setContentsMargins(24, 20, 24, 20)
        rcl.setSpacing(12)
        
        rtitle = QLabel("Root Cause Analysis")
        rtitle.setStyleSheet("font-size: 14px; font-weight: 700;")
        rcl.addWidget(rtitle)
        
        self.rca_items_layout = QVBoxLayout()
        self.rca_items_layout.setSpacing(12)
        rcl.addLayout(self.rca_items_layout)
        
        self.content_layout.addWidget(self.rca_card)
        
        # Recommended Actions Card
        self.act_card = GlassCard()
        acl = QVBoxLayout(self.act_card)
        acl.setContentsMargins(24, 20, 24, 20)
        acl.setSpacing(12)
        
        atitle = QLabel("Recommended Actions")
        atitle.setStyleSheet("font-size: 14px; font-weight: 700;")
        acl.addWidget(atitle)
        
        self.act_items_layout = QVBoxLayout()
        self.act_items_layout.setSpacing(8)
        acl.addLayout(self.act_items_layout)
        
        self.content_layout.addWidget(self.act_card)
        self.content_layout.addStretch()
        
        # Input Bar
        self.input_bar = QFrame()
        il = QHBoxLayout(self.input_bar)
        il.setContentsMargins(16, 12, 16, 12)
        il.setSpacing(12)
        
        self.input_field = QLineEdit()
        self.input_field.setPlaceholderText("Ask follow-up question about benchmark results...")
        self.input_field.setFixedHeight(40)
        
        self.send_btn = QPushButton("→")
        self.send_btn.setFixedSize(40, 40)
        self.send_btn.setCursor(Qt.PointingHandCursor)
        
        il.addWidget(self.input_field, stretch=1)
        il.addWidget(self.send_btn)
        
        layout.addWidget(self.input_bar, stretch=0)
        
        self.store.ai_analysis_ready.connect(self._on_ai_ready)
        self.store.new_run_completed.connect(self._run_ai_analysis)
        
        self._apply_colors()
        self._build_mock_rca_and_actions()

    def _apply_colors(self):
        t = config.get_theme_colors()
        
        self.input_bar.setStyleSheet(f"background: {t['bg_card']}; border-top: 1px solid {t['border_light']};")
        self.input_field.setStyleSheet(f"background: {t.get('input_bg', '#14171D')}; color: {t['text_main']}; border: 1px solid {t['border_light']}; border-radius: 10px; padding: 0 16px; font-size: 13px;")
        
        self.send_btn.setStyleSheet(f"""
            QPushButton {{
                background: {t.get('info', '#3B82F6')};
                color: #ffffff;
                border: none;
                border-radius: 10px;
                font-size: 18px;
                font-weight: 700;
            }}
            QPushButton:hover {{
                background: {t.get('accent_hover', '#2563EB')};
            }}
        """)

    def _build_mock_rca_and_actions(self):
        while self.rca_items_layout.count():
            i = self.rca_items_layout.takeAt(0)
            if i.widget(): i.widget().deleteLater()
            
        t = config.get_theme_colors()
        
        # Mock RCA 1
        i1 = QFrame()
        i1.setStyleSheet(f"background: rgba(255,255,255,0.02); border: 1px solid {t['border_light']}; border-radius: 10px;")
        l1 = QVBoxLayout(i1)
        l1.setContentsMargins(16, 14, 16, 14)
        t1 = QLabel("GPU Performance Degradation (−17.4%)")
        t1.setStyleSheet("font-size: 13px; font-weight: 600;")
        b1 = QLabel("GPU score dropped from baseline 79513 to 65720. Possible causes: thermal throttling (check GPU temp during load), driver regression after Windows Update, or power limit restriction. NVIDIA RTX 3070 should sustain ~75000+ under sustained load.")
        b1.setWordWrap(True)
        b1.setProperty("class", "Muted")
        b1.setStyleSheet("font-size: 12px; line-height: 1.5;")
        l1.addWidget(t1)
        l1.addWidget(b1)
        self.rca_items_layout.addWidget(i1)
        
        # Mock RCA 2
        i2 = QFrame()
        i2.setStyleSheet(f"background: rgba(255,255,255,0.02); border: 1px solid {t['border_light']}; border-radius: 10px;")
        l2 = QVBoxLayout(i2)
        l2.setContentsMargins(16, 14, 16, 14)
        t2 = QLabel("CPU Improvement (+11.1%)")
        t2.setStyleSheet("font-size: 13px; font-weight: 600;")
        b2 = QLabel("CPU multi-thread score improved, likely from better thermal conditions or background process optimization since last benchmark run.")
        b2.setWordWrap(True)
        b2.setProperty("class", "Muted")
        b2.setStyleSheet("font-size: 12px; line-height: 1.5;")
        l2.addWidget(t2)
        l2.addWidget(b2)
        self.rca_items_layout.addWidget(i2)
        
        while self.act_items_layout.count():
            i = self.act_items_layout.takeAt(0)
            if i.widget(): i.widget().deleteLater()
            elif i.layout():
                while i.layout().count():
                    si = i.layout().takeAt(0)
                    if si.widget(): si.widget().deleteLater()
        
        # Actions
        actions = [
            ("🔍 Check GPU Temperature", "Run stress test and monitor GPU thermals", "primary"),
            ("🔄 Update GPU Driver", "Check NVIDIA for latest Game Ready driver", "secondary"),
            ("🛠 DISM System Repair", "Run DISM /Online /Cleanup-Image /RestoreHealth", "secondary"),
            ("📊 Re-benchmark After Fix", "Run full benchmark to verify improvement", "outline")
        ]
        
        for name, sub, style in actions:
            vl = QVBoxLayout()
            vl.setSpacing(2)
            btn = QPushButton(name)
            btn.setCursor(Qt.PointingHandCursor)
            
            if style == "primary":
                btn.setStyleSheet(f"background: {t.get('info', '#3B82F6')}; color: #FFF; border: none; border-radius: 10px; font-size: 13px; font-weight: 600; text-align: left; padding-left: 16px; height: 44px;")
            elif style == "secondary":
                btn.setStyleSheet(f"background: rgba(255,255,255,0.04); color: {t['text_main']}; border: 1px solid {t['border_light']}; border-radius: 10px; font-size: 13px; font-weight: 500; text-align: left; padding-left: 16px; height: 44px;")
            else:
                btn.setStyleSheet(f"background: transparent; color: {t['text_muted']}; border: 1px dashed {t['border_light']}; border-radius: 10px; font-size: 13px; font-weight: 500; text-align: left; padding-left: 16px; height: 44px;")
                
            sub_lbl = QLabel(sub)
            sub_lbl.setProperty("class", "Muted")
            sub_lbl.setStyleSheet("font-size: 11px; padding-left: 4px;")
            
            vl.addWidget(btn)
            vl.addWidget(sub_lbl)
            self.act_items_layout.addLayout(vl)

    def _run_ai_analysis(self, results):
        self.summary_lbl.setText("Analyzing...")
        threading.Thread(target=self._background_analysis, daemon=True).start()

    def _background_analysis(self):
        try:
            comps = self.store.current_results.keys()
            trends = {c: self.store.history.get_trend_data(c) for c in comps}
            text, repairs = self.store.degradation.analyze(self.store.current_results, self.store.current_comparisons, trends)
            self.store.set_ai_analysis(text, repairs)
        except Exception as e:
            self.store.set_ai_analysis(f"AI analysis failed: {e}", [])

    def _on_ai_ready(self, text, repairs):
        self.summary_lbl.setText(text)

    def on_theme_changed(self):
        self._apply_colors()
        self.header_card.update()
        self.sev_card.update()
        self.rca_card.update()
        self.act_card.update()
        self.sev_crit.update()
        self.sev_imp.update()
        self.sev_health.update()
        self._build_mock_rca_and_actions()
        self.update()
