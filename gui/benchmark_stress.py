"""
Module 6: Stress Test
Severity grid with live telemetry.
"""
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QLabel, QPushButton, QFrame, QScrollArea
)
from PySide6.QtCore import Qt, QThread, Signal
import config
from gui.benchmark_widgets import PaintedCard, GlassCard
import time

class StressWorkerThread(QThread):
    telemetry_update = Signal(dict)
    
    def __init__(self, mode="cpu"):
        super().__init__()
        self.mode = mode
        from engine.stress_runner import StressRunner
        self.runner = StressRunner(telemetry_callback=self._telemetry_cb)
        
    def _telemetry_cb(self, data):
        self.telemetry_update.emit(data)
        
    def run(self):
        if self.mode == "cpu":
            self.runner.run_cpu_stress()
        elif self.mode == "ram":
            self.runner.run_ram_stress()
        elif self.mode == "gpu":
            self.runner.run_gpu_stress()
        elif self.mode == "system":
            self.runner.run_full_stress()
            
        while not self.runner._stop_event.is_set():
            time.sleep(0.5)

    def stop(self):
        self.runner.stop()

class StressTestCard(QFrame):
    def __init__(self, key, name, desc, icon_text, severity_key, parent=None):
        super().__init__(parent)
        self.key = key
        self.severity_key = severity_key
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(24, 20, 24, 20)
        self.layout.setSpacing(14)
        
        row1 = QHBoxLayout()
        self.icon_lbl = QLabel(icon_text)
        self.icon_lbl.setStyleSheet("font-size: 20px;")
        
        self.name_lbl = QLabel(name)
        self.name_lbl.setStyleSheet("font-size: 15px; font-weight: 700; background: transparent; border: none;")
        
        self.sev_badge = QLabel(self.severity_key.replace("sev_", "").upper())
        self.sev_badge.setAlignment(Qt.AlignCenter)
        
        row1.addWidget(self.icon_lbl)
        row1.addWidget(self.name_lbl)
        row1.addStretch()
        row1.addWidget(self.sev_badge)
        self.layout.addLayout(row1)
        
        self.desc_lbl = QLabel(desc)
        self.desc_lbl.setProperty("class", "Muted")
        self.desc_lbl.setWordWrap(True)
        self.desc_lbl.setStyleSheet("font-size: 12px; background: transparent; border: none;")
        self.layout.addWidget(self.desc_lbl)
        
        self.tele_layout = QVBoxLayout()
        self.time_lbl = QLabel("00:00:00")
        self.time_lbl.setStyleSheet("font-size: 24px; font-weight: 700; background: transparent; border: none;")
        
        self.load_lbl = QLabel("Load: 0%")
        self.load_lbl.setStyleSheet("font-size: 12px; background: transparent; border: none;")
        self.load_lbl.setProperty("class", "Muted")
        
        self.temp_lbl = QLabel("Temp: --°C")
        self.temp_lbl.setStyleSheet("font-size: 12px; background: transparent; border: none;")
        self.temp_lbl.setProperty("class", "Muted")
        
        self.tele_layout.addWidget(self.time_lbl)
        self.tele_layout.addWidget(self.load_lbl)
        self.tele_layout.addWidget(self.temp_lbl)
        self.layout.addLayout(self.tele_layout)
        
        self.layout.addStretch()
        
        self.btn = QPushButton("START")
        self.btn.setCursor(Qt.PointingHandCursor)
        self.layout.addWidget(self.btn)
        
        self._apply_colors()

    def _apply_colors(self):
        t = config.get_theme_colors()
        
        if self.severity_key == "sev_high":
            sev_c = t["warning"]
        elif self.severity_key == "sev_medium":
            sev_c = t.get("info", "#3B82F6")
        elif self.severity_key == "sev_critical":
            sev_c = t["danger"]
        else:
            sev_c = t["text_muted"]
            
        self.sev_color = sev_c
        self.name_lbl.setStyleSheet(f"color: {t['text_main']}; font-size: 15px; font-weight: 700; background: transparent; border: none;")
        self.sev_badge.setStyleSheet(f"color: {sev_c}; background: {sev_c}20; padding: 4px 8px; border-radius: 6px; font-size: 10px; font-weight: 700; border: none;")
        
        self.time_lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 24px; font-weight: 700; background: transparent; border: none;")
        self.load_lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 12px; background: transparent; border: none;")
        self.temp_lbl.setStyleSheet(f"color: {t['text_muted']}; font-size: 12px; background: transparent; border: none;")
        
        if self.btn.text() == "START":
            self.btn.setStyleSheet(f"background-color: {sev_c}; color: #FFF; border: none; font-weight: bold; padding: 8px; border-radius: 6px;")
        else:
            self.btn.setStyleSheet(f"background-color: {t['danger']}; color: #FFF; border: none; font-weight: bold; padding: 8px; border-radius: 6px;")

    def paintEvent(self, event):
        from PySide6.QtGui import QPainter, QPainterPath, QColor, QPen, QBrush
        from PySide6.QtCore import QRectF
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, 14, 14)

        painter.fillPath(path, QBrush(QColor(t["bg_card"])))
        
        border = QColor(self.sev_color)
        border.setAlpha(40)
        painter.setPen(QPen(border, 1.5))
        painter.drawRoundedRect(rect, 14, 14)
        painter.end()

    def changeEvent(self, event):
        from PySide6.QtCore import QEvent
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self._apply_colors()
            self.update()
        super().changeEvent(event)

class BenchmarkStressPage(QWidget):
    def __init__(self, store, main_window):
        super().__init__()
        self.store = store
        self.main_window = main_window
        self.stress_thread = None
        self.stress_cards = {}
        
        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setStyleSheet("background: transparent; border: none;")
        self.content = QWidget()
        self.content_layout = QVBoxLayout(self.content)
        self.content_layout.setContentsMargins(0, 0, 0, 0)
        self.content_layout.setSpacing(16)
        scroll.setWidget(self.content)
        layout.addWidget(scroll)
        
        # Warning Banner
        self.warning_banner = QFrame()
        wl = QHBoxLayout(self.warning_banner)
        wl.setContentsMargins(20, 14, 20, 14)
        icon = QLabel("⚠")
        icon.setStyleSheet("font-size: 18px; font-weight: bold; background: transparent; border: none;")
        self.warn_txt = QLabel("WARNING: Extreme heat & power draw. Monitor temperatures closely. Do not run unattended for extended periods.")
        self.warn_txt.setWordWrap(True)
        self.warn_txt.setStyleSheet("font-size: 12px; font-weight: 600; line-height: 1.5; background: transparent; border: none;")
        wl.addWidget(icon)
        wl.addWidget(self.warn_txt, stretch=1)
        self.content_layout.addWidget(self.warning_banner)
        
        # Grid
        grid_w = QWidget()
        grid = QGridLayout(grid_w)
        grid.setContentsMargins(0, 0, 0, 0)
        grid.setSpacing(16)
        self.content_layout.addWidget(grid_w)
        
        tests = [
            ("cpu", "CPU Burner", "Multi-threaded integer load", "🔥", "sev_high"),
            ("ram", "Memory Torture", "Allocating & scanning VRAM/RAM", "🧠", "sev_medium"),
            ("gpu", "GPU Fire-Strike", "Heavy 3D rendering loop", "⚡", "sev_high"),
            ("system", "Full System Melt", "CPU + GPU + RAM simultaneous", "💥", "sev_critical")
        ]
        
        for i, (key, name, desc, ic, sev) in enumerate(tests):
            card = StressTestCard(key, name, desc, ic, sev)
            card.btn.clicked.connect(lambda checked, k=key: self._toggle_stress(k))
            self.stress_cards[key] = card
            grid.addWidget(card, i//2, i%2)
            
        self.content_layout.addStretch()
        
        # Footer
        self.footer = GlassCard()
        fl = QVBoxLayout(self.footer)
        fl.setContentsMargins(20, 20, 20, 20)
        self.stop_all_btn = QPushButton("🛑 EMERGENCY STOP ALL")
        self.stop_all_btn.setCursor(Qt.PointingHandCursor)
        self.stop_all_btn.setFixedHeight(44)
        self.stop_all_btn.clicked.connect(self._stop_stress)
        fl.addWidget(self.stop_all_btn)
        
        self.content_layout.addWidget(self.footer)
        
        self._apply_colors()

    def _apply_colors(self):
        t = config.get_theme_colors()
        self.warning_banner.setStyleSheet(f"background: {t['warning']}15; border: 1px solid {t['warning']}30; border-radius: 10px;")
        self.warn_txt.setStyleSheet(f"color: {t['warning']}; font-size: 12px; font-weight: 600; line-height: 1.5; background: transparent; border: none;")
        
        self.stop_all_btn.setStyleSheet(f"background: transparent; color: {t['danger']}; border: 1px solid {t['danger']}; border-radius: 10px; font-size: 14px; font-weight: 700;")

    def _toggle_stress(self, key):
        if self.stress_thread and self.stress_thread.isRunning():
            self._stop_stress()
            return
            
        for k, card in self.stress_cards.items():
            if k == key:
                card.btn.setText("STOP")
                card.btn.setStyleSheet(f"background-color: {config.get_theme_colors()['danger']}; color: white; border: none; font-weight: bold; padding: 8px; border-radius: 6px;")
                card.time_lbl.setStyleSheet(f"color: {config.get_theme_colors()['danger']}; font-size: 24px; font-weight: 700; background: transparent; border: none;")
            else:
                card.btn.setEnabled(False)
                
        self.stress_thread = StressWorkerThread(mode=key)
        self.stress_thread.telemetry_update.connect(lambda data, k=key: self._update_stress_telemetry(k, data))
        self.stress_thread.start()

    def _stop_stress(self):
        if self.stress_thread:
            self.stress_thread.stop()
            self.stress_thread.terminate()
            self.stress_thread.wait()
            self.stress_thread = None
            
        t = config.get_theme_colors()
        for k, card in self.stress_cards.items():
            card.btn.setEnabled(True)
            card.btn.setText("START")
            card._apply_colors()

    def _update_stress_telemetry(self, key, data):
        if key not in self.stress_cards: return
        w = self.stress_cards[key]
        
        if "time" in data:
            w.time_lbl.setText(data["time"])
            
        if key == "cpu":
            w.load_lbl.setText(f"Load: {data.get('cpu_load', 0):.1f}%")
            temp = data.get("cpu_temp")
            w.temp_lbl.setText(f"Temp: {temp:.1f}°C" if temp else "Temp: N/A")
        elif key == "ram":
            ram = data.get("ram", {})
            w.load_lbl.setText(f"Usage: {ram.get('percent', 0):.1f}%")
            w.temp_lbl.setText(f"Used: {ram.get('used_gb', 0):.2f} GB")
        elif key == "gpu":
            gpu = data.get("gpu", {})
            w.load_lbl.setText(f"Load: {gpu.get('load_pct', 0):.1f}%")
            temp = gpu.get("temp_c")
            w.temp_lbl.setText(f"Temp: {temp:.1f}°C" if temp else "Temp: N/A")
        elif key == "system":
            w.load_lbl.setText(f"CPU: {data.get('cpu_load', 0):.1f}%")
            temp = data.get("cpu_temp")
            w.temp_lbl.setText(f"CPU Temp: {temp:.1f}°C" if temp else "CPU Temp: N/A")

    def on_theme_changed(self):
        self._apply_colors()
        self.footer.update()
        for card in self.stress_cards.values():
            card.update()
            card._apply_colors()
        self.update()
