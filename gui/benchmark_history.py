"""
Module 4: History
Historical benchmark results, trend chart, and timeline.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QPushButton, QFrame, QScrollArea
)
from PySide6.QtCore import Qt
import config
from gui.benchmark_widgets import PaintedCard, SparklineWidget, GradeBadge, GlassCard


class BenchmarkHistoryPage(QWidget):
    def __init__(self, store, main_window):
        super().__init__()
        self.store = store
        self.main_window = main_window
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(0, 0, 0, 0)
        
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("background: transparent; border: none;")
        self.content = QWidget()
        self.content_layout = QVBoxLayout(self.content)
        self.content_layout.setContentsMargins(0, 0, 0, 0)
        self.content_layout.setSpacing(16)
        scroll.setWidget(self.content)
        self.layout.addWidget(scroll)
        
        # Filter Chips Row
        self.filter_layout = QHBoxLayout()
        self.filter_layout.setSpacing(8)
        
        self.filter_chips = {}
        filters = ["All Components", "CPU", "GPU", "RAM", "Storage"]
        for f in filters:
            btn = QPushButton(f)
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda checked, name=f: self._set_filter(name))
            self.filter_layout.addWidget(btn)
            self.filter_chips[f] = btn
            
        self.filter_layout.addStretch()
        
        self.btn_date = QPushButton("Last 30 Days ▾")
        self.btn_date.setFixedWidth(140)
        self.btn_date.setCursor(Qt.PointingHandCursor)
        self.filter_layout.addWidget(self.btn_date)
        
        self.content_layout.addLayout(self.filter_layout)
        
        # Summary Statistics Row
        self.stats_layout = QHBoxLayout()
        self.stats_layout.setSpacing(16)
        
        self.stat_cards = []
        stats_def = [
            ("Total Runs", "0", None),
            ("Avg Score", "0", None),
            ("Best Score", "0", "None"),
            ("Worst Score", "0", "None")
        ]
        
        for title, val, sub in stats_def:
            card = GlassCard(radius=10)
            cl = QVBoxLayout(card)
            cl.setContentsMargins(16, 12, 16, 12)
            cl.setSpacing(2)
            
            t_lbl = QLabel(title.upper())
            t_lbl.setProperty("class", "Muted")
            t_lbl.setStyleSheet("font-size: 11px; font-weight: 500; letter-spacing: 0.5px;")
            
            v_lbl = QLabel(val)
            v_lbl.setStyleSheet("font-size: 24px; font-weight: 700;")
            
            cl.addWidget(t_lbl)
            cl.addWidget(v_lbl)
            
            s_lbl = None
            if sub is not None:
                s_lbl = QLabel(sub)
                s_lbl.setStyleSheet("font-size: 11px; font-weight: 500;")
                cl.addWidget(s_lbl)
                
            self.stat_cards.append({"card": card, "val_lbl": v_lbl, "sub_lbl": s_lbl})
            self.stats_layout.addWidget(card, stretch=1)
            
        self.content_layout.addLayout(self.stats_layout)
        
        import pyqtgraph as pg
        self.chart_card = GlassCard()
        cl = QVBoxLayout(self.chart_card)
        cl.setContentsMargins(16, 16, 16, 16)
        
        self.plot_widget = pg.PlotWidget()
        self.plot_widget.setMinimumHeight(240)
        self.plot_widget.setBackground("transparent")
        self.plot_widget.showGrid(x=False, y=True, alpha=0.1)
        self.plot_widget.getAxis("bottom").setPen(pg.mkPen(color=(255,255,255,50)))
        self.plot_widget.getAxis("left").setPen(pg.mkPen(color=(255,255,255,50)))
        self.plot_widget.getAxis("bottom").setTextPen(pg.mkPen(color=(150,150,150)))
        self.plot_widget.getAxis("left").setTextPen(pg.mkPen(color=(150,150,150)))
        
        cl.addWidget(self.plot_widget)
        self.content_layout.addWidget(self.chart_card)
        
        # Timeline Section
        self.content_layout.addSpacing(8)
        self.timeline_header = QLabel("Run History")
        self.timeline_header.setStyleSheet("font-size: 15px; font-weight: 600;")
        self.content_layout.addWidget(self.timeline_header)
        
        self.timeline_layout = QVBoxLayout()
        self.timeline_layout.setSpacing(16)
        self.content_layout.addLayout(self.timeline_layout)
        
        self.content_layout.addStretch()
        
        self.current_filter = "All Components"
        
        self.store.history_loaded.connect(self._on_history_loaded)
        self.store.new_run_completed.connect(self._on_new_run)
        
        self._apply_chip_styles()
        self._load_data()

    def _apply_chip_styles(self):
        t = config.get_theme_colors()
        for name, btn in self.filter_chips.items():
            if name == self.current_filter:
                btn.setStyleSheet(f"background: {t.get('info', '#3B82F6')}20; color: {t.get('info', '#3B82F6')}; border: 1px solid {t.get('info', '#3B82F6')}40; border-radius: 8px; padding: 6px 14px; font-size: 12px; font-weight: 600;")
            else:
                btn.setStyleSheet(f"background: transparent; color: {t['text_muted']}; border: 1px solid {t['border_light']}; border-radius: 8px; padding: 6px 14px; font-size: 12px; font-weight: 500;")
                
        self.btn_date.setStyleSheet(f"background: transparent; color: {t['text_muted']}; border: 1px solid {t['border_light']}; border-radius: 8px; padding: 6px 14px; font-size: 12px; font-weight: 500;")
        
        for i, card_dict in enumerate(self.stat_cards):
            s_lbl = card_dict["sub_lbl"]
            if s_lbl:
                if i == 2:
                    s_lbl.setStyleSheet(f"color: {t['success']}; font-size: 11px; font-weight: 500;")
                elif i == 3:
                    s_lbl.setStyleSheet(f"color: {t['danger']}; font-size: 11px; font-weight: 500;")

    def _set_filter(self, name):
        self.current_filter = name
        self._apply_chip_styles()
        self._load_data()

    def _on_new_run(self, results):
        self._load_data()

    def _on_history_loaded(self, entries):
        pass

    def _load_data(self):
        import pyqtgraph as pg
        filter_str = self.current_filter if self.current_filter != "All Components" else "all"
        entries = self.store.get_history_entries(filter_str)
        runs = self.store.get_recent_runs(filter_str)
        
        while self.timeline_layout.count():
            item = self.timeline_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        t = config.get_theme_colors()
        
        # Populate Chart
        self.plot_widget.clear()
        
        colors = [t.get('accent', '#3B82F6'), t.get('success', '#22C55E'), t.get('warning', '#F59E0B'), t.get('purple', '#8B5CF6')]
        c_idx = 0
        
        if entries:
            for entry in entries:
                scores = entry.get("scores", [])
                if not scores: continue
                
                pen = pg.mkPen(color=colors[c_idx % len(colors)], width=2)
                self.plot_widget.plot(range(len(scores)), scores, pen=pen, symbol='o', symbolSize=6, symbolBrush=colors[c_idx % len(colors)])
                c_idx += 1
                
        # Populate Timeline
        if not runs:
            lbl = QLabel("No history found for the selected filter.")
            lbl.setProperty("class", "Muted")
            self.timeline_layout.addWidget(lbl)
        else:
            for r in runs:
                entry = GlassCard(radius=10)
                el = QHBoxLayout(entry)
                el.setContentsMargins(20, 14, 20, 14)
                
                left_v = QVBoxLayout()
                left_v.setSpacing(2)
                d_lbl = QLabel(f"{r['component']} · {r['date']}")
                d_lbl.setStyleSheet("font-size: 13px; font-weight: 600;")
                dur_lbl = QLabel("Duration: " + r.get("duration", "N/A"))
                dur_lbl.setProperty("class", "Muted")
                dur_lbl.setStyleSheet("font-size: 11px;")
                left_v.addWidget(d_lbl)
                left_v.addWidget(dur_lbl)
                
                el.addLayout(left_v, stretch=1)
                
                # Fetch sparkline for this run's component if available
                spark_data = [e['scores'] for e in entries if e['component'] == r['component']]
                if spark_data and len(spark_data[0]) > 0:
                    spark = spark_data[0] # Actually, spark is the last N runs of that component
                else:
                    spark = [r['score']]
                    
                spark_widget = SparklineWidget(values=spark)
                el.addWidget(spark_widget)
                
                el.addStretch(1)
                
                right_v = QVBoxLayout()
                right_v.setSpacing(0)
                sc_lbl = QLabel(f"{r['score']:,}")
                sc_lbl.setStyleSheet("font-size: 26px; font-weight: 700;")
                sc_lbl.setAlignment(Qt.AlignRight)
                
                grade = r['grade']
                gr_lbl = QLabel(f"GRADE {grade}")
                
                mapping = {
                    "S": t.get("grade_s", "#22C55E"), "A": t.get("grade_a", "#10B981"), "B": t.get("grade_b", "#3B82F6"),
                    "C": t.get("grade_c", "#F59E0B"), "D": t.get("grade_d", "#F97316"), "F": t.get("grade_f", "#EF4444"),
                }
                c = mapping.get(grade, t.get('text_muted', '#8B95A8'))
                
                gr_lbl.setStyleSheet(f"color: {c}; font-size: 12px; font-weight: 700; letter-spacing: 1.5px;")
                gr_lbl.setAlignment(Qt.AlignRight)
                
                right_v.addWidget(sc_lbl)
                right_v.addWidget(gr_lbl)
                
                el.addLayout(right_v)
                self.timeline_layout.addWidget(entry)

        # Update Stats
        total_runs = len(runs)
        avg_score = sum(r['score'] for r in runs) / total_runs if total_runs else 0
        best_run = max(runs, key=lambda x: x['score']) if runs else None
        worst_run = min(runs, key=lambda x: x['score']) if runs else None
        
        self.stat_cards[0]["val_lbl"].setText(str(total_runs))
        self.stat_cards[1]["val_lbl"].setText(f"{avg_score:.1f}")
        self.stat_cards[2]["val_lbl"].setText(f"{best_run['score']:,}" if best_run else "0")
        self.stat_cards[2]["sub_lbl"].setText(best_run['date'][:10] if best_run else "None")
        self.stat_cards[3]["val_lbl"].setText(f"{worst_run['score']:,}" if worst_run else "0")
        self.stat_cards[3]["sub_lbl"].setText(worst_run['date'][:10] if worst_run else "None")

    def on_theme_changed(self):
        self._apply_chip_styles()
        for card_dict in self.stat_cards:
            card_dict["card"].update()
        self.chart_card.update()
        self._load_data()
        self.update()
