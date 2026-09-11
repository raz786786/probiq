"""
Benchmark Widgets — Premium reusable components for the Benchmark Command Center.
All widgets use paintEvent() for reliable background rendering across themes.
"""

from PySide6.QtWidgets import (
    QFrame, QVBoxLayout, QHBoxLayout, QWidget, QLabel, QPushButton,
    QProgressBar, QSizePolicy
)
from PySide6.QtCore import Qt, QRectF, QEvent, Signal, QPropertyAnimation, QEasingCurve, QAbstractAnimation
from PySide6.QtGui import QPainter, QPen, QColor, QFont, QBrush, QPainterPath
import config


def get_grade_color(grade: str) -> str:
    """Get the color hex for a grade letter from current theme."""
    t = config.get_theme_colors()
    mapping = {
        "S": t["grade_s"], "A": t["grade_a"], "B": t["grade_b"],
        "C": t["grade_c"], "D": t["grade_d"], "F": t["grade_f"],
        "?": t["text_muted"],
    }
    return mapping.get(grade, t["text_muted"])


def get_severity_color(severity: str) -> str:
    """Get the color hex for a severity level from current theme."""
    t = config.get_theme_colors()
    mapping = {
        "critical": t["danger"], "warning": t["warning"],
        "ok": t["success"], "improved": t["info"],
        "major_improved": t["grade_s"], "no_baseline": t["text_muted"],
    }
    return mapping.get(severity, t["text_muted"])


# ─── Component Toggle Card ────────────────────────────────────
class ComponentToggleCard(QFrame):
    """Interactive toggle card replacing QCheckBox. Click to select/deselect."""
    toggled = Signal(str, bool)  # component_name, is_checked

    def __init__(self, name, display_name, ref_score=0, ref_grade="?", parent=None):
        super().__init__(parent)
        self.comp_name = name
        self._checked = True
        self.setCursor(Qt.PointingHandCursor)
        self.setMinimumHeight(110)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(18, 14, 18, 14)
        layout.setSpacing(4)

        # Top row: Name + Status dot
        top = QHBoxLayout()
        self.name_lbl = QLabel(display_name)
        self.name_lbl.setStyleSheet("font-size: 15px; font-weight: bold; background: transparent; border: none;")

        self.dot = QLabel("●")
        self.dot.setStyleSheet("font-size: 16px; background: transparent; border: none;")
        top.addWidget(self.name_lbl)
        top.addStretch()
        top.addWidget(self.dot)
        layout.addLayout(top)

        # Reference score row
        self.score_row = QHBoxLayout()
        self.score_lbl = QLabel()
        self.score_lbl.setStyleSheet("font-size: 26px; font-weight: bold; background: transparent; border: none;")
        
        self.grade_badge = GradeBadge("?", size=32)
        for child in self.grade_badge.children():
            if isinstance(child, QLabel):
                child.setStyleSheet("color: white; font-size: 16px; font-weight: bold;")
        
        self.score_row.addWidget(self.score_lbl)
        self.score_row.addStretch()
        self.score_row.addWidget(self.grade_badge)
        
        self.no_data_lbl = QLabel("No data run benchmark")
        self.no_data_lbl.setStyleSheet("font-size: 14px; background: transparent; border: none;")
        self.no_data_lbl.setProperty("class", "Muted")
        
        self.ref_container = QVBoxLayout()
        self.ref_container.setContentsMargins(0, 0, 0, 0)
        self.ref_container.addLayout(self.score_row)
        self.ref_container.addWidget(self.no_data_lbl)
        layout.addLayout(self.ref_container)

        self.set_reference(ref_score, ref_grade)

        layout.addStretch()
        self._update_dot_color()

    def set_reference(self, ref_score, ref_grade):
        if ref_score > 0:
            self.score_lbl.setText(f"{ref_score:,}")
            self.grade_badge.set_grade(ref_grade)
            self.score_lbl.show()
            self.grade_badge.show()
            self.no_data_lbl.hide()
        else:
            self.score_lbl.hide()
            self.grade_badge.hide()
            self.no_data_lbl.show()

    def isChecked(self):
        return self._checked

    def setChecked(self, checked):
        self._checked = checked
        self._update_dot_color()
        self.update()

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self._checked = not self._checked
            self._update_dot_color()
            self.toggled.emit(self.comp_name, self._checked)
            self.update()
        super().mousePressEvent(event)

    def _update_dot_color(self):
        t = config.get_theme_colors()
        if self._checked:
            self.dot.setStyleSheet(f"color: {t['success']}; font-size: 16px; background: transparent; border: none;")
        else:
            self.dot.setStyleSheet(f"color: {t['border_light']}; font-size: 16px; background: transparent; border: none;")

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        radius = 14.0
        path = QPainterPath()
        path.addRoundedRect(rect, radius, radius)

        if self._checked:
            # Subtle green tint background
            bg = QColor(t["success"])
            bg.setAlpha(13)  # ~5% opacity
            painter.fillPath(path, QBrush(bg))
            # Emerald border
            pen = QPen(QColor(t["success"]), 1.5)
        else:
            # Standard card background
            painter.fillPath(path, QBrush(QColor(t["bg_card"])))
            pen = QPen(QColor(t["border_light"]), 1)

        painter.setPen(pen)
        painter.drawRoundedRect(rect, radius, radius)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self._update_dot_color()
            self.update()
        super().changeEvent(event)


# ─── Grade Badge ──────────────────────────────────────────────
class GradeBadge(QWidget):
    """Circular badge showing grade letter, color-coded by grade."""
    def __init__(self, grade="?", size=50, parent=None):
        super().__init__(parent)
        self.grade = grade
        self.setFixedSize(size, size)

    def set_grade(self, grade):
        self.grade = grade
        self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        color = QColor(get_grade_color(self.grade))
        rect = QRectF(0, 0, self.width(), self.height())

        # Filled circle
        painter.setBrush(QBrush(color))
        painter.setPen(Qt.NoPen)
        painter.drawEllipse(rect.adjusted(1, 1, -1, -1))

        # Grade letter
        painter.setPen(QColor("white"))
        font = QFont("Segoe UI", int(self.width() * 0.4), QFont.Bold)
        painter.setFont(font)
        painter.drawText(rect, Qt.AlignCenter, self.grade)
        painter.end()


# ─── Collapsible Category ────────────────────────────────────
class CollapsibleCategory(QFrame):
    """Expandable/collapsible section for results deep dive."""
    def __init__(self, title, parent=None):
        super().__init__(parent)
        self._title = title
        self._expanded = True

        layout = QVBoxLayout(self)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)

        # Header button
        self.toggle_btn = QPushButton(f"  ▼  {title}")
        self.toggle_btn.setCheckable(True)
        self.toggle_btn.setChecked(True)
        self.toggle_btn.setCursor(Qt.PointingHandCursor)
        self.toggle_btn.clicked.connect(self._toggle)
        self._style_header()
        layout.addWidget(self.toggle_btn)

        # Content container
        self.content = QWidget()
        self.content_layout = QVBoxLayout(self.content)
        self.content_layout.setContentsMargins(16, 8, 16, 12)
        self.content_layout.setSpacing(6)
        layout.addWidget(self.content)

        self.content.setVisible(True)

        self.animation = QPropertyAnimation(self.content, b"maximumHeight")
        self.animation.setDuration(300)
        self.animation.setEasingCurve(QEasingCurve.InOutQuart)

    def _toggle(self):
        self._expanded = self.toggle_btn.isChecked()
        
        # Stop existing animation
        if self.animation.state() == QAbstractAnimation.Running:
            self.animation.stop()

        if self._expanded:
            self.content.setVisible(True)
            start_h = self.content.height()
            end_h = self.content_layout.sizeHint().height() + 20
            self.animation.setStartValue(start_h)
            self.animation.setEndValue(end_h)
        else:
            start_h = self.content.height()
            self.animation.setStartValue(start_h)
            self.animation.setEndValue(0)

        self.animation.start()
        
        arrow = "▼" if self._expanded else "▶"
        self.toggle_btn.setText(f"  {arrow}  {self._title}")

    def _style_header(self):
        t = config.get_theme_colors()
        self.toggle_btn.setStyleSheet(f"""
            QPushButton {{
                text-align: left;
                padding: 12px 16px;
                background: transparent;
                color: {t['text_main']};
                font-size: 13px;
                font-weight: bold;
                border: none;
                border-bottom: 1px solid {t['border_light']};
            }}
            QPushButton:hover {{
                background: rgba(255, 255, 255, 0.03);
            }}
        """)

    def add_result_row(self, test_name, result_val, score, grade):
        row = ResultRow(test_name, result_val, score, grade)
        self.content_layout.addWidget(row)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, 12, 12)

        bg = QColor(t["bg_card"])
        bg.setAlpha(240)
        painter.fillPath(path, QBrush(bg))

        pen = QPen(QColor(t["border_light"]), 1)
        painter.setPen(pen)
        painter.drawRoundedRect(rect, 12, 12)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self._style_header()
            self.update()
        super().changeEvent(event)


# ─── Result Row ───────────────────────────────────────────────
class ResultRow(QWidget):
    """Single test result row with name, value, mini progress bar, grade."""
    def __init__(self, test_name, result_val, score, grade, parent=None):
        super().__init__(parent)
        layout = QHBoxLayout(self)
        layout.setContentsMargins(4, 4, 4, 4)
        layout.setSpacing(12)

        # Test name (40%)
        name_lbl = QLabel(test_name)
        name_lbl.setProperty("class", "Muted")
        name_lbl.setStyleSheet("font-size: 12px; background: transparent; border: none;")
        name_lbl.setMinimumWidth(180)
        layout.addWidget(name_lbl, stretch=2)

        # Result value (20%)
        val_lbl = QLabel(str(result_val))
        val_lbl.setStyleSheet("font-size: 12px; font-weight: bold; background: transparent; border: none;")
        val_lbl.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        layout.addWidget(val_lbl, stretch=1)

        # Score bar (30%)
        self.score_bar = LinearScoreBar(score, grade)
        layout.addWidget(self.score_bar, stretch=2)

        # Grade badge (10%)
        grade_lbl = QLabel(grade)
        grade_lbl.setAlignment(Qt.AlignCenter)
        grade_lbl.setFixedWidth(32)
        bar_color = get_grade_color(grade)
        grade_lbl.setStyleSheet(f"""
            background: rgba(255,255,255,0.08);
            border-radius: 4px;
            padding: 2px 6px;
            color: {bar_color};
            font-weight: bold;
            font-size: 11px;
        """)
        layout.addWidget(grade_lbl)


# ─── Sparkline Widget ─────────────────────────────────────────
class SparklineWidget(QWidget):
    """Mini bar chart showing performance profile of a benchmark run."""
    def __init__(self, values=None, parent=None):
        super().__init__(parent)
        self.values = values or []
        self.setFixedSize(120, 32)

    def set_values(self, values):
        self.values = values
        self.update()

    def paintEvent(self, event):
        if not self.values:
            return
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        bar_color = QColor(t.get("info", "#3B82F6"))
        n = len(self.values)
        if n == 0:
            return

        bar_w = max(4, (self.width() - (n - 1) * 3) // n)
        max_val = max(self.values) if max(self.values) > 0 else 100

        for i, val in enumerate(self.values):
            h = max(4, int((val / max_val) * self.height()))
            x = i * (bar_w + 3)
            y = self.height() - h

            path = QPainterPath()
            path.addRoundedRect(QRectF(x, y, bar_w, h), 2, 2)
            painter.fillPath(path, QBrush(bar_color))

        painter.end()


# ─── Severity Mini Card ───────────────────────────────────────
class SeverityMiniCard(QWidget):
    """Small colored card for AI Analysis severity breakdown."""
    def __init__(self, count, label, severity="info", parent=None):
        super().__init__(parent)
        self.count = count
        self.label = label
        self.severity = severity
        self.setMinimumHeight(80)

        layout = QVBoxLayout(self)
        layout.setContentsMargins(16, 12, 16, 12)
        layout.setSpacing(2)
        layout.setAlignment(Qt.AlignCenter)

        self.count_lbl = QLabel(str(count))
        self.count_lbl.setAlignment(Qt.AlignCenter)
        self.count_lbl.setStyleSheet("font-size: 28px; font-weight: bold; background: transparent; border: none;")

        self.label_lbl = QLabel(label.upper())
        self.label_lbl.setAlignment(Qt.AlignCenter)
        self.label_lbl.setStyleSheet("font-size: 11px; font-weight: 600; letter-spacing: 0.5px; background: transparent; border: none;")

        layout.addWidget(self.count_lbl)
        layout.addWidget(self.label_lbl)
        self._apply_colors()

    def _apply_colors(self):
        t = config.get_theme_colors()
        color_map = {
            "danger": t["danger"], "success": t["success"],
            "info": t.get("info", "#06B6D4"), "warning": t["warning"],
        }
        color = color_map.get(self.severity, t["text_muted"])
        self.count_lbl.setStyleSheet(f"font-size: 28px; font-weight: bold; color: {color}; background: transparent; border: none;")
        self.label_lbl.setStyleSheet(f"font-size: 11px; font-weight: 600; letter-spacing: 0.5px; color: {color}; background: transparent; border: none;")

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        color_map = {
            "danger": t["danger"], "success": t["success"],
            "info": t.get("info", "#06B6D4"), "warning": t["warning"],
        }
        base_color = QColor(color_map.get(self.severity, t["text_muted"]))

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, 10, 10)

        # Tinted background
        bg = QColor(base_color)
        bg.setAlpha(20)
        painter.fillPath(path, QBrush(bg))

        # Border
        border = QColor(base_color)
        border.setAlpha(40)
        painter.setPen(QPen(border, 1))
        painter.drawRoundedRect(rect, 10, 10)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self._apply_colors()
            self.update()
        super().changeEvent(event)


# ─── Painted Card Base ────────────────────────────────────────
class PaintedCard(QFrame):
    """Base class for cards that paint their own background reliably."""
    def __init__(self, radius=12, parent=None):
        super().__init__(parent)
        self._radius = radius

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, self._radius, self._radius)

        painter.fillPath(path, QBrush(QColor(t["bg_card"])))
        painter.setPen(QPen(QColor(t["border_light"]), 1))
        painter.drawRoundedRect(rect, self._radius, self._radius)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.update()
        super().changeEvent(event)


# ─── Linear Score Bar ─────────────────────────────────────────
class LinearScoreBar(QWidget):
    """Sleek custom painted linear progress bar for results deep dive."""
    def __init__(self, score, grade, parent=None):
        super().__init__(parent)
        self.score = max(0, min(100, int(score / 1000)))  # Normalize 0-100 approx
        self.grade = grade
        self.setFixedHeight(6)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        
        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path_bg = QPainterPath()
        path_bg.addRoundedRect(rect, 3, 3)
        
        # Draw background track
        painter.fillPath(path_bg, QBrush(QColor(255, 255, 255, 12)))
        
        # Draw filled portion
        if self.score > 0:
            fill_width = max(6.0, (self.score / 100.0) * rect.width())
            rect_fill = QRectF(rect.x(), rect.y(), fill_width, rect.height())
            path_fill = QPainterPath()
            path_fill.addRoundedRect(rect_fill, 3, 3)
            fill_color = QColor(get_grade_color(self.grade))
            painter.fillPath(path_fill, QBrush(fill_color))
            
        painter.end()


# ─── Glass Card ───────────────────────────────────────────────
class GlassCard(QFrame):
    """Premium container with semi-transparent background and optional shadow."""
    def __init__(self, radius=12, parent=None):
        super().__init__(parent)
        self._radius = radius

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, self._radius, self._radius)

        bg = QColor(t["bg_card"])
        bg.setAlpha(180) # Glass effect
        painter.fillPath(path, QBrush(bg))
        
        painter.setPen(QPen(QColor(t["border_light"]), 1))
        painter.drawRoundedRect(rect, self._radius, self._radius)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.update()
        super().changeEvent(event)


# ─── Recent Run Card ───────────────────────────────────────────────
class RecentRunCard(QFrame):
    clicked = Signal(dict)

    def __init__(self, run_data, title, is_baseline=False, parent=None):
        super().__init__(parent)
        self.run_data = run_data
        self.is_baseline = is_baseline
        self.setCursor(Qt.PointingHandCursor)
        
        self.layout = QVBoxLayout(self)
        self.layout.setContentsMargins(16, 12, 16, 12)
        self.layout.setSpacing(8)

        # Header Row
        h_layout = QHBoxLayout()
        self.title_lbl = QLabel(title)
        self.title_lbl.setStyleSheet("font-size: 13px; font-weight: 700;")
        
        h_layout.addWidget(self.title_lbl)
        h_layout.addStretch()
        
        if is_baseline:
            self.badge = QLabel("BASELINE")
            t = config.get_theme_colors()
            self.badge.setStyleSheet(f"background: {t.get('info', '#3B82F6')}20; color: {t.get('info', '#3B82F6')}; font-size: 10px; font-weight: bold; padding: 2px 6px; border-radius: 4px;")
            h_layout.addWidget(self.badge)
            
        self.layout.addLayout(h_layout)

        # Data Row
        d_layout = QHBoxLayout()
        score = run_data.get("overall_score", 0)
        grade = run_data.get("grade", "?")
        
        self.score_lbl = QLabel(f"{score:,}")
        self.score_lbl.setStyleSheet("font-size: 20px; font-weight: 700;")
        
        self.grade_badge = GradeBadge(grade)
        self.grade_badge.setFixedSize(32, 32)
        # reduce font size of badge slightly
        for child in self.grade_badge.children():
            if isinstance(child, QLabel):
                child.setStyleSheet("color: white; font-size: 16px; font-weight: bold;")
                
        d_layout.addWidget(self.score_lbl)
        d_layout.addStretch()
        d_layout.addWidget(self.grade_badge)
        self.layout.addLayout(d_layout)

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self.clicked.emit(self.run_data)
        super().mousePressEvent(event)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        t = config.get_theme_colors()

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        path = QPainterPath()
        path.addRoundedRect(rect, 12, 12)

        bg = QColor(t["bg_card"])
        bg.setAlpha(180) # Glass effect
        painter.fillPath(path, QBrush(bg))
        
        border = QColor(t["border_light"])
        if self.is_baseline:
            border = QColor(t.get('info', '#3B82F6'))
            border.setAlpha(100)
            
        painter.setPen(QPen(border, 1.5 if self.is_baseline else 1.0))
        painter.drawRoundedRect(rect, 12, 12)
        painter.end()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.update()
        super().changeEvent(event)

