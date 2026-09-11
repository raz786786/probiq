import sys
from PySide6.QtWidgets import QApplication
from gui.main_window import MainWindow

app = QApplication(sys.argv)
window = MainWindow()
window.show()

print("Toggling to light mode")
window.toggle_theme()

print("Loading utilities")
window.select_frame_by_name("utilities")
app.processEvents()
print("Utilities loaded")

print("Loading network")
window.select_frame_by_name("network")
app.processEvents()
print("Network loaded")

window.close()
app.quit()
