"""
Module 3: Compare
Side-by-side comparison of two benchmark runs.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QLabel, QPushButton, QFrame, QScrollArea
)
from PySide6.QtCore import Qt
import config
from gui.benchmark_widgets import PaintedCard, GlassCard

class BenchmarkComparePage(QWidget):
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
        self.content_layout.setSpacing(20)
        scroll.setWidget(self.content)
        self.layout.addWidget(scroll)
        
        # Selector row
        sel_row = QHBoxLayout()
        sel_row.setSpacing(16)
        
        # Run A
        self.card_a = GlassCard()
        la = QHBoxLayout(self.card_a)
        la.setContentsMargins(16, 12, 16, 12)
        self.lbl_a = QLabel("RUN A")
        self.lbl_a.setStyleSheet("font-weight: 700; font-size: 11px; letter-spacing: 1.5px;")
        self.btn_a = QPushButton("Baseline ▾")
        self.btn_a.setCursor(Qt.PointingHandCursor)
        la.addWidget(self.lbl_a)
        la.addStretch()
        la.addWidget(self.btn_a)
        
        # VS label
        self.vs_lbl = QLabel("VS")
        self.vs_lbl.setStyleSheet("font-size: 16px; font-weight: 800; letter-spacing: 2px;")
        self.vs_lbl.setAlignment(Qt.AlignCenter)
        self.vs_lbl.setFixedWidth(48)
        
        # Run B
        self.card_b = GlassCard()
        lb = QHBoxLayout(self.card_b)
        lb.setContentsMargins(16, 12, 16, 12)
        self.lbl_b = QLabel("RUN B")
        self.lbl_b.setStyleSheet("font-weight: 700; font-size: 11px; letter-spacing: 1.5px;")
        self.btn_b = QPushButton("Current ▾")
        self.btn_b.setCursor(Qt.PointingHandCursor)
        lb.addWidget(self.lbl_b)
        lb.addStretch()
        lb.addWidget(self.btn_b)
        
        sel_row.addWidget(self.card_a, stretch=1)
        sel_row.addWidget(self.vs_lbl)
        sel_row.addWidget(self.card_b, stretch=1)
        
        self.content_layout.addLayout(sel_row)
        
        # Compare table card
        self.table_card = GlassCard()
        self.table_layout = QVBoxLayout(self.table_card)
        self.table_layout.setContentsMargins(0, 0, 0, 0)
        self.table_layout.setSpacing(0)
        
        self.content_layout.addWidget(self.table_card)
        self.content_layout.addStretch()
        
        self.store.new_run_completed.connect(self._on_new_run)
        
        self._apply_colors()
        self._populate_table()

    def _apply_colors(self):
        t = config.get_theme_colors()
        self.lbl_a.setStyleSheet(f"color: {t.get('info', '#3B82F6')}; font-weight: 700; font-size: 11px; letter-spacing: 1.5px;")
        self.lbl_b.setStyleSheet(f"color: {t.get('purple', '#a855f7')}; font-weight: 700; font-size: 11px; letter-spacing: 1.5px;")
        self.vs_lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 16px; font-weight: 800; letter-spacing: 2px;")
        
        btn_style = f"background: transparent; color: {t['text_main']}; border: 1px solid {t['border_light']}; border-radius: 8px; padding: 6px 12px; font-weight: 500;"
        self.btn_a.setStyleSheet(btn_style)
        self.btn_b.setStyleSheet(btn_style)

    def _on_new_run(self, results):
        self._populate_table()

    def _populate_table(self):
        while self.table_layout.count():
            item = self.table_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        comps = ["CPU", "CPU_Extended", "GPU", "GPU_Extended", "RAM", "RAM_Extended", "Storage", "System"]
        
        if not self.store.current_comparisons:
            l = QLabel("No comparison data available. Run a benchmark first.")
            l.setProperty("class", "Muted")
            l.setStyleSheet("padding: 20px;")
            self.table_layout.addWidget(l)
            return
            
        t = config.get_theme_colors()
        
        # Header
        hdr = QFrame()
        hdr.setStyleSheet(f"background: rgba(255,255,255,0.02); border-bottom: 1px solid {t['border_light']};")
        hl = QHBoxLayout(hdr)
        hl.setContentsMargins(20, 12, 20, 12)
        
        h_comp = QLabel("COMPONENT")
        h_a = QLabel("RUN A")
        h_b = QLabel("RUN B")
        h_delta = QLabel("DELTA")
        
        for lbl in (h_comp, h_a, h_b, h_delta):
            lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 11px; font-weight: 600; letter-spacing: 1px;")
            
        h_a.setFixedWidth(120)
        h_a.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        h_b.setFixedWidth(120)
        h_b.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        h_delta.setFixedWidth(64)
        h_delta.setAlignment(Qt.AlignCenter)
        
        hl.addWidget(h_comp)
        hl.addStretch()
        hl.addWidget(h_a)
        hl.addWidget(h_b)
        hl.addWidget(h_delta)
        
        self.table_layout.addWidget(hdr)
        
        for i, comp in enumerate(comps):
            data_comp = comp
            if comp == "Storage" and "Storage" not in self.store.current_comparisons:
                if "SSD" in self.store.current_comparisons:
                    data_comp = "SSD"
                    
            cmp_data = self.store.get_compare_data(data_comp)
            
            row = QFrame()
            if i % 2 != 0:
                row.setStyleSheet(f"background: rgba(255,255,255,0.015); border-bottom: 1px solid {t['border_light']};")
            else:
                row.setStyleSheet(f"background: transparent; border-bottom: 1px solid {t['border_light']};")
                
            rl = QHBoxLayout(row)
            rl.setContentsMargins(20, 10, 20, 10)
            
            c_nm = QLabel(comp.replace("_Extended", " Extended"))
            c_nm.setStyleSheet(f"color: {t['text_main']}; font-size: 13px; font-weight: 600;")
            c_nm.setMinimumWidth(120)
            rl.addWidget(c_nm)
            rl.addStretch()
            
            if not cmp_data:
                m = QLabel("—")
                m.setProperty("class", "Muted")
                m.setAlignment(Qt.AlignCenter)
                rl.addWidget(m)
                self.table_layout.addWidget(row)
                continue
                
            base_score = cmp_data.get("baseline_score", 0)
            curr_score = cmp_data.get("current_score", 0)
            delta = cmp_data.get("delta_pct", 0.0)
            
            # Bar A
            w_a = QWidget()
            w_a.setFixedWidth(120)
            wal = QHBoxLayout(w_a)
            wal.setContentsMargins(0, 0, 0, 0)
            
            bar_a_bg = QFrame()
            bar_a_bg.setFixedSize(80, 8)
            bar_a_bg.setStyleSheet(f"background: {t.get('border_light', '#e2e8f0')}; border-radius: 4px;")
            bar_a_fill = QFrame(bar_a_bg)
            bar_a_fill.setFixedHeight(8)
            w_a_px = min(80, max(4, int((base_score / 100000) * 80)))
            bar_a_fill.setFixedWidth(w_a_px)
            bar_a_fill.setStyleSheet(f"background: {t.get('info', '#3B82F6')}; border-radius: 4px;")
            
            sc_a = QLabel(str(base_score))
            sc_a.setStyleSheet(f"color: {t['text_darker']}; font-size: 13px; font-weight: 500;")
            sc_a.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
            
            wal.addWidget(bar_a_bg)
            wal.addWidget(sc_a)
            rl.addWidget(w_a)
            
            # Bar B
            w_b = QWidget()
            w_b.setFixedWidth(120)
            wbl = QHBoxLayout(w_b)
            wbl.setContentsMargins(0, 0, 0, 0)
            
            bar_b_bg = QFrame()
            bar_b_bg.setFixedSize(80, 8)
            bar_b_bg.setStyleSheet(f"background: {t.get('border_light', '#e2e8f0')}; border-radius: 4px;")
            bar_b_fill = QFrame(bar_b_bg)
            bar_b_fill.setFixedHeight(8)
            w_b_px = min(80, max(4, int((curr_score / 100000) * 80)))
            bar_b_fill.setFixedWidth(w_b_px)
            bar_b_fill.setStyleSheet(f"background: {t.get('purple', '#a855f7')}; border-radius: 4px;")
            
            sc_b = QLabel(str(curr_score))
            sc_b.setStyleSheet(f"color: {t['text_darker']}; font-size: 13px; font-weight: 500;")
            sc_b.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
            
            wbl.addWidget(bar_b_bg)
            wbl.addWidget(sc_b)
            rl.addWidget(w_b)
            
            # Delta
            d_lbl = QLabel()
            d_lbl.setFixedWidth(64)
            d_lbl.setAlignment(Qt.AlignCenter)
            d_str = f"{delta:+.1f}%"
            if delta > 0:
                d_lbl.setText(d_str)
                d_lbl.setStyleSheet(f"color: {t['success']}; font-size: 12px; font-weight: 600;")
            elif delta < 0:
                d_lbl.setText(d_str)
                d_lbl.setStyleSheet(f"color: {t['danger']}; font-size: 12px; font-weight: 600;")
            else:
                d_lbl.setText("0.0%")
                d_lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 12px; font-weight: 500;")
                
            rl.addWidget(d_lbl)
            self.table_layout.addWidget(row)

    def on_theme_changed(self):
        self._apply_colors()
        self.card_a.update()
        self.card_b.update()
        self.table_card.update()
        self._populate_table()
        self.update()
