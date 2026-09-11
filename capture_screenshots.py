import sys
import os
from PySide6.QtWidgets import QApplication
from PySide6.QtCore import QTimer
from gui.main_window import MainWindow
from utilities import CATEGORY_MAP

def capture_theme(theme_name):
    app = QApplication.instance() or QApplication(sys.argv)
    window = MainWindow()
    
    if theme_name == "light":
        window.toggle_theme()
        
    window.show()
    
    out_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), "docs", "new_screenshots")
    os.makedirs(out_dir, exist_ok=True)

    states = [
        ("dashboard", None, "dashboard"),
        ("diagnostics", "scan", "diagnostics_scan"),
        ("diagnostics", "quick", "diagnostics_quick"),
        ("diagnostics", "advanced", "diagnostics_advanced"),
        
        # Benchmark all subtabs
        ("benchmark", "run", "benchmark_run"),
        ("benchmark", "results", "benchmark_results"),
        ("benchmark", "compare", "benchmark_compare"),
        ("benchmark", "history", "benchmark_history"),
        ("benchmark", "ai", "benchmark_ai"),
        ("benchmark", "stress", "benchmark_stress"),
    ]
    
    # Utilities all categories
    for cat_id in CATEGORY_MAP.keys():
        states.append(("utilities", cat_id, f"utilities_{cat_id}"))

    states.extend([
        ("network", "stats", "network_stats"),
        ("network", "ping", "network_ping"),
        ("network", "scanner", "network_scanner"),
        ("network", "speed", "network_speed"),
        ("ai_chat", None, "ai_chat"),
        ("health", None, "health"),
        ("settings", None, "settings"),
    ])
    
    current_task_idx = 0
    
    def capture_next():
        nonlocal current_task_idx
        if current_task_idx >= len(states):
            print(f"All {theme_name} screenshots captured.")
            window.close()
            app.quit()
            return
            
        tab_name, sub_tab, suffix = states[current_task_idx]
        print(f"Capturing {theme_name} mode: {suffix}...", flush=True)
        
        window.select_frame_by_name(tab_name)
        app.processEvents()
        
        if sub_tab:
            page = window.pages.get(tab_name)
            if page:
                if hasattr(page, "subtab_btns"):
                    btn = page.subtab_btns.get(sub_tab)
                    if btn:
                        btn.click()
                        app.processEvents()
                if hasattr(page, "cat_buttons"):
                    btn = page.cat_buttons.get(sub_tab)
                    if btn:
                        btn.click()
                        app.processEvents()
                    
        def do_grab():
            pixmap = window.grab()
            pixmap.save(os.path.join(out_dir, f"{suffix}_{theme_name}.png"))
            nonlocal current_task_idx
            current_task_idx += 1
            QTimer.singleShot(50, capture_next)

        QTimer.singleShot(250, do_grab)

    print(f"Waiting for HW detection to finish before capturing {theme_name}...", flush=True)
    QTimer.singleShot(10000, capture_next)
    
    app.exec()

if __name__ == "__main__":
    theme = sys.argv[1] if len(sys.argv) > 1 else "dark"
    capture_theme(theme)
