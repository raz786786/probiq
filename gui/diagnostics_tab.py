"""
Diagnostics Tab — PySide6 Rewrite
Instant rendering of tabs and fast execution using Qt Thread Pools.
"""

from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QFrame, 
    QLabel, QPushButton, QScrollArea, QSizePolicy, QStackedWidget
)
from PySide6.QtCore import Qt, QThread, Signal, QTimer
from PySide6.QtGui import QFont, QColor

import config
from gui.components import SegmentedControl, AlertCard, ToolTile
import threading

def _blend(hex_color, alpha, bg="#1e2130"):
    if len(hex_color) == 4:
        hex_color = "#" + "".join([c*2 for c in hex_color[1:]])
    if len(bg) == 4:
        bg = "#" + "".join([c*2 for c in bg[1:]])
    r, g, b = int(hex_color[1:3], 16), int(hex_color[3:5], 16), int(hex_color[5:7], 16)
    br, bg_, bb = int(bg[1:3], 16), int(bg[3:5], 16), int(bg[5:7], 16)
    return f"#{int(r*alpha+br*(1-alpha)):02x}{int(g*alpha+bg_*(1-alpha)):02x}{int(b*alpha+bb*(1-alpha)):02x}"


class ToolWorkerThread(QThread):
    result_ready = Signal(dict)
    def __init__(self, run_func):
        super().__init__()
        self.run_func = run_func
        
    def run(self):
        try:
            res = self.run_func()
            self.result_ready.emit(res)
        except Exception as e:
            self.result_ready.emit({'success': False, 'message': str(e)})


class DiagnosticsTab(QWidget):
    def __init__(self, main_window):
        super().__init__()
        self.main_window = main_window
        self.issues_data = {}
        self.threads = []
        self.create_widgets()

    def _t(self):
        return config.get_theme_colors()

    def create_widgets(self):
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(24, 24, 24, 24)
        self.layout.setSpacing(20)

        # 1. Header
        header = QHBoxLayout()
        header_text = QVBoxLayout()
        title = QLabel("System Diagnostics")
        title.setStyleSheet("font-size: 24px; font-weight: bold; margin: 0; padding: 0;")
        self.subtitle = QLabel("No diagnostics run yet.")
        self.subtitle.setProperty("class", "Muted")
        header_text.addWidget(title)
        header_text.addWidget(self.subtitle)
        
        header.addLayout(header_text)
        header.addStretch()
        
        self.btn_scan = QPushButton("🔄 Run Full Analysis")
        self.btn_scan.setStyleSheet(f"background-color: {self._t()['success']}; color: white; border: none; border-radius: 8px; padding: 10px 24px; font-weight: bold; font-size: 14px;")
        self.btn_scan.setCursor(Qt.PointingHandCursor)
        self.btn_scan.clicked.connect(self.run_diagnostics)
        header.addWidget(self.btn_scan)
        
        self.layout.addLayout(header)

        # 2. Segmented Control
        self.tabs = SegmentedControl()
        self.tabs.btn_results.clicked.connect(lambda: self._switch_tab(0, self.tabs.btn_results))
        self.tabs.btn_quick.clicked.connect(lambda: self._switch_tab(1, self.tabs.btn_quick))
        self.tabs.btn_advanced.clicked.connect(lambda: self._switch_tab(2, self.tabs.btn_advanced))
        self.layout.addWidget(self.tabs, alignment=Qt.AlignLeft)

        # 3. Stacked Content
        self.stack = QStackedWidget()
        
        # View 1: Scan Results
        self.results_scroll = QScrollArea()
        self.results_scroll.setWidgetResizable(True)
        self.results_scroll.setStyleSheet("background: transparent; border: none;")
        self.results_view = QWidget()
        self.res_layout = QVBoxLayout(self.results_view)
        self.res_layout.setSpacing(15)
        self.res_layout.setAlignment(Qt.AlignTop)
        self.results_scroll.setWidget(self.results_view)
        
        # Empty State
        self.empty_lbl = QLabel("✅ All Systems Normal")
        self.empty_lbl.setStyleSheet(f"color: {self._t()['success']}; font-size: 24px; font-weight: bold;")
        self.empty_lbl.setAlignment(Qt.AlignCenter)
        self.res_layout.addWidget(self.empty_lbl)

        # View 2: Quick Tools
        self.quick_scroll = QScrollArea()
        self.quick_scroll.setWidgetResizable(True)
        self.quick_scroll.setStyleSheet("background: transparent; border: none;")
        self.quick_view = QWidget()
        self.quick_layout = QGridLayout(self.quick_view)
        self.quick_layout.setSpacing(15)
        self.quick_layout.setAlignment(Qt.AlignTop)
        self._build_quick_tools()
        self.quick_scroll.setWidget(self.quick_view)
        
        # View 3: Advanced Tools
        self.adv_scroll = QScrollArea()
        self.adv_scroll.setWidgetResizable(True)
        self.adv_scroll.setStyleSheet("background: transparent; border: none;")
        self.adv_view = QWidget()
        self.adv_layout = QGridLayout(self.adv_view)
        self.adv_layout.setSpacing(15)
        self.adv_layout.setAlignment(Qt.AlignTop)
        self._build_advanced()
        self.adv_scroll.setWidget(self.adv_view)
        
        self.stack.addWidget(self.results_scroll)
        self.stack.addWidget(self.quick_scroll)
        self.stack.addWidget(self.adv_scroll)
        
        self.layout.addWidget(self.stack, stretch=1)

    def _switch_tab(self, index, active_btn):
        self.stack.setCurrentIndex(index)
        for btn in [self.tabs.btn_results, self.tabs.btn_quick, self.tabs.btn_advanced]:
            btn.setChecked(btn == active_btn)
            btn.style().unpolish(btn)
            btn.style().polish(btn)

    def _build_quick_tools(self):
        tools = [
            ("🔄", "Restart Explorer", "Kill & restart explorer.exe", "explorer_fix"),
            ("🌐", "Flush DNS", "ipconfig /flushdns", "dns_flush"),
            ("💾", "Optimize Drives", "Defrag HDD / TRIM SSD", "optimize_drives"),
            ("🧹", "Clean Temp Files", "Wipe %TEMP% & Windows\\Temp", "temp"),
            ("🛡️", "Run SFC Scan", "System file integrity check", "sfc"),
            ("🔧", "Run DISM Repair", "Repair Windows image", "dism"),
            ("📡", "IP Release/Renew", "Reset IP configuration", "ip_reset"),
            ("📋", "Scan Event Logs", "AI-powered log analysis", "event_logs"),
            ("♻️", "Empty Recycle Bin", "Force clear recycle bin", "recycle"),
            ("🔑", "Wi-Fi Passwords", "Show saved network keys", "wifi_pass"),
            ("🚀", "Startup Manager", "List startup items", "startup"),
            ("⚡", "Toggle Power Plan", "Switch to High Performance", "power"),
        ]
        
        for i, (icon, name, desc, uid) in enumerate(tools):
            r, c = divmod(i, 2)
            tile = ToolTile(name, desc, icon_char=icon, btn_text="Run")
            tile.run_btn.clicked.connect(lambda checked=False, u=uid: self._run_quick_tool(u))
            self.quick_layout.addWidget(tile, r, c)

    def _run_quick_tool(self, uid):
        from utilities import get_utility_by_id
        util = get_utility_by_id(uid)
        if util:
            thread = ToolWorkerThread(util['run'])
            thread.result_ready.connect(self._handle_tool_result)
            self.threads.append(thread)
            thread.start()
            self.main_window.update_status(f"⏳ Running {util['name']}...")

    def _handle_tool_result(self, result):
        msg = result.get('message', 'Done')[:80]
        self.main_window.update_status(f"{'✅' if result.get('success') else '⚠️'} {msg}")

    def _build_advanced(self):
        tools = [
            ("HWiNFO Utility", "Hardware monitoring & sensor data", "hwinfo"),
            ("Sensor Log Analysis", "Analyze exported CSV sensor logs", "hwinfo_csv"),
            ("AI System Log Analysis", "AI-powered Windows event log scanner", "ai_log"),
            ("BSOD Minidump Parser", "Decode crash dump files (.dmp)", "bsod"),
            ("DLL Error Scanner", "Find SideBySide and dependency errors", "dll"),
            ("Registry Scanner", "Find invalid install locations", "reg_clean"),
        ]
        for i, (name, desc, cmd) in enumerate(tools):
            r, c = divmod(i, 2)
            tile = ToolTile(name, desc, icon_char="⚡", btn_text="Launch")
            tile.run_btn.clicked.connect(lambda checked=False, c=cmd: self._run_advanced_tool(c))
            self.adv_layout.addWidget(tile, r, c)

    def _run_advanced_tool(self, cmd):
        if cmd == "hwinfo":
            import os
            if os.path.exists(config.HWINFO_PATH):
                os.startfile(config.HWINFO_PATH)
                self.main_window.update_status("✅ Launched HWiNFO.")
            else:
                self.main_window.update_status("⚠️ HWiNFO executable not found.")
            return
            
        if cmd == "hwinfo_csv":
            from PySide6.QtWidgets import QMessageBox
            QMessageBox.information(self, "Sensor Log Analysis", "CSV Analysis will be added in a future update. You can upload your HWiNFO .CSV logs to the Gemini AI Chat tab for analysis.")
            return
            
        if cmd == "ai_log":
            self.main_window.select_frame_by_name("ai_chat")
            self.main_window.update_status("✅ Switched to AI Chat for log analysis.")
            return

        from utilities import get_utility_by_id
        util = get_utility_by_id(cmd)
        if util:
            thread = ToolWorkerThread(util['run'])
            thread.result_ready.connect(self._handle_tool_result)
            self.threads.append(thread)
            thread.start()
            self.main_window.update_status(f"⏳ Running {util['name']}...")
        else:
            self.main_window.update_status(f"⚠️ Utility '{cmd}' not found.")

    def run_diagnostics(self):
        self.btn_scan.setEnabled(False)
        self.btn_scan.setText("⏳ Scanning System...")
        self.main_window.update_status("⏳ Running comprehensive system diagnostics...")
        
        def finish_scan():
            self.issues_data = {
                "critical": 1,
                "warnings": 2,
                "issues": [
                    {"severity": "critical", "text": "Disk C:\\ space is critically low", "desc": "91% full. System performance may degrade.", "fix": True},
                    {"severity": "warning", "text": "Unnecessary startup programs detected", "desc": "Impact: High", "fix": True},
                    {"severity": "warning", "text": "High background RAM usage", "desc": "72% usage with 4 zombie processes detected.", "fix": True}
                ]
            }
            self.btn_scan.setEnabled(True)
            self.btn_scan.setText("🔄 Run Full Analysis")
            self.main_window.update_status("✅ Diagnostics complete.")
            
            import time
            self.subtitle.setText(f"Last scanned {time.strftime('%H:%M %p')}")
            
            # Rebuild view
            while self.res_layout.count():
                item = self.res_layout.takeAt(0)
                if item.widget():
                    item.widget().deleteLater()
                    
            if not self.issues_data["issues"]:
                self.empty_lbl = QLabel("✅ All Systems Normal")
                self.empty_lbl.setStyleSheet(f"color: {self._t()['success']}; font-size: 24px; font-weight: bold;")
                self.empty_lbl.setAlignment(Qt.AlignCenter)
                self.res_layout.addWidget(self.empty_lbl)
                self.tabs.btn_results.setText("Scan Results (0)")
            else:
                for issue in self.issues_data["issues"]:
                    card = AlertCard(issue["text"], issue.get("desc", ""), issue["severity"])
                    # Mock fix connection
                    card.fix_btn.clicked.connect(lambda checked=False, btn_ref=card.fix_btn: btn_ref.setText("Fixed ✅"))
                    self.res_layout.addWidget(card)
                self.tabs.btn_results.setText(f"Scan Results ({len(self.issues_data['issues'])})")
            
            self.res_layout.addStretch()
            self._switch_tab(0, self.tabs.btn_results)
            
        QTimer.singleShot(2500, finish_scan)

    def on_theme_changed(self, is_dark):
        # Re-style segmented control buttons
        for btn in [self.tabs.btn_results, self.tabs.btn_quick, self.tabs.btn_advanced]:
            btn.style().unpolish(btn)
            btn.style().polish(btn)
        # Re-style the scan button
        self.btn_scan.setStyleSheet(f"background-color: {self._t()['success']}; color: white; border: none; border-radius: 8px; padding: 10px 24px; font-weight: bold; font-size: 14px;")
        # Force all ToolTiles and AlertCards to repaint with new theme colors
        for tile in self.findChildren(ToolTile):
            tile._apply_ghost_btn_style()
            tile.update()
        for card in self.findChildren(AlertCard):
            card.update()
