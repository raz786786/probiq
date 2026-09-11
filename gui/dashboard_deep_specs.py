import config
from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QLabel, 
    QPushButton, QFrame, QScrollArea
)
from PySide6.QtCore import Qt, QPropertyAnimation, QVariantAnimation, QEasingCurve, Slot
from engine.async_hw_fetcher import AsyncHWFetcher
import time

class SkeletonAnimator(QVariantAnimation):
    def __init__(self, target_widget, parent=None):
        super().__init__(parent)
        self.target = target_widget
        self.setStartValue(1.0)
        self.setEndValue(0.4)
        self.setDuration(1500)
        self.setEasingCurve(QEasingCurve.InOutSine)
        self.setLoopCount(-1) # Infinite loop
        self.valueChanged.connect(self._update_opacity)
        
    def _update_opacity(self, value):
        # We can simulate opacity by updating a style or applying QGraphicsOpacityEffect
        # For simplicity and performance, QGraphicsOpacityEffect is best
        try:
            from PySide6.QtWidgets import QGraphicsOpacityEffect
            import shiboken6
            if not shiboken6.isValid(self.target):
                self.stop()
                return
            effect = self.target.graphicsEffect()
            if not effect:
                effect = QGraphicsOpacityEffect(self.target)
                self.target.setGraphicsEffect(effect)
            effect.setOpacity(value)
        except RuntimeError:
            self.stop()

class SkeletonCard(QFrame):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setObjectName("hw_section_card_skeleton")
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(0, 0, 0, 0)
        self.layout.setSpacing(0)
        
        # Header
        header = QFrame()
        header.setObjectName("hw_card_header")
        hl = QHBoxLayout(header)
        hl.setContentsMargins(20, 16, 20, 16)
        hl.setSpacing(12)
        
        circ = QFrame()
        circ.setObjectName("skel_circle")
        circ.setFixedSize(20, 20)
        
        line = QFrame()
        line.setObjectName("skel_line")
        line.setFixedSize(180, 16)
        
        hl.addWidget(circ)
        hl.addWidget(line)
        hl.addStretch()
        self.layout.addWidget(header)
        
        # Hero row
        hero = QFrame()
        hero.setObjectName("hw_hero_row")
        herol = QHBoxLayout(hero)
        herol.setContentsMargins(20, 14, 20, 14)
        herol.setSpacing(24)
        
        widths = [200, 100, 80]
        for w in widths:
            b = QFrame()
            b.setObjectName("skel_block")
            b.setFixedSize(w, 20)
            herol.addWidget(b)
        herol.addStretch()
        self.layout.addWidget(hero)
        
        # Detail Grid
        grid_w = QWidget()
        grid = QGridLayout(grid_w)
        grid.setObjectName("hw_detail_grid")
        grid.setContentsMargins(20, 14, 20, 16)
        grid.setHorizontalSpacing(16)
        grid.setVerticalSpacing(0)
        grid.setColumnStretch(0, 3)
        grid.setColumnStretch(1, 7)
        
        for row in range(6):
            lbl_b = QFrame()
            lbl_b.setObjectName("skel_line")
            lbl_b.setFixedSize(80, 12)
            
            val_b = QFrame()
            val_b.setObjectName("skel_line")
            val_b.setFixedSize(120, 12)
            
            # wrap in containers for margins if needed, or directly
            grid.addWidget(lbl_b, row, 0)
            grid.addWidget(val_b, row, 1)
            
        self.layout.addWidget(grid_w)
        
        self.animator = SkeletonAnimator(self)
        self.animator.start()
        
        self._apply_colors()
        
    def _apply_colors(self):
        t = config.get_theme_colors()
        is_dark = config.THEME == "dark"
        
        bg_card = "#161B27" if is_dark else "#FFFFFF"
        border_c = "rgba(255,255,255,0.06)" if is_dark else "rgba(0,0,0,0.06)"
        
        self.setStyleSheet(f"""
            QFrame#hw_section_card_skeleton {{
                background: {bg_card};
                border: 1px solid {border_c};
                border-radius: 14px;
            }}
            QFrame#hw_card_header {{
                border-bottom: 1px solid {border_c};
            }}
            QFrame#skel_circle {{
                background: {border_c};
                border-radius: 10px;
            }}
            QFrame#skel_line {{
                background: {border_c};
                border-radius: 4px;
            }}
            QFrame#hw_hero_row {{
                background: {"rgba(255,255,255,0.02)" if is_dark else "rgba(0,0,0,0.01)"};
            }}
            QFrame#skel_block {{
                background: {"rgba(255,255,255,0.04)" if is_dark else "rgba(0,0,0,0.04)"};
                border-radius: 6px;
            }}
        """)

    def deleteLater(self):
        if hasattr(self, 'animator'):
            self.animator.stop()
            self.animator.deleteLater()
        super().deleteLater()


class HWCard(QFrame):
    def __init__(self, cat, data, parent=None):
        super().__init__(parent)
        self.setObjectName("hw_section_card")
        self.cat = cat
        self.data = data
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(0, 0, 0, 0)
        self.layout.setSpacing(0)
        
        self._build_ui()
        self._apply_colors()
        
    def _build_ui(self):
        # Header
        header = QFrame()
        header.setObjectName("hw_card_header")
        hl = QHBoxLayout(header)
        hl.setContentsMargins(20, 16, 20, 16)
        hl.setSpacing(12)
        
        icon, title_str = self._get_icon_title()
        
        icon_lbl = QLabel(icon)
        icon_lbl.setObjectName("hw_section_icon")
        icon_lbl.setStyleSheet("font-size: 20px; background: transparent; border: none;")
        
        title_lbl = QLabel(title_str)
        title_lbl.setObjectName("hw_section_title")
        
        hl.addWidget(icon_lbl)
        hl.addWidget(title_lbl)
        hl.addStretch()
        
        status_lbl = QLabel(self._get_status())
        status_lbl.setObjectName("hw_section_status")
        hl.addWidget(status_lbl)
        
        self.layout.addWidget(header)
        
        # Hero Row
        hero_data = self._get_hero_data()
        if hero_data:
            hero = QFrame()
            hero.setObjectName("hw_hero_row")
            herol = QHBoxLayout(hero)
            herol.setContentsMargins(20, 14, 20, 14)
            herol.setSpacing(24)
            
            for lbl, val, is_mono in hero_data:
                g = QVBoxLayout()
                g.setSpacing(0)
                l = QLabel(lbl)
                l.setObjectName("hw_hero_label")
                v = QLabel(val)
                v.setObjectName("hw_hero_value")
                v.setWordWrap(True)
                if is_mono:
                    v.setProperty("monospace", True)
                g.addWidget(l)
                g.addWidget(v)
                herol.addLayout(g)
            
            herol.addStretch()
            self.layout.addWidget(hero)
            
        # Details Grid
        detail_data = self._get_detail_data()
        if detail_data:
            grid_w = QWidget()
            grid = QGridLayout(grid_w)
            grid.setObjectName("hw_detail_grid")
            grid.setContentsMargins(20, 14, 20, 16)
            grid.setHorizontalSpacing(16)
            grid.setVerticalSpacing(0)
            grid.setColumnStretch(0, 3)
            grid.setColumnStretch(1, 7)
            
            for row, (lbl_txt, val_txt, is_mono, is_warn) in enumerate(detail_data):
                lr = QFrame()
                lr.setObjectName("hw_detail_label_row")
                lrl = QVBoxLayout(lr)
                lrl.setContentsMargins(0, 10, 0, 10)
                l = QLabel(lbl_txt)
                l.setObjectName("hw_detail_label")
                lrl.addWidget(l)
                
                vr = QFrame()
                vr.setObjectName("hw_detail_value_row")
                vrl = QVBoxLayout(vr)
                vrl.setContentsMargins(0, 10, 0, 10)
                v = QLabel(val_txt)
                v.setObjectName("hw_detail_value_warning" if is_warn else "hw_detail_value")
                v.setWordWrap(True)
                if is_mono:
                    v.setProperty("monospace", True)
                vrl.addWidget(v)
                
                grid.addWidget(lr, row, 0)
                grid.addWidget(vr, row, 1)
                
            self.layout.addWidget(grid_w)
            
    def _get_icon_title(self):
        cmap = {
            "cpu": ("🔴", "CPU"), "gpu": ("🎮", "GPU"), "ram": ("🧩", "Memory"),
            "storage": ("💾", "Storage"), "motherboard": ("🔩", "Motherboard"),
            "network": ("🌐", "Network"), "display": ("🖥", "Display"),
            "audio": ("🔊", "Audio"), "battery": ("🔋", "Battery"), "os": ("💻", "Operating System")
        }
        return cmap.get(self.cat, ("⚙", self.cat.upper()))
        
    def _get_status(self):
        if "error" in self.data:
            return "● Error"
        if self.cat == "network" and self.data.get("connection") == "Disconnected":
            return "● Disconnected"
        return "● Normal"
        
    def _get_hero_data(self):
        d = self.data
        if "error" in d: return []
        if self.cat == "cpu":
            return [
                ("MODEL", d.get("name", "N/A"), False),
                ("CORES / THREADS", f"{d.get('cores_physical')} Cores / {d.get('cores_logical')} Threads", False),
                ("BASE CLOCK", d.get("max_clock", "N/A"), True),
                ("ARCHITECTURE", d.get("architecture", "N/A"), False)
            ]
        elif self.cat == "gpu":
            gpus = d.get("gpus", [])
            if not gpus: return []
            g = gpus[0]
            return [
                ("MODEL", g.get("name", "N/A"), False),
                ("VRAM", g.get("vram_total", "N/A"), False),
                ("DRIVER VERSION", g.get("driver_version", "N/A"), True)
            ]
        elif self.cat == "ram":
            return [
                ("TOTAL CAPACITY", f"{d.get('total_gb', 'N/A')} GB", False),
                ("COUNT", f"{d.get('count', 'N/A')} Sticks", False)
            ]
        elif self.cat == "motherboard":
            return [
                ("MANUFACTURER", d.get("manufacturer", "N/A"), False),
                ("MODEL", d.get("product", "N/A"), False)
            ]
        elif self.cat == "network":
            return [
                ("CONNECTION", d.get("connection", "N/A"), False),
                ("IP ADDRESS", d.get("ip", "N/A"), True)
            ]
        elif self.cat == "os":
            return [
                ("OS", d.get("caption", "N/A"), False),
                ("BUILD", d.get("build", "N/A"), True)
            ]
        return []
        
    def _get_detail_data(self):
        d = self.data
        if "error" in d: return [("Error", d["error"], False, True)]
        res = []
        if self.cat == "cpu":
            res = [
                ("Max Clock", d.get("max_clock", "N/A"), True, False),
                ("L2 Cache", d.get("l2_cache", "N/A"), False, False),
                ("L3 Cache", d.get("l3_cache", "N/A"), False, False),
                ("Stepping", str(d.get("stepping", "N/A")), False, False),
                ("Current Temperature", d.get("temp", "N/A"), False, False)
            ]
        elif self.cat == "gpu":
            gpus = d.get("gpus", [])
            for i, g in enumerate(gpus):
                if i > 0:
                    res.append((f"--- GPU {i} ---", g.get("name", "N/A"), False, False))
                res.extend([
                    ("VRAM Free", g.get("vram_free", "N/A"), False, False),
                    ("GPU Usage", g.get("load", "N/A"), False, False),
                    ("Current Temperature", g.get("temp", "N/A"), False, False),
                    ("Resolution", g.get("res", "N/A"), True, False)
                ])
        elif self.cat == "ram":
            res = [
                ("Virtual Memory", d.get("virtual_mem", "N/A"), False, False),
                ("Memory Usage", d.get("usage_str", "N/A"), False, False)
            ]
            for i, s in enumerate(d.get("sticks", [])):
                res.extend([
                    (f"Stick {i} Speed", s.get("speed", "N/A"), True, False),
                    (f"Stick {i} Mfr", s.get("manufacturer", "N/A"), False, False),
                ])
        elif self.cat == "motherboard":
            res = [
                ("BIOS Version", d.get("bios_version", "N/A"), True, False),
                ("BIOS Date", d.get("bios_date", "N/A"), False, False),
                ("Serial Number", d.get("serial", "N/A"), True, False)
            ]
        elif self.cat == "storage":
            drives = d.get("drives", [])
            for i, dr in enumerate(drives):
                res.extend([
                    (f"Drive {dr.get('mountpoint')}", dr.get('model', 'N/A'), False, False),
                    ("File System", dr.get("fstype", "N/A"), False, False),
                    ("Capacity", f"{dr.get('capacity_gb', 0):.1f} GB", False, False),
                    ("Used", f"{dr.get('used_gb', 0):.1f} GB ({dr.get('percent', 0)}%)", False, False)
                ])
        elif self.cat == "network":
            res = [
                ("Adapter", d.get("adapter", "N/A"), False, False),
                ("MAC Address", d.get("mac", "N/A"), True, False)
            ]
        elif self.cat == "os":
            res = [
                ("Version", d.get("version", "N/A"), False, False),
                ("Architecture", d.get("arch", "N/A"), False, False)
            ]
        return res

    def _apply_colors(self):
        t = config.get_theme_colors()
        is_dark = config.THEME == "dark"
        
        bg_card = "#161B27" if is_dark else "#FFFFFF"
        border_c = "rgba(255,255,255,0.06)" if is_dark else "rgba(0,0,0,0.06)"
        text_primary = "#E8ECF4" if is_dark else "#111827"
        text_sec = "#8B95A8" if is_dark else "#6B7280"
        text_mut = "#515C70" if is_dark else "#9CA3AF"
        
        status_txt = self.findChild(QLabel, "hw_section_status").text()
        if "Normal" in status_txt or "Connected" in status_txt:
            status_c = "#22C55E" if is_dark else "#16A34A"
        elif "Warning" in status_txt:
            status_c = "#F59E0B" if is_dark else "#D97706"
        else:
            status_c = "#EF4444" if is_dark else "#DC2626"
            
        self.setStyleSheet(f"""
            QFrame#hw_section_card {{
                background: {bg_card};
                border: 1px solid {border_c};
                border-radius: 14px;
            }}
            QFrame#hw_card_header {{
                border-bottom: 1px solid {border_c};
            }}
            QLabel#hw_section_title {{
                color: {text_primary};
                font-size: 16px;
                font-weight: 700;
                background: transparent;
                border: none;
            }}
            QLabel#hw_section_status {{
                color: {status_c};
                font-size: 12px;
                font-weight: 600;
                background: transparent;
                border: none;
            }}
            QFrame#hw_hero_row {{
                background: {"rgba(255,255,255,0.02)" if is_dark else "rgba(0,0,0,0.01)"};
                border-bottom: 1px solid {border_c};
            }}
            QLabel#hw_hero_label {{
                color: {text_mut};
                font-size: 10px;
                font-weight: 600;
                letter-spacing: 0.8px;
                text-transform: uppercase;
                background: transparent;
                border: none;
            }}
            QLabel#hw_hero_value {{
                color: {text_primary};
                font-size: 15px;
                font-weight: 600;
                background: transparent;
                border: none;
            }}
            QLabel[monospace="true"] {{
                font-family: Consolas, monospace;
            }}
            QFrame#hw_detail_label_row, QFrame#hw_detail_value_row {{
                border-bottom: 1px solid {"rgba(255,255,255,0.03)" if is_dark else "rgba(0,0,0,0.03)"};
            }}
            QLabel#hw_detail_label {{
                color: {text_mut};
                font-size: 12px;
                font-weight: 500;
                background: transparent;
                border: none;
            }}
            QLabel#hw_detail_value {{
                color: {text_sec};
                font-size: 12px;
                font-weight: 400;
                background: transparent;
                border: none;
            }}
            QLabel#hw_detail_value_warning {{
                color: {"#F59E0B" if is_dark else "#D97706"};
                font-size: 12px;
                font-weight: 400;
                background: transparent;
                border: none;
            }}
        """)


class DeepSpecsPage(QWidget):
    def __init__(self, parent_dashboard):
        super().__init__()
        self.dashboard = parent_dashboard
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(0, 0, 0, 0)
        self.layout.setSpacing(20)
        
        # Header
        header_lay = QHBoxLayout()
        back_btn = QPushButton("← Back")
        back_btn.setObjectName("diag_back_btn")
        back_btn.setCursor(Qt.PointingHandCursor)
        back_btn.clicked.connect(self._go_back)
        
        title = QLabel("Deep Hardware Diagnostics")
        title.setObjectName("diag_page_title")
        
        badge = QFrame()
        badge.setObjectName("sys_identity_badge")
        bl = QHBoxLayout(badge)
        bl.setContentsMargins(12, 8, 12, 8)
        bl.setSpacing(8)
        
        import platform
        pc_name = platform.node()
        os_name = platform.system() + " " + platform.release()
        
        icon = QLabel("🖥")
        text_lay = QVBoxLayout()
        text_lay.setSpacing(0)
        n = QLabel(pc_name)
        n.setObjectName("sys_pc_name")
        o = QLabel(os_name)
        o.setObjectName("sys_os_name")
        text_lay.addWidget(n)
        text_lay.addWidget(o)
        bl.addWidget(icon)
        bl.addLayout(text_lay)
        
        refresh = QPushButton("↻")
        refresh.setObjectName("diag_refresh_btn")
        refresh.setCursor(Qt.PointingHandCursor)
        refresh.clicked.connect(self.start_fetch)
        
        header_lay.addWidget(back_btn)
        header_lay.addSpacing(16)
        header_lay.addWidget(title)
        header_lay.addStretch()
        header_lay.addWidget(badge)
        header_lay.addWidget(refresh)
        
        self.layout.addLayout(header_lay)
        
        # Scroll Area
        self.scroll = QScrollArea()
        self.scroll.setObjectName("diag_scroll")
        self.scroll.setWidgetResizable(True)
        self.scroll.setStyleSheet("background: transparent; border: none;")
        
        self.content = QWidget()
        self.cl = QVBoxLayout(self.content)
        self.cl.setContentsMargins(0, 0, 0, 0)
        self.cl.setSpacing(16)
        
        self.scroll.setWidget(self.content)
        self.layout.addWidget(self.scroll)
        
        self.categories = ["cpu", "gpu", "ram", "storage", "motherboard", "network", "display", "audio", "os"]
        self.cards = {}
        
        self.fetcher = AsyncHWFetcher()
        self.fetcher.category_ready.connect(self._on_category_ready)
        
        self._apply_colors()
        
    def _go_back(self):
        self.dashboard.stack.setCurrentIndex(0)
        
    def start_fetch(self):
        # Clear existing
        while self.cl.count():
            item = self.cl.takeAt(0)
            if item.widget():
                item.widget().deleteLater()
                
        self.cards = {}
        for cat in self.categories:
            skel = SkeletonCard()
            self.cl.addWidget(skel)
            self.cards[cat] = skel
            
        self.cl.addStretch()
        
        if not self.fetcher.isRunning():
            self.fetcher.start()
            
    @Slot(str, dict)
    def _on_category_ready(self, cat, data):
        if cat in self.cards:
            old_widget = self.cards[cat]
            idx = self.cl.indexOf(old_widget)
            
            new_widget = HWCard(cat, data)
            self.cl.insertWidget(idx, new_widget)
            self.cards[cat] = new_widget
            
            old_widget.deleteLater()
            
    def _apply_colors(self):
        t = config.get_theme_colors()
        is_dark = config.THEME == "dark"
        
        text_primary = "#E8ECF4" if is_dark else "#111827"
        text_mut = "#515C70" if is_dark else "#9CA3AF"
        accent_bg = "rgba(59,130,246,0.08)" if is_dark else "rgba(37,99,235,0.05)"
        accent_border = "rgba(59,130,246,0.15)" if is_dark else "rgba(37,99,235,0.10)"
        
        btn_c = "#8B95A8" if is_dark else "#6B7280"
        border_c = "rgba(255,255,255,0.06)" if is_dark else "rgba(0,0,0,0.06)"
        
        self.setStyleSheet(f"""
            QLabel#diag_page_title {{
                color: {text_primary};
                font-size: 22px;
                font-weight: 700;
                background: transparent;
                border: none;
            }}
            QFrame#sys_identity_badge {{
                background: {accent_bg};
                border: 1px solid {accent_border};
                border-radius: 10px;
            }}
            QLabel#sys_pc_name {{
                color: {text_primary};
                font-size: 13px;
                font-weight: 600;
                background: transparent;
                border: none;
            }}
            QLabel#sys_os_name {{
                color: {text_mut};
                font-size: 11px;
                background: transparent;
                border: none;
            }}
            QPushButton#diag_refresh_btn, QPushButton#diag_back_btn {{
                color: {btn_c};
                background: transparent;
                border: 1px solid {border_c};
                border-radius: 8px;
                padding: 6px 12px;
                font-size: 12px;
                font-weight: 600;
            }}
            QPushButton#diag_refresh_btn:hover, QPushButton#diag_back_btn:hover {{
                border: 1px solid {text_mut};
            }}
        """)
        
        for w in self.cards.values():
            if hasattr(w, '_apply_colors'):
                w._apply_colors()
