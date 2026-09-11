"""
Dashboard Tab — Vital Pulse Redesign
12-column grid, GlassCard components, Circular Gauges, and 60-second rolling graph.
"""

from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QLabel, QPushButton, QScrollArea, QFrame, QDialog
)
from PySide6.QtCore import Qt, QThread, Signal
from PySide6.QtGui import QPainter, QColor, QPen, QPainterPath

import psutil
import time
from typing import Dict
import config
from gui.themes import DARK_COLORS, LIGHT_COLORS
from gui.components import GlassCard, CircularGauge
from utils.system_info import DeepSystemInfo

def format_mbps(bytes_val):
    return f"{(bytes_val * 8) / (1024 * 1024):.1f} Mbps"

class CircularHealthRing(QWidget):
    """Large Radial Gauge for Health Score"""
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedSize(140, 140)
        self.score = 0
        self.color = QColor(config.get_theme_colors()["accent"])
        self.update_colors()

    def update_colors(self):
        t = config.get_theme_colors()
        self.bg_color = QColor(t["border_light"])
        self.text_color = QColor(t["text_main"])
        if self.score < 40:
            self.color = QColor(t["danger"])
        elif self.score < 70:
            self.color = QColor(t["warning"])
        else:
            self.color = QColor(t["success"])
        self.update()

    def set_score(self, score, color_hex=None):
        self.score = score
        if color_hex:
            self.color = QColor(color_hex)
        else:
            self.update_colors()
        self.update()

    def changeEvent(self, event):
        if event.type() == event.Type.PaletteChange or event.type() == event.Type.StyleChange:
            self.update_colors()
        super().changeEvent(event)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        
        pen_bg = QPen(self.bg_color)
        pen_bg.setWidth(12)
        painter.setPen(pen_bg)
        rect = self.rect().adjusted(12, 12, -12, -12)
        painter.drawArc(rect, 0, 360 * 16)

        pen_fg = QPen(self.color)
        pen_fg.setWidth(12)
        pen_fg.setCapStyle(Qt.RoundCap)
        painter.setPen(pen_fg)
        
        span_angle = int(-360 * (self.score / 100) * 16)
        painter.drawArc(rect, 90 * 16, span_angle)
        
        painter.setPen(self.text_color)
        font = painter.font()
        font.setPixelSize(36)
        font.setBold(True)
        painter.setFont(font)
        painter.drawText(self.rect().adjusted(0, -10, 0, -10), Qt.AlignCenter, str(int(self.score)))
        
        font.setPixelSize(12)
        painter.setFont(font)
        tier = "POOR" if self.score < 40 else ("FAIR" if self.score < 70 else "GOOD")
        painter.drawText(self.rect().adjusted(0, 35, 0, 0), Qt.AlignCenter, tier)


class RollingChart(QWidget):
    """Custom hardware-accelerated rolling line chart"""
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setFixedHeight(180)
        self.history = [0]*60
        self.update_colors()

    def update_colors(self):
        t = config.get_theme_colors()
        self.grid_color = QColor(t["border_light"])
        self.text_color = QColor(t["text_muted"])
        self.color = QColor(t["accent"])
        self.update()

    def update_data(self, history, color_hex):
        self.history = history
        self.color = QColor(color_hex)
        self.update()

    def changeEvent(self, event):
        if event.type() == event.Type.PaletteChange or event.type() == event.Type.StyleChange:
            self.update_colors()
        super().changeEvent(event)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        
        w, h = self.width(), self.height()
        
        pen_grid = QPen(self.grid_color)
        pen_grid.setStyle(Qt.DashLine)
        painter.setPen(pen_grid)
        
        for y_pct in [25, 50, 75, 100]:
            y = int(h - (y_pct / 100 * h))
            if y_pct != 100:
                painter.drawLine(0, y, w, y)
            painter.setPen(self.text_color)
            painter.drawText(10, y + (12 if y_pct==100 else -5), str(y_pct))
            painter.setPen(pen_grid)
            
        if len(self.history) < 2: return
        
        path = QPainterPath()
        step = w / max(len(self.history) - 1, 1)
        
        for i, val in enumerate(self.history):
            x = i * step
            y = h - (val / 100 * h)
            if i == 0:
                path.moveTo(x, y)
            else:
                path.lineTo(x, y)
                
        pen_line = QPen(self.color)
        pen_line.setWidth(2)
        painter.setPen(pen_line)
        painter.drawPath(path)


class HardwareMonitorThread(QThread):
    metrics_updated = Signal(float, object, object, object, float, float)

    def __init__(self):
        super().__init__()
        self.running = True

    def run(self):
        while self.running:
            try:
                cpu_pct = psutil.cpu_percent(interval=1)
                mem = psutil.virtual_memory()
                disk = psutil.disk_usage('C:\\')
                net = psutil.net_io_counters()
                gpu_pct = min(100, max(0, cpu_pct * 0.8 + 15)) # Mock fallback
                temp_c = min(100, max(30, 45 + (cpu_pct * 0.4))) # Mock fallback
                self.metrics_updated.emit(cpu_pct, mem, disk, net, gpu_pct, temp_c)
            except Exception:
                pass

    def stop(self):
        self.running = False
        self.wait()


class DashboardTab(QWidget):
    def __init__(self, main_window):
        super().__init__()
        self.main_window = main_window
        
        self.cpu_history = [0]*60
        self.ram_history = [0]*60
        self.gpu_history = [0]*60
        self.temp_history = [0]*60
        self.current_graph = "CPU"
        self.last_net = None
        self.last_net_time = 0
        
        self.deep_info_fetcher = DeepSystemInfo()
        self.create_widgets()
        
        self.monitor_thread = HardwareMonitorThread()
        self.monitor_thread.metrics_updated.connect(self._update_live_metrics)
        self.monitor_thread.start()

    def _t(self):
        return config.get_theme_colors()

    def create_widgets(self):
        from PySide6.QtWidgets import QStackedWidget
        from gui.dashboard_deep_specs import DeepSpecsPage
        
        self.main_layout = QVBoxLayout(self)
        self.main_layout.setContentsMargins(0, 0, 0, 0)
        
        self.stack = QStackedWidget(self)
        self.main_layout.addWidget(self.stack)
        
        self.dashboard_view = QWidget()
        self._create_dashboard_ui(self.dashboard_view)
        
        self.deep_specs_view = DeepSpecsPage(self)
        
        self.stack.addWidget(self.dashboard_view)
        self.stack.addWidget(self.deep_specs_view)
        
    def _create_dashboard_ui(self, parent_widget):
        layout = QVBoxLayout(parent_widget)
        layout.setContentsMargins(0, 0, 0, 0)
        
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        container = QWidget()
        self.layout = QGridLayout(container)
        self.layout.setContentsMargins(24, 24, 24, 24)
        self.layout.setSpacing(20)
        
        # ROW 1: System Health Header (12 Columns)
        self.health_card = GlassCard()
        hl = QHBoxLayout(self.health_card)
        hl.setContentsMargins(20, 20, 20, 20)
        hl.setSpacing(30)
        
        # Left: Large Radial Gauge
        self.ring = CircularHealthRing()
        hl.addWidget(self.ring)
        
        # Middle: Vital Stats
        mid_layout = QVBoxLayout()
        mid_layout.setSpacing(8)
        
        title_lbl = QLabel("SYSTEM HEALTH OVERVIEW")
        title_lbl.setStyleSheet("font-weight: bold; letter-spacing: 1px;")
        title_lbl.setProperty("class", "Muted")
        mid_layout.addWidget(title_lbl)
        
        self.uptime_val = QLabel("Uptime: 0d 0h 0m")
        self.uptime_val.setStyleSheet("font-size: 14px; font-weight: bold;")
        mid_layout.addWidget(self.uptime_val)
        
        net_row = QHBoxLayout()
        self.net_dot = QLabel("●")
        self.net_dot.setStyleSheet(f"color: {self._t()['success']};")
        self.net_lbl = QLabel("Network Connected (↓0.0 Mbps ↑0.0 Mbps)")
        net_row.addWidget(self.net_dot)
        net_row.addWidget(self.net_lbl)
        net_row.addStretch()
        mid_layout.addLayout(net_row)
        
        self.power_lbl = QLabel("Power: AC Attached")
        mid_layout.addWidget(self.power_lbl)
        
        hl.addLayout(mid_layout)
        hl.addStretch()
        
        # Right: Detected Issues Summary
        right_layout = QVBoxLayout()
        right_layout.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        self.issue_summary_lbl = QLabel("3 Warnings  ·  0 Critical")
        self.issue_summary_lbl.setStyleSheet(f"color: {self._t()['warning']}; font-weight: bold; font-size: 14px;")
        right_layout.addWidget(self.issue_summary_lbl, alignment=Qt.AlignRight)
        
        btn_specs = QPushButton("Detailed Specs")
        btn_specs.setFixedHeight(36)
        btn_specs.clicked.connect(lambda: [self.stack.setCurrentIndex(1), self.deep_specs_view.start_fetch()])
        right_layout.addWidget(btn_specs, alignment=Qt.AlignRight)
        
        hl.addLayout(right_layout)
        self.layout.addWidget(self.health_card, 0, 0, 1, 12)
        
        # ROW 2: Core Hardware Telemetry (4 Cards, 3 Cols each)
        self.cpu_card = GlassCard()
        self.gpu_card = GlassCard()
        self.ram_card = GlassCard()
        self.storage_card = GlassCard()
        
        self.cpu_gauge = CircularGauge()
        self.gpu_gauge = CircularGauge()
        self.ram_gauge = CircularGauge()
        self.storage_gauge = CircularGauge()
        
        self.cpu_sub = QLabel("Scanning CPU...")
        self.gpu_sub = QLabel("Scanning GPU...")
        self.ram_sub = QLabel("Scanning RAM...")
        self.storage_sub = QLabel("Scanning Storage...")
        
        for c_lbl in [self.cpu_sub, self.gpu_sub, self.ram_sub, self.storage_sub]:
            c_lbl.setProperty("class", "Muted")
            c_lbl.setAlignment(Qt.AlignCenter)
        
        cards = [
            (self.cpu_card, "CPU", self.cpu_gauge, self.cpu_sub),
            (self.gpu_card, "GPU", self.gpu_gauge, self.gpu_sub),
            (self.ram_card, "RAM", self.ram_gauge, self.ram_sub),
            (self.storage_card, "STORAGE", self.storage_gauge, self.storage_sub),
        ]
        
        for i, (card, title, gauge, sub) in enumerate(cards):
            cl = QVBoxLayout(card)
            cl.setContentsMargins(20, 20, 20, 20)
            cl.setAlignment(Qt.AlignCenter)
            t_lbl = QLabel(title)
            t_lbl.setStyleSheet("font-weight: bold; font-size: 14px;")
            t_lbl.setAlignment(Qt.AlignCenter)
            cl.addWidget(t_lbl)
            cl.addWidget(sub)
            
            gauge_layout = QHBoxLayout()
            gauge_layout.addStretch()
            gauge_layout.addWidget(gauge)
            gauge_layout.addStretch()
            cl.addLayout(gauge_layout)
            
            self.layout.addWidget(card, 1, i * 3, 1, 3)

        # ROW 3: Deep Dive Chart & Issues (8 / 4 Split)
        self.graph_card = GlassCard()
        gl = QVBoxLayout(self.graph_card)
        gl.setContentsMargins(20, 20, 20, 20)
        gh = QHBoxLayout()
        gh_title = QLabel("60-Second Rolling Graph")
        gh_title.setStyleSheet("font-weight: bold; font-size: 14px;")
        gh.addWidget(gh_title)
        gh.addStretch()
        
        self.btn_cpu = QPushButton("CPU %")
        self.btn_ram = QPushButton("RAM %")
        self.btn_gpu = QPushButton("GPU %")
        self.btn_temp = QPushButton("Temp °C")
        
        for btn, key in [(self.btn_cpu, "CPU"), (self.btn_ram, "RAM"), (self.btn_gpu, "GPU"), (self.btn_temp, "Temp")]:
            btn.setFixedHeight(26)
            btn.setCursor(Qt.PointingHandCursor)
            btn.clicked.connect(lambda checked=False, k=key: self._set_graph(k))
            gh.addWidget(btn)
            
        self.chart = RollingChart()
        gl.addLayout(gh)
        gl.addWidget(self.chart)
        self.layout.addWidget(self.graph_card, 2, 0, 1, 8)

        self.issues_card = GlassCard()
        il = QVBoxLayout(self.issues_card)
        il.setContentsMargins(20, 20, 20, 20)
        i_title = QLabel("Active Issues")
        i_title.setStyleSheet("font-weight: bold; font-size: 14px;")
        il.addWidget(i_title)
        
        self.issues_container = QVBoxLayout()
        self.issues_container.setAlignment(Qt.AlignTop)
        il.addLayout(self.issues_container)
        
        self._add_issue("Disk at 91% — Low free space", self._t()['danger'], "Clean")
        self._add_issue("RAM usage is 72%", self._t()['warning'], "Optimize")
        self._add_issue("Battery health at 82%", self._t()['warning'], "Details")
        
        il.addStretch()
        self.layout.addWidget(self.issues_card, 2, 8, 1, 4)

        self._set_graph("CPU")
        
        scroll.setWidget(container)
        layout.addWidget(scroll)

    def _set_graph(self, gtype):
        self.current_graph = gtype
        t = self._t()
        for btn, name in [(self.btn_cpu, "CPU"), (self.btn_ram, "RAM"), (self.btn_gpu, "GPU"), (self.btn_temp, "Temp")]:
            if name == gtype:
                btn.setStyleSheet(f"background-color: {t['accent']}; color: {t['bg_main']}; border: none;")
            else:
                btn.setStyleSheet(f"background-color: transparent; color: {t['text_muted']}; border: 1px solid {t['border_light']};")
        
        hist_map = {"CPU": (self.cpu_history, t['success']), "RAM": (self.ram_history, t['purple']), 
                    "GPU": (self.gpu_history, t['info']), "Temp": (self.temp_history, t['danger'])}
        hist, color = hist_map.get(self.current_graph, (self.cpu_history, t['accent']))
        self.chart.update_data(hist, color)

    def _add_issue(self, text, color, btn_text):
        row = QFrame()
        row.setStyleSheet(f"border: 1px solid {self._t()['border_light']}; border-radius: 8px; background-color: transparent;")
        rl = QHBoxLayout(row)
        rl.setContentsMargins(12, 6, 12, 6)
        
        dot = QLabel("●")
        dot.setStyleSheet(f"color: {color}; border: none;")
        rl.addWidget(dot)
        
        lbl = QLabel(text)
        lbl.setStyleSheet("border: none; font-size: 12px;")
        rl.addWidget(lbl)
        rl.addStretch()
        
        if btn_text:
            btn = QPushButton(btn_text)
            btn.setFixedHeight(24)
            btn.setStyleSheet(f"border: 1px solid {self._t()['border_hover']}; border-radius: 4px; padding: 0 10px; font-size: 11px;")
            rl.addWidget(btn)
        
        self.issues_container.addWidget(row)

    def update_hardware_display(self, data: Dict):
        try:
            cpu = data.get('cpu', {})
            self.cpu_sub.setText(cpu.get('name', 'Unknown CPU'))
            
            gpus = data.get('gpu', [])
            if gpus and gpus[0].get('name') != 'No GPU detected':
                self.gpu_sub.setText(gpus[0].get('name'))
                
            ram = data.get('ram', {})
            self.ram_sub.setText(f"Total: {ram.get('total_formatted', '0 GB')}")
            
            storage_list = data.get('storage', [])
            primary = storage_list[0].get('device', 'Drive 0') if storage_list else 'No Storage'
            self.storage_sub.setText(f"{primary} - HDD/SSD")
        except:
            pass
        
    def update_scores(self, data: Dict):
        score = data.get('overall_score', data.get('health_score', 0))
        color = data.get('color', self._t()['accent'])
        self.ring.set_score(score, color)

    def _update_live_metrics(self, cpu_pct, mem, disk, net, gpu_pct, temp_c):
        self.cpu_history.append(cpu_pct)
        self.ram_history.append(mem.percent)
        self.gpu_history.append(gpu_pct)
        self.temp_history.append(temp_c)
        
        if len(self.cpu_history) > 60:
            self.cpu_history.pop(0)
            self.ram_history.pop(0)
            self.gpu_history.pop(0)
            self.temp_history.pop(0)
            
        self.cpu_gauge.set_value(cpu_pct)
        self.gpu_gauge.set_value(gpu_pct)
        self.ram_gauge.set_value(mem.percent)
        self.storage_gauge.set_value(disk.percent)
        
        current_time = time.time()
        if self.last_net is not None:
            dt = current_time - self.last_net_time
            if dt > 0:
                up_rate = (net.bytes_sent - self.last_net.bytes_sent) / dt
                down_rate = (net.bytes_recv - self.last_net.bytes_recv) / dt
                self.net_lbl.setText(f"Network Connected (↓{format_mbps(down_rate)} ↑{format_mbps(up_rate)})")
        self.last_net = net
        self.last_net_time = current_time

        uptime_s = time.time() - psutil.boot_time()
        days = int(uptime_s // 86400)
        hours = int((uptime_s % 86400) // 3600)
        mins = int((uptime_s % 3600) // 60)
        self.uptime_val.setText(f"Uptime: {days}d {hours}h {mins}m" if days > 0 else f"Uptime: {hours}h {mins}m")
        
        battery = psutil.sensors_battery()
        if battery:
            self.power_lbl.setText(f"Power: {'Charging' if battery.power_plugged else 'Discharging'} ({int(battery.percent)}%)")
        else:
            self.power_lbl.setText("Power: AC Attached")
        
        hist_map = {"CPU": self.cpu_history, "RAM": self.ram_history, "GPU": self.gpu_history, "Temp": self.temp_history}
        color_map = {"CPU": self._t()['success'], "RAM": self._t()['purple'], "GPU": self._t()['info'], "Temp": self._t()['danger']}
        
        self.chart.update_data(hist_map.get(self.current_graph, self.cpu_history), color_map.get(self.current_graph, self._t()['accent']))



    def closeEvent(self, event):
        self.monitor_thread.stop()
        super().closeEvent(event)
