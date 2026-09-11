"""
Reusable UI components for VitalEngine.
Modern "Clean Card + Glassmorphism" widgets, all theme-aware and repainting
correctly on theme toggle via changeEvent (PaletteChange / StyleChange).

Public API (must stay stable — consumed by dashboard / diagnostics / utilities):
    GlassCard()                         -> QFrame
    CircularGauge()                     -> QWidget  (.set_value, .update_colors)
    SegmentedControl()                  -> QWidget  (.btn_results/.btn_quick/.btn_advanced)
    AlertCard(title, desc, severity=)   -> QFrame   (.fix_btn)
    ToolTile(name, desc, icon_char=, btn_text=) -> QFrame (.run_btn)
New:
    CategoryRail(categories)            -> QWidget  (signal category_changed(str))
    Toast()                             -> QFrame   (.show_message(text, success=True))
"""

from PySide6.QtWidgets import QFrame, QVBoxLayout, QHBoxLayout, QWidget, QLabel, QPushButton
from PySide6.QtCore import Qt, QRectF, QEvent, Signal
from PySide6.QtGui import (
    QPainter, QPen, QColor, QFont, QBrush, QPainterPath, QLinearGradient
)
import config


# ── helpers ──────────────────────────────────────────────────────────────────

def _mix(c1: QColor, c2: QColor, t: float) -> QColor:
    """Linear blend: t=0 -> c1, t=1 -> c2."""
    return QColor(
        int(c1.red()   + (c2.red()   - c1.red())   * t),
        int(c1.green() + (c2.green() - c1.green()) * t),
        int(c1.blue()  + (c2.blue()  - c1.blue())  * t),
        int(c1.alpha() + (c2.alpha() - c1.alpha()) * t),
    )


def _theme() -> dict:
    return config.get_theme_colors()


# ── GlassCard ─────────────────────────────────────────────────────────────────

class GlassCard(QFrame):
    """Semi-transparent card with a subtle vertical gradient + top highlight."""

    def __init__(self, radius: int = 16, parent=None):
        super().__init__(parent)
        self.setObjectName("GlassCard")
        self._radius = radius

    def paintEvent(self, event):
        t = _theme()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        r = float(self._radius)

        # Vertical gradient body (slightly lighter at top for glass feel)
        top = QColor(t["bg_card"])
        bot = _mix(QColor(t["bg_card"]), QColor(t["bg_main"]), 0.55)
        grad = QLinearGradient(0, 0, 0, self.height())
        grad.setColorAt(0.0, top)
        grad.setColorAt(1.0, bot)

        path = QPainterPath()
        path.addRoundedRect(rect, r, r)
        painter.fillPath(path, QBrush(grad))

        # 1px top highlight (glass edge)
        hl = QColor(255, 255, 255, 18)
        painter.setPen(QPen(hl, 1))
        painter.drawLine(int(r), 1, self.width() - int(r), 1)

        # Border
        painter.setPen(QPen(QColor(t["border_light"]), 1))
        painter.drawRoundedRect(rect, r, r)
        painter.end()


# ── CircularGauge ─────────────────────────────────────────────────────────────

class CircularGauge(QWidget):
    """Modern radial progress with a gradient arc and rounded caps."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.value = 0
        self.max_val = 100
        self.setFixedSize(120, 120)
        self.update_colors()

    def update_colors(self):
        t = _theme()
        if self.value < 40:
            self.color = QColor(t["danger"])
        elif self.value < 70:
            self.color = QColor(t["warning"])
        else:
            self.color = QColor(t["success"])
        self._bg_ring = QColor(t["border_light"])
        self._text = QColor(t["text_main"])
        self._muted = QColor(t["text_muted"])
        self.update()

    def set_value(self, val, color_hex=None):
        self.value = max(0, min(val, self.max_val))
        if color_hex:
            self.color = QColor(color_hex)
        else:
            self.update_colors()
        self.update()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.update_colors()
        super().changeEvent(event)

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        rect = QRectF(12, 12, self.width() - 24, self.height() - 24)

        # Track
        pen = QPen(self._bg_ring, 9)
        pen.setCapStyle(Qt.RoundCap)
        painter.setPen(pen)
        painter.drawArc(rect, 0, 360 * 16)

        # Value arc with gradient brush
        grad = QLinearGradient(rect.topLeft(), rect.bottomRight())
        grad.setColorAt(0.0, self.color)
        grad.setColorAt(1.0, _mix(self.color, QColor(255, 255, 255), 0.35))
        pen = QPen(QBrush(grad), 9)
        pen.setCapStyle(Qt.RoundCap)
        painter.setPen(pen)
        span = int(-(self.value / self.max_val) * 360 * 16)
        painter.drawArc(rect, 90 * 16, span)

        # Center value
        painter.setPen(self._text)
        font = QFont("Segoe UI", 17, QFont.Bold)
        painter.setFont(font)
        painter.drawText(self.rect(), Qt.AlignCenter, f"{int(self.value)}%")
        painter.end()


# ── SegmentedControl ──────────────────────────────────────────────────────────

class SegmentedControl(QWidget):
    """Pill-style segmented control. Exposes the three buttons for compatibility."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.layout = QHBoxLayout(self)
        self.layout.setContentsMargins(4, 4, 4, 4)
        self.layout.setSpacing(6)

        wrap = QFrame()
        wrap.setProperty("class", "SegmentFrame")
        wl = QHBoxLayout(wrap)
        wl.setContentsMargins(4, 4, 4, 4)
        wl.setSpacing(4)

        self.btn_results = QPushButton("Scan Results (3)")
        self.btn_quick = QPushButton("Quick Tools")
        self.btn_advanced = QPushButton("Advanced Tools")

        for btn in (self.btn_results, self.btn_quick, self.btn_advanced):
            btn.setCheckable(True)
            btn.setObjectName("SegButton")
            btn.setCursor(Qt.PointingHandCursor)
            wl.addWidget(btn)

        self.btn_results.setChecked(True)
        self.layout.addWidget(wrap)


# ── AlertCard ─────────────────────────────────────────────────────────────────

class AlertCard(QFrame):
    """Severity-based alert with painted tint + left accent bar."""

    def __init__(self, title, description, severity="warning", parent=None):
        super().__init__(parent)
        self.setObjectName("AlertCard")
        self.severity = severity

        if severity == "critical":
            self._border_color = QColor("#F87171")
            self._bg_tint = QColor(248, 113, 113, 20)
            self._accent = QColor("#F87171")
            icon_char = "🚨"
        else:
            self._border_color = QColor("#FBBF24")
            self._bg_tint = QColor(251, 191, 36, 20)
            self._accent = QColor("#FBBF24")
            icon_char = "⚠️"

        hl = QHBoxLayout(self)
        hl.setContentsMargins(22, 14, 18, 14)
        hl.setSpacing(12)

        icon_lbl = QLabel(icon_char)
        icon_lbl.setStyleSheet("font-size: 20px; background: transparent; border: none;")
        hl.addWidget(icon_lbl)

        text_widget = QWidget()
        text_widget.setStyleSheet("background: transparent; border: none;")
        text_layout = QVBoxLayout(text_widget)
        text_layout.setContentsMargins(0, 0, 0, 0)
        text_layout.setSpacing(2)

        self.title_label = QLabel(title)
        self.title_label.setStyleSheet(
            "font-size: 14px; font-weight: 700; background: transparent; border: none;"
        )
        self.desc_label = QLabel(description)
        self.desc_label.setProperty("class", "Muted")
        self.desc_label.setStyleSheet("font-size: 12px; background: transparent; border: none;")
        self.desc_label.setWordWrap(True)

        text_layout.addWidget(self.title_label)
        text_layout.addWidget(self.desc_label)

        self.fix_btn = QPushButton("Fix Issue")
        self.fix_btn.setCursor(Qt.PointingHandCursor)
        self._style_fix_btn()

        hl.addWidget(text_widget, stretch=1)
        hl.addWidget(self.fix_btn, alignment=Qt.AlignRight | Qt.AlignVCenter)

    def _style_fix_btn(self):
        if self.severity == "critical":
            self.fix_btn.setStyleSheet(
                "QPushButton { background-color: #F87171; color: white; border: none; "
                "border-radius: 8px; padding: 8px 18px; font-weight: 700; font-size: 12px; }"
                "QPushButton:hover { background-color: #EF4444; }"
            )
        else:
            self.fix_btn.setStyleSheet(
                "QPushButton { background-color: transparent; color: #FBBF24; "
                "border: 1px solid #FBBF24; border-radius: 8px; padding: 8px 18px; "
                "font-weight: 700; font-size: 12px; }"
                "QPushButton:hover { background-color: rgba(251, 191, 36, 0.12); }"
            )

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        rect = self.rect().adjusted(0, 0, -1, -1)
        radius = 12.0

        path = QPainterPath()
        path.addRoundedRect(QRectF(rect), radius, radius)
        painter.fillPath(path, QBrush(self._bg_tint))

        bar = QPainterPath()
        bar.addRoundedRect(QRectF(0, 0, 4, self.height()), 2, 2)
        painter.fillPath(bar, QBrush(self._border_color))
        painter.end()


# ── ToolTile ──────────────────────────────────────────────────────────────────

class ToolTile(QFrame):
    """Premium tool tile with a tinted icon chip and ghost run button."""

    def __init__(self, name, description, icon_char="🔧", btn_text="Run", color=None, parent=None):
        super().__init__(parent)
        self.setObjectName("ToolTile")
        self._icon_char = icon_char
        self._chip_color = QColor(color) if color else None

        vl = QVBoxLayout(self)
        vl.setContentsMargins(18, 16, 18, 16)
        vl.setSpacing(10)

        # Icon chip
        self._chip = QWidget()
        self._chip.setFixedSize(42, 42)
        chip_layout = QHBoxLayout(self._chip)
        chip_layout.setContentsMargins(0, 0, 0, 0)
        self._icon_lbl = QLabel(icon_char)
        self._icon_lbl.setAlignment(Qt.AlignCenter)
        self._icon_lbl.setStyleSheet("font-size: 20px; background: transparent; border: none;")
        chip_layout.addWidget(self._icon_lbl)
        vl.addWidget(self._chip)

        # Title
        self._title = QLabel(name)
        self._title.setStyleSheet(
            "font-size: 13px; font-weight: 700; background: transparent; border: none;"
        )
        self._title.setWordWrap(True)
        vl.addWidget(self._title)

        # Description
        self._desc = QLabel(description)
        self._desc.setProperty("class", "Muted")
        self._desc.setStyleSheet("font-size: 11px; background: transparent; border: none;")
        self._desc.setWordWrap(True)
        vl.addWidget(self._desc)

        vl.addStretch()

        # Run button
        self.run_btn = QPushButton(btn_text)
        self.run_btn.setObjectName("GhostButton")
        self.run_btn.setCursor(Qt.PointingHandCursor)
        vl.addWidget(self.run_btn)

    def _chip_paint_color(self) -> QColor:
        if self._chip_color:
            return self._chip_color
        t = _theme()
        return QColor(t["accent"])

    def _apply_ghost_btn_style(self):
        t = _theme()
        self.run_btn.setStyleSheet(f"""
            QPushButton {{
                background-color: transparent;
                color: {t['accent']};
                border: 1px solid {t['accent']};
                border-radius: 8px;
                padding: 7px 18px;
                font-weight: 700;
                font-size: 12px;
            }}
            QPushButton:hover {{ background-color: {t['accent_soft']}; }}
        """)

    def paintEvent(self, event):
        t = _theme()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)

        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        radius = 14.0

        # Card body
        path = QPainterPath()
        path.addRoundedRect(rect, radius, radius)
        painter.fillPath(path, QBrush(QColor(t["bg_card"])))

        # Icon chip background (tinted)
        chip = self._chip
        cr = QRectF(chip.x(), chip.y(), chip.width(), chip.height())
        ccol = self._chip_paint_color()
        tint = QColor(ccol.red(), ccol.green(), ccol.blue(), 38)
        painter.setBrush(QBrush(tint))
        painter.setPen(Qt.NoPen)
        painter.drawRoundedRect(cr, 11, 11)

        # Border
        painter.setPen(QPen(QColor(t["border_light"]), 1))
        painter.setBrush(Qt.NoBrush)
        painter.drawRoundedRect(rect, radius, radius)
        painter.end()

    def showEvent(self, event):
        super().showEvent(event)
        self._apply_ghost_btn_style()

    def changeEvent(self, event):
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self._apply_ghost_btn_style()
            self.update()
        super().changeEvent(event)


# ── CategoryRail (utilities sidebar) ──────────────────────────────────────────

class _RailItem(QPushButton):
    """Single row in CategoryRail: label left + count badge right."""

    def __init__(self, cat_id: str, label: str, count: int, parent=None):
        super().__init__(parent)
        self._cat_id = cat_id
        self.setObjectName("CatRailBtn")
        self.setCheckable(True)
        self.setCursor(Qt.PointingHandCursor)
        self.setFixedHeight(38)

        hl = QHBoxLayout(self)
        hl.setContentsMargins(0, 0, 0, 0)
        hl.setSpacing(6)

        self._title = QLabel(label)
        self._title.setStyleSheet(
            "font-size: 12px; font-weight: 600; background: transparent; border: none;"
        )
        self._title.setWordWrap(False)

        self._count = QLabel(str(count))
        self._count.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        self._count.setStyleSheet(
            "font-size: 10px; font-weight: 700; background: transparent; border: none;"
        )

        hl.addWidget(self._title, stretch=1)
        hl.addWidget(self._count)

    def set_count(self, count: int):
        self._count.setText(str(count))


class CategoryRail(QWidget):
    """Vertical list of category buttons (icon + label + right-aligned count).

    Emits ``category_changed(cat_id: str)`` when the active category changes.
    """

    category_changed = Signal(str)

    def __init__(self, categories, parent=None):
        """categories: list of (cat_id, label, count) tuples."""
        super().__init__(parent)
        self._items = {}
        self._build(categories)

    def _build(self, categories):
        layout = QVBoxLayout(self)
        layout.setContentsMargins(6, 4, 6, 4)
        layout.setSpacing(2)

        header = QLabel("CATEGORIES")
        header.setProperty("class", "Muted")
        header.setStyleSheet("font-size: 10px; font-weight: 800; letter-spacing: 0.14em; padding: 4px 8px;")
        layout.addWidget(header)

        for cat_id, label, count in categories:
            item = _RailItem(cat_id, label, count)
            if cat_id == "all":
                item.setChecked(True)
            item.clicked.connect(lambda _=False, c=cat_id: self.select(c))
            layout.addWidget(item)
            self._items[cat_id] = item

        layout.addStretch()

    def select(self, cat_id: str):
        for cid, item in self._items.items():
            item.setChecked(cid == cat_id)
        self.category_changed.emit(cat_id)

    def update_counts(self, counts: dict):
        for cat_id, item in self._items.items():
            if cat_id in counts:
                item.set_count(counts[cat_id])


# ── Toast ─────────────────────────────────────────────────────────────────────

class Toast(QFrame):
    """Compact, auto-hiding status toast for utility run results."""

    def __init__(self, parent=None):
        super().__init__(parent)
        self.setObjectName("ToastSuccess")
        self.setFixedHeight(40)

        hl = QHBoxLayout(self)
        hl.setContentsMargins(14, 0, 14, 0)
        hl.setSpacing(10)

        self._icon = QLabel("✓")
        self._icon.setStyleSheet("font-size: 15px; background: transparent; border: none;")
        self._msg = QLabel("Ready")
        self._msg.setStyleSheet("font-size: 12px; font-weight: 600; background: transparent; border: none;")

        hl.addWidget(self._icon)
        hl.addWidget(self._msg)
        hl.addStretch()

        self._timer = None
        self.hide()

    def show_message(self, text: str, success: bool = True):
        from PySide6.QtCore import QTimer
        t = _theme()
        if success:
            self.setObjectName("ToastSuccess")
            self._icon.setText("✓")
            self._icon.setStyleSheet(
                f"font-size: 15px; color: {t['success']}; background: transparent; border: none;"
            )
            self._msg.setStyleSheet(
                f"font-size: 12px; font-weight: 600; color: {t['success']}; "
                "background: transparent; border: none;"
            )
        else:
            self.setObjectName("ToastError")
            self._icon.setText("⚠")
            self._icon.setStyleSheet(
                f"font-size: 15px; color: {t['danger']}; background: transparent; border: none;"
            )
            self._msg.setStyleSheet(
                f"font-size: 12px; font-weight: 600; color: {t['danger']}; "
                "background: transparent; border: none;"
            )

        self._msg.setText(text)
        self.show()

        # Re-apply QSS for the new objectName
        from PySide6.QtWidgets import QApplication
        self.style().unpolish(self)
        self.style().polish(self)

        if self._timer:
            self._timer.stop()
        self._timer = QTimer(self)
        self._timer.setSingleShot(True)
        self._timer.timeout.connect(self.hide)
        self._timer.start(4000)
