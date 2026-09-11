"""
Module 2: Drill-Down Results
Master-Summary -> Component Drill-Down approach.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QLabel, QPushButton, QFrame,
    QStackedWidget, QMessageBox, QFileDialog, QScrollArea
)
from PySide6.QtCore import Qt, Signal
import config
from gui.benchmark_widgets import PaintedCard, GradeBadge, CollapsibleCategory, ResultRow, GlassCard, RecentRunCard
import datetime

class BenchmarkResultsPage(QWidget):
    request_new_run = Signal()

    def __init__(self, store, main_window):
        super().__init__()
        self.store = store
        self.main_window = main_window
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(0, 0, 0, 0)
        
        self.stack = QStackedWidget()
        self.summary_widget = QWidget()
        self.deep_dive_widget = QWidget()
        
        self._build_summary_ui()
        self._build_deep_dive_ui()
        
        self.stack.addWidget(self.summary_widget)
        self.stack.addWidget(self.deep_dive_widget)
        
        self.layout.addWidget(self.stack)
        
        self.store.new_run_completed.connect(self._on_new_run)
        self.store.baseline_updated.connect(self._on_baseline_updated)
        
        if self.store.has_results():
            self._populate_summary()

    def _on_baseline_updated(self, comp: str):
        self._load_recent_runs()

    def _build_summary_ui(self):
        layout = QVBoxLayout(self.summary_widget)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(20)
        
        # Control Bar
        ctrl_layout = QHBoxLayout()
        self.btn_baseline = QPushButton("🎯 Set as Baseline")
        self.btn_baseline.setCursor(Qt.PointingHandCursor)
        self.btn_baseline.setMinimumWidth(150)
        self.btn_baseline.clicked.connect(self._set_as_baseline)
        
        self.btn_export = QPushButton("📤 Export Report")
        self.btn_export.setCursor(Qt.PointingHandCursor)
        self.btn_export.setMinimumWidth(150)
        self.btn_export.clicked.connect(self._export_report)
        
        self.btn_new = QPushButton("🚀 Run New Benchmark")
        self.btn_new.setCursor(Qt.PointingHandCursor)
        self.btn_new.setMinimumWidth(200)
        self.btn_new.clicked.connect(lambda: self.request_new_run.emit())
        
        ctrl_layout.addWidget(self.btn_baseline)
        ctrl_layout.addWidget(self.btn_export)
        ctrl_layout.addStretch()
        ctrl_layout.addWidget(self.btn_new)
        
        layout.addLayout(ctrl_layout)

        # Recent Runs & Baseline Layout
        self.recent_layout = QHBoxLayout()
        self.recent_layout.setSpacing(12)
        layout.addLayout(self.recent_layout)
        
        # Overall Score
        self.overall_card = GlassCard()
        ol = QHBoxLayout(self.overall_card)
        
        self.overall_badge = GradeBadge("?")
        vbox = QVBoxLayout()
        self.overall_score_lbl = QLabel("0")
        self.overall_score_lbl.setStyleSheet("font-size: 32px; font-weight: bold;")
        self.overall_tier_lbl = QLabel("Tier")
        self.overall_tier_lbl.setProperty("class", "Muted")
        vbox.addWidget(self.overall_score_lbl)
        vbox.addWidget(self.overall_tier_lbl)
        
        ol.addWidget(self.overall_badge)
        ol.addLayout(vbox)
        ol.addStretch()
        layout.addWidget(self.overall_card)
        
        # Grid
        self.grid_widget = QWidget()
        self.grid = QGridLayout(self.grid_widget)
        self.grid.setSpacing(16)
        layout.addWidget(self.grid_widget)
        layout.addStretch()
        
        self._apply_button_styles()

    def _apply_button_styles(self):
        t = config.get_theme_colors()
        self.btn_baseline.setStyleSheet(f"background-color: {t['success']}; color: white; border: none; border-radius: 6px; padding: 8px 16px; font-weight: bold;")
        self.btn_export.setStyleSheet(f"background-color: transparent; color: {t['text_main']}; border: 1px solid {t['border_light']}; border-radius: 6px; padding: 8px 16px; font-weight: bold;")
        self.btn_new.setStyleSheet(f"background-color: transparent; color: {t['accent']}; border: 1px solid {t['accent']}; border-radius: 6px; padding: 8px 16px; font-weight: bold;")

    def _build_deep_dive_ui(self):
        layout = QVBoxLayout(self.deep_dive_widget)
        layout.setContentsMargins(0, 0, 0, 0)
        
        # Header
        hl = QHBoxLayout()
        self.btn_back = QPushButton("← Back to Summary")
        self.btn_back.setCursor(Qt.PointingHandCursor)
        self.btn_back.clicked.connect(lambda: self.stack.setCurrentIndex(0))
        t = config.get_theme_colors()
        self.btn_back.setStyleSheet(f"background-color: transparent; color: {t['text_main']}; border: none; font-weight: bold;")
        
        self.deep_title = QLabel("Deep Dive")
        self.deep_title.setStyleSheet("font-size: 18px; font-weight: bold;")
        
        hl.addWidget(self.btn_back)
        hl.addStretch()
        hl.addWidget(self.deep_title)
        hl.addStretch()
        layout.addLayout(hl)
        
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("background: transparent; border: none;")
        self.deep_content = QWidget()
        self.deep_layout = QVBoxLayout(self.deep_content)
        scroll.setWidget(self.deep_content)
        layout.addWidget(scroll)

    def _on_new_run(self, results):
        self._populate_summary()
        self._load_recent_runs()

    def _populate_summary(self):
        while self.grid.count():
            item = self.grid.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        if not self.store.has_results():
            self._load_recent_runs()
            return
            
        self._load_recent_runs()
        
        overall = self.store.get_overall_score()
        self.overall_score_lbl.setText(f"{overall.get('overall_score', 0):,}")
        self.overall_tier_lbl.setText(overall.get('overall_tier', 'Unknown'))
        self.overall_badge.set_grade(overall.get('overall_grade', '?'))
        
        groups = self.store.get_grouped_results()
        row, col = 0, 0
        
        t = config.get_theme_colors()
        
        for name, data in groups.items():
            primary = data.get("primary")
            if not primary:
                continue
                
            card = GlassCard()
            cl = QVBoxLayout(card)
            
            nm = QLabel(name)
            nm.setStyleSheet(f"color: {t['accent']}; font-weight: bold; font-size: 16px;")
            nm.setAlignment(Qt.AlignCenter)
            
            sc = QLabel(f"{primary['score']:,}")
            sc.setStyleSheet("font-size: 28px; font-weight: bold;")
            sc.setAlignment(Qt.AlignCenter)
            
            gr = QLabel(primary['grade'])
            gr_color = self._get_grade_color(primary['grade'], t)
            gr.setStyleSheet(f"font-size: 22px; font-weight: bold; color: {gr_color};")
            gr.setAlignment(Qt.AlignCenter)
            
            tr = QLabel(primary['tier'])
            tr.setProperty("class", "Muted")
            tr.setAlignment(Qt.AlignCenter)
            
            state = primary['standing'].get("percentile")
            if state is None:
                st_lbl = QLabel("No Data")
                st_lbl.setStyleSheet(f"color: {t['text_muted']}; font-weight: bold; font-size: 11px;")
            else:
                st_lbl = QLabel(f"🌐 World Top {100 - state}%")
                st_lbl.setStyleSheet(f"color: {t['success']}; font-weight: bold; font-size: 11px;")
            st_lbl.setAlignment(Qt.AlignCenter)
            
            cl.addWidget(nm)
            cl.addWidget(sc)
            cl.addWidget(gr)
            cl.addWidget(tr)
            cl.addWidget(st_lbl)
            
            ext = data.get("extended")
            if ext and ext['score'] > 0:
                div = QFrame()
                div.setFixedHeight(1)
                div.setStyleSheet("background: transparent; border: none; border-top: 1px dashed rgba(255,255,255,0.12);")
                cl.addWidget(div)
                
                el = QLabel(f"Extended: {ext['score']:,} ({ext['grade']})")
                el.setProperty("class", "Muted")
                el.setAlignment(Qt.AlignCenter)
                cl.addWidget(el)
            
            cl.addStretch()
            btn_deep = QPushButton("View Deep Dive →")
            btn_deep.setCursor(Qt.PointingHandCursor)
            btn_deep.setStyleSheet(f"background-color: transparent; color: {t['text_main']}; border: 1px solid {t['border_light']}; border-radius: 4px; padding: 4px;")
            btn_deep.clicked.connect(lambda checked, n=name, d=data: self._show_deep_dive(n, d))
            cl.addWidget(btn_deep)
            
            self.grid.addWidget(card, row, col)
            col += 1
            if col > 2:
                col = 0
                row += 1

    def _show_deep_dive(self, name, data):
        self.deep_title.setText(f"{name} Deep Dive")
        
        while self.deep_layout.count():
            item = self.deep_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        tests = []
        primary = data.get("primary")
        if primary and "tests" in primary:
            tests.extend(primary["tests"])
            
        ext = data.get("extended")
        if ext and "tests" in ext:
            tests.extend(ext["tests"])
            
        if not tests:
            l = QLabel("No detailed tests available.")
            l.setProperty("class", "Muted")
            self.deep_layout.addWidget(l)
            self.deep_layout.addStretch()
            self.stack.setCurrentIndex(1)
            return

        cat = CollapsibleCategory("All Tests")
        for t in tests:
            t_name = t.get("name", "Test")
            val = f"{t.get('value', 0)} {t.get('unit', '')}"
            if t.get("error"):
                val = f"❌ {t['error']}"
            sc = t.get("score", 0)
            
            grade = "F"
            if sc >= 95000: grade = "S"
            elif sc >= 80000: grade = "A"
            elif sc >= 60000: grade = "B"
            elif sc >= 40000: grade = "C"
            elif sc >= 20000: grade = "D"
            
            cat.add_result_row(t_name, val, sc, grade)
            
        self.deep_layout.addWidget(cat)
        self.deep_layout.addStretch()
        
        self.stack.setCurrentIndex(1)

    def _get_grade_color(self, grade, t):
        mapping = {
            "S": t["grade_s"], "A": t["grade_a"], "B": t["grade_b"],
            "C": t["grade_c"], "D": t["grade_d"], "F": t["grade_f"],
        }
        return mapping.get(grade, t["text_muted"])

    def _set_as_baseline(self):
        if not self.store.has_results():
            QMessageBox.warning(self, "No Results", "Run a benchmark first to set baseline.")
            return
        ans = QMessageBox.question(self, "Set Baseline", "Set current results as new baseline?")
        if ans == QMessageBox.StandardButton.Yes:
            self.store.save_all_as_baseline()
            self._load_recent_runs()
            QMessageBox.information(self, "Success", "Baseline updated.")

    def _export_report(self):
        if not self.store.has_results():
            QMessageBox.warning(self, "No Results", "Run a benchmark first to export.")
            return
            
        now = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
        path, _ = QFileDialog.getSaveFileName(self, "Save Report", f"VITALENGINE_report_{now}.html", "HTML Files (*.html);;PDF Files (*.pdf)")
        if path:
            if path.endswith(".pdf"):
                out = self.store.exporter.export_pdf(self.store.current_results, self.store.current_comparisons, self.store.current_ai_text, path)
            else:
                out = self.store.exporter.export_html(self.store.current_results, self.store.current_comparisons, self.store.current_ai_text, path)
            
            if out:
                QMessageBox.information(self, "Export Complete", f"Saved to {out}")

    def on_theme_changed(self):
        self._apply_button_styles()
        t = config.get_theme_colors()
        self.btn_back.setStyleSheet(f"background-color: transparent; color: {t['text_main']}; border: none; font-weight: bold;")
        self.overall_card.update()
        self.overall_badge.update()
        
        # update recent cards
        for i in range(self.recent_layout.count()):
            w = self.recent_layout.itemAt(i).widget()
            if isinstance(w, RecentRunCard):
                w.update()
                
        self._populate_summary()
        self.update()

    def _load_recent_runs(self):
        while self.recent_layout.count():
            item = self.recent_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        # fetch baseline — use CPU as representative; baselines are per-component
        baseline = self.store.history.get_baseline("CPU")
        # Get recent runs across all components, pick unique run dates
        recent_all = self.store.history.get_recent_runs(None, limit=50)
        
        # Deduplicate by run_date (group components from same run)
        # We want the 3 most recent distinct run timestamps
        seen_dates = []
        recent = []
        for r in recent_all:
            date_key = r.get("date", "")[:16]  # truncate to minute precision
            if date_key not in seen_dates:
                seen_dates.append(date_key)
                # Normalize "score" -> "overall_score" for RecentRunCard
                r["overall_score"] = r.get("score", 0)
                recent.append(r)
            if len(recent) >= 3:
                break
        
        if not baseline and not recent:
            lbl = QLabel("No previous result")
            lbl.setProperty("class", "Muted")
            lbl.setStyleSheet("font-size: 13px; font-style: italic; padding: 10px 0;")
            self.recent_layout.addWidget(lbl)
            self.recent_layout.addStretch()
            return

        if baseline:
            card = RecentRunCard(baseline, "Baseline", is_baseline=True)
            card.clicked.connect(self._on_history_clicked)
            self.recent_layout.addWidget(card)

        for r in recent:
            if baseline and r.get("id") == baseline.get("run_id"):
                continue # Skip if already shown as baseline
            
            date_str = r.get("date", "Unknown Date")
            card = RecentRunCard(r, date_str, is_baseline=False)
            card.clicked.connect(self._on_history_clicked)
            self.recent_layout.addWidget(card)
            
        self.recent_layout.addStretch()

    def _on_history_clicked(self, run_data):
        full_run = self.store.history.get_run(run_data.get("id"))
        if full_run:
            self.store.current_results = full_run.get("results", {})
            self._populate_summary()
