"""
Module 1: Benchmark Command Center
Interactive toggle cards + command footer to launch benchmarks.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QLabel, QPushButton, QProgressBar, QFrame, QMessageBox, QGraphicsDropShadowEffect, QScrollArea
)
from PySide6.QtCore import Qt, QThread, Signal
from PySide6.QtGui import QColor
import config
from gui.benchmark_widgets import ComponentToggleCard, GradeBadge, PaintedCard, GlassCard, RecentRunCard

class BenchmarkWorkerThread(QThread):
    result_ready = Signal(dict)
    progress_update = Signal(str, int)
    
    def __init__(self, components=None):
        super().__init__()
        self.components = components or []
        from engine.benchmark_runner import BenchmarkRunner
        self.runner = BenchmarkRunner(progress_callback=self._cb)
        
    def _cb(self, msg, pct):
        self.progress_update.emit(msg, pct)
        
    def run(self):
        try:
            res = self.runner.run_all(self.components)
            self.result_ready.emit(res)
        except Exception as e:
            self.result_ready.emit({'error': str(e)})

    def cancel(self):
        if self.runner:
            self.runner.cancel()


class BenchmarkRunPage(QWidget):
    def __init__(self, store, main_window):
        super().__init__()
        self.store = store
        self.main_window = main_window
        self.runner_thread = None
        self.comp_cards = {}
        
        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(0, 0, 0, 0)
        self.main_layout.setSpacing(20)

        # Scroll Area for main content
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("background: transparent; border: none;")
        self.content = QWidget()
        layout = QVBoxLayout(self.content)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(20)
        scroll.setWidget(self.content)
        self.main_layout.addWidget(scroll, stretch=1)
        
        # Header
        header = QHBoxLayout()
        header_text = QVBoxLayout()
        title = QLabel("Hardware Benchmark")
        title.setStyleSheet("font-size: 24px; font-weight: bold;")
        sub = QLabel("Test CPU, GPU, RAM, Storage, and System Performance")
        sub.setProperty("class", "Muted")
        header_text.addWidget(title)
        header_text.addWidget(sub)
        header.addLayout(header_text)
        header.addStretch()
        layout.addLayout(header)

        # Removed recent_layout and deep_dive_pane

        # Select All
        sel_layout = QHBoxLayout()
        sel_layout.addStretch()
        self.select_all_btn = QPushButton("Select All")
        self.select_all_btn.setStyleSheet("color: #8B95A8; background: transparent; border: none; text-decoration: underline;")
        self.select_all_btn.setCursor(Qt.PointingHandCursor)
        self.select_all_btn.clicked.connect(self._toggle_all)
        sel_layout.addWidget(self.select_all_btn)
        layout.addLayout(sel_layout)

        # 4x2 Grid for Components
        grid_widget = GlassCard()
        grid = QGridLayout(grid_widget)
        grid.setSpacing(16)
        
        # Break out components individually
        components_def = [
            ("CPU", "CPU", []),
            ("CPU Extended", "CPU_Extended", []),
            ("GPU", "GPU", []),
            ("GPU Extended", "GPU_Extended", []),
            ("RAM", "RAM", []),
            ("RAM Extended", "RAM_Extended", []),
            ("Storage", "SSD", ["HDD"]),
            ("System", "System", [])
        ]
        
        self.comp_cards = {}
        row, col = 0, 0
        
        for comp_def in components_def:
            parent_name = comp_def[0]
            primary_name = comp_def[1]
            ext_names = comp_def[2]
            
            card = ComponentToggleCard(
                name=parent_name,
                display_name=parent_name,
                ref_score=0,
                ref_grade="?"
            )
            card.toggled.connect(self._on_card_toggled)
            self.comp_cards[parent_name] = {
                "card": card,
                "primary": primary_name,
                "extended": ext_names
            }
            grid.addWidget(card, row, col)
            col += 1
            if col > 3:
                col = 0
                row += 1
                
        layout.addWidget(grid_widget)
        layout.addStretch()
        
        # Command Footer (Sticky at bottom)
        self.footer = GlassCard()
        footer_layout = QHBoxLayout(self.footer)
        footer_layout.setContentsMargins(20, 20, 20, 20)
        footer_layout.setSpacing(20)
        
        self.grade_badge = GradeBadge("?")
        
        score_vbox = QVBoxLayout()
        self.overall_score_lbl = QLabel("0")
        self.overall_score_lbl.setStyleSheet("font-size: 32px; font-weight: bold;")
        self.tier_lbl = QLabel("No Data")
        self.tier_lbl.setProperty("class", "Muted")
        score_vbox.addWidget(self.overall_score_lbl)
        score_vbox.addWidget(self.tier_lbl)
        
        footer_layout.addWidget(self.grade_badge)
        footer_layout.addLayout(score_vbox)
        footer_layout.addStretch()
        
        right_vbox = QVBoxLayout()
        self.run_btn = QPushButton("START BENCHMARK")
        self.run_btn.setFixedSize(220, 45)
        self.run_btn.setCursor(Qt.PointingHandCursor)
        self._apply_run_btn_style()
        
        self.glow_effect = QGraphicsDropShadowEffect()
        self.glow_effect.setBlurRadius(25)
        self.glow_effect.setColor(QColor(config.get_theme_colors()["success"]))
        self.glow_effect.setOffset(0, 0)
        self.run_btn.setGraphicsEffect(self.glow_effect)
        
        self.run_btn.clicked.connect(self._start_benchmark)
        
        right_vbox.addWidget(self.run_btn)
        
        self.prog_bar = QProgressBar()
        self.prog_bar.setFixedHeight(12)
        self.prog_bar.setTextVisible(False)
        self.prog_bar.hide()
        self.prog_lbl = QLabel("")
        self.prog_lbl.setProperty("class", "Muted")
        self.prog_lbl.hide()
        
        right_vbox.addWidget(self.prog_bar)
        right_vbox.addWidget(self.prog_lbl)
        
        footer_layout.addLayout(right_vbox)
        self.main_layout.addWidget(self.footer)
        
        self._update_footer_score()
        self._update_cards()
        
        self.store.new_run_completed.connect(self._on_store_updated)
        self.store.baseline_updated.connect(self._on_store_updated)

    def _on_store_updated(self, *args):
        self._update_cards()
        self._update_footer_score()
        
    def _update_cards(self):
        ref_mode = getattr(config, 'RUN_TAB_HISTORY_MODE', 'recent')

        # Batch fetch all reference data in ONE query
        if ref_mode == "baseline":
            ref_data = self.store.history.get_all_baselines()
        else:
            ref_data = self.store.history.get_latest_per_component()

        for d in self.comp_cards.values():
            primary_name = d["primary"]
            card = d["card"]

            comp_data = ref_data.get(primary_name, {})
            ref_score = comp_data.get("overall_score", 0) if ref_mode == "baseline" else comp_data.get("score", 0)
            ref_grade = comp_data.get("grade", "?")

            card.set_reference(ref_score, ref_grade)

    def _apply_run_btn_style(self):
        t = config.get_theme_colors()
        self.run_btn.setStyleSheet(f'''
            QPushButton {{
                background-color: {t["success"]};
                color: #ffffff;
                border: none;
                border-radius: 10px;
                font-size: 14px;
                font-weight: bold;
            }}
            QPushButton:hover {{
                background-color: {t["accent_hover"]};
            }}
        ''')

    def _toggle_all(self):
        any_unchecked = any(not d["card"].isChecked() for d in self.comp_cards.values())
        for d in self.comp_cards.values():
            d["card"].setChecked(any_unchecked)

    def _on_card_toggled(self, name, is_checked):
        pass

    def get_selected_components(self):
        selected = []
        for d in self.comp_cards.values():
            if d["card"].isChecked():
                selected.append(d["primary"])
                selected.extend(d["extended"])
        return selected

    def _update_footer_score(self):
        overall = self.store.get_overall_score()
        self.overall_score_lbl.setText(f"{overall.get('overall_score', 0):,}")
        self.tier_lbl.setText(overall.get('overall_tier', 'No Data'))
        self.grade_badge.set_grade(overall.get('overall_grade', '?'))

    def _start_benchmark(self):
        comps = self.get_selected_components()
        if not comps:
            QMessageBox.warning(self, "No Components", "Please select at least one component.")
            return

        if self.runner_thread and self.runner_thread.isRunning():
            self.runner_thread.cancel()
            self.run_btn.setText("Cancelling...")
            self.run_btn.setEnabled(False)
            t = config.get_theme_colors()
            self.run_btn.setStyleSheet(f"background-color: {t['danger']}; color: white; border: none; border-radius: 10px; font-weight: bold;")
            return
            
        self.run_btn.setText("STOP")
        t = config.get_theme_colors()
        self.run_btn.setStyleSheet(f"background-color: {t['danger']}; color: white; border: none; border-radius: 10px; font-weight: bold;")
        self.glow_effect.setColor(QColor(t['danger']))
        
        self.prog_bar.show()
        self.prog_bar.setValue(0)
        self.prog_lbl.show()
        self.prog_lbl.setText("Initializing...")
        
        self.runner_thread = BenchmarkWorkerThread(components=comps)
        self.runner_thread.progress_update.connect(self._update_progress)
        self.runner_thread.result_ready.connect(self._on_benchmark_done)
        self.runner_thread.start()

    def _update_progress(self, msg, pct):
        self.prog_bar.setValue(pct)
        self.prog_lbl.setText(msg)

    def _on_benchmark_done(self, full_results):
        self.prog_bar.hide()
        self.prog_lbl.hide()
        self.run_btn.setEnabled(True)
        self.run_btn.setText("START BENCHMARK")
        self._apply_run_btn_style()
        t = config.get_theme_colors()
        self.glow_effect.setColor(QColor(t['success']))

        if "error" in full_results:
            QMessageBox.critical(self, "Error", full_results["error"])
            return

        self.store.add_run(full_results)
        self._update_footer_score()
        
    def on_theme_changed(self):
        self._apply_run_btn_style()
        self.grade_badge.update()
        for d in self.comp_cards.values():
            d["card"].update()
        self.footer.update()
        
        self.update()
