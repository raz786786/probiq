"""
Utilities Tab — VitalEngine
Modern layout: sticky left category rail + responsive stretching grid.
Features: search, favorites, last-run timestamps, run/running/done states,
and a result toast. Loads the real 177 utilities across 21 categories from
utilities/__init__.py.
"""

import json
import os
from datetime import datetime

from PySide6.QtWidgets import (
    QWidget, QVBoxLayout, QHBoxLayout, QGridLayout, QFrame,
    QLabel, QPushButton, QScrollArea, QLineEdit, QSizePolicy
)
from PySide6.QtCore import Qt, QThread, Signal, QTimer, QRectF
from PySide6.QtGui import QPainter, QColor, QPen, QBrush, QPainterPath
import config
from gui.components import CategoryRail, Toast


# ── persistence helpers ──────────────────────────────────────────────────────

def _data_path(name: str) -> str:
    return os.path.join(config.DATA_DIR, name)


def _load_json(name: str, default):
    path = _data_path(name)
    if not os.path.exists(path):
        return default
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def _save_json(name: str, data):
    try:
        os.makedirs(config.DATA_DIR, exist_ok=True)
        with open(_data_path(name), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
    except Exception:
        pass


# ── worker thread ────────────────────────────────────────────────────────────

class ToolWorkerThread(QThread):
    result_ready = Signal(str, dict)

    def __init__(self, uid, run_func):
        super().__init__()
        self.uid = uid
        self.run_func = run_func

    def run(self):
        try:
            res = self.run_func()
            self.result_ready.emit(self.uid, res)
        except Exception as e:
            self.result_ready.emit(self.uid, {"success": False, "message": str(e)})


# ── utility card ─────────────────────────────────────────────────────────────

class _UtilCard(QFrame):
    """A single utility tile with run/done/running states + favorite star."""

    def __init__(self, util, on_run, on_toggle_fav, is_fav, last_run, parent=None):
        super().__init__(parent)
        self.util = util
        self._color = QColor(util.get("color", config.ACCENT_COLOR))
        self._state = "idle"  # idle | running | done
        self._is_fav = is_fav
        self.setCursor(Qt.PointingHandCursor)
        self.setObjectName("UtilCard")

        vl = QVBoxLayout(self)
        vl.setContentsMargins(16, 14, 16, 14)
        vl.setSpacing(8)

        # Top row: icon chip + favorite star
        top = QHBoxLayout()
        top.setContentsMargins(0, 0, 0, 0)
        top.setSpacing(8)

        self._chip = QWidget()
        self._chip.setFixedSize(38, 38)
        chip_l = QHBoxLayout(self._chip)
        chip_l.setContentsMargins(0, 0, 0, 0)
        self._icon_lbl = QLabel(util.get("icon", "🔧"))
        self._icon_lbl.setAlignment(Qt.AlignCenter)
        self._icon_lbl.setStyleSheet("font-size: 18px; background: transparent; border: none;")
        chip_l.addWidget(self._icon_lbl)
        top.addWidget(self._chip)
        top.addStretch()

        self._fav_btn = QPushButton("★" if is_fav else "☆")
        self._fav_btn.setFixedSize(26, 26)
        self._fav_btn.setCursor(Qt.PointingHandCursor)
        self._fav_btn.setStyleSheet(
            "QPushButton { background: transparent; border: none; font-size: 16px; }"
        )
        self._fav_btn.clicked.connect(lambda _=False: on_toggle_fav(util["id"]))
        self._update_fav_style(is_fav)
        top.addWidget(self._fav_btn)
        vl.addLayout(top)

        # Name
        self._name = QLabel(util["name"])
        self._name.setStyleSheet(
            "font-size: 13px; font-weight: 700; background: transparent; border: none;"
        )
        self._name.setWordWrap(True)
        vl.addWidget(self._name)

        # Desc
        self._desc = QLabel(util.get("desc", ""))
        self._desc.setProperty("class", "Muted")
        self._desc.setStyleSheet("font-size: 11px; background: transparent; border: none;")
        self._desc.setWordWrap(True)
        self._desc.setMinimumHeight(30)
        vl.addWidget(self._desc)

        # Last-run timestamp
        self._last_lbl = QLabel("")
        self._last_lbl.setStyleSheet("font-size: 10px; background: transparent; border: none;")
        self._set_last_run(last_run)
        vl.addWidget(self._last_lbl)

        vl.addStretch()

        # Run button
        self.run_btn = QPushButton("▷  Run")
        self.run_btn.setObjectName("GhostButton")
        self.run_btn.setCursor(Qt.PointingHandCursor)
        self.run_btn.clicked.connect(lambda _=False: on_run(util))
        vl.addWidget(self.run_btn)

    def _update_fav_style(self, is_fav: bool):
        t = config.get_theme_colors()
        col = t["warning"] if is_fav else t["text_darker"]
        self._fav_btn.setStyleSheet(
            f"QPushButton {{ background: transparent; border: none; font-size: 16px; "
            f"color: {col}; }}"
            f"QPushButton:hover {{ color: {t['warning']}; }}"
        )
        self._fav_btn.setText("★" if is_fav else "☆")

    def set_favorite(self, is_fav: bool):
        self._update_fav_style(is_fav)

    def _set_last_run(self, last_run):
        if last_run:
            try:
                dt = datetime.fromisoformat(last_run)
                self._last_lbl.setText(f"last run {dt.strftime('%b %d, %H:%M')}")
            except Exception:
                self._last_lbl.setText("")
        else:
            self._last_lbl.setText("")
        t = config.get_theme_colors()
        self._last_lbl.setStyleSheet(
            f"font-size: 10px; color: {t['text_darker']}; background: transparent; border: none;"
        )

    def set_state(self, state: str):
        self._state = state
        t = config.get_theme_colors()
        if state == "running":
            self.run_btn.setText("⟳  Running…")
            self.run_btn.setEnabled(False)
            self.run_btn.setStyleSheet(
                f"QPushButton {{ background-color: {t['accent_soft']}; color: {t['accent']}; "
                f"border: 1px solid {t['accent']}; border-radius: 8px; padding: 7px 18px; "
                f"font-weight: 700; font-size: 12px; }}"
            )
        elif state == "done":
            self.run_btn.setText("✓  Done")
            self.run_btn.setEnabled(False)
            self.run_btn.setStyleSheet(
                f"QPushButton {{ background-color: rgba(34,197,94,0.14); color: {t['success']}; "
                f"border: 1px solid rgba(34,197,94,0.4); border-radius: 8px; padding: 7px 18px; "
                f"font-weight: 700; font-size: 12px; }}"
            )
        else:
            self.run_btn.setText("▷  Run")
            self.run_btn.setEnabled(True)
            self.run_btn.setStyleSheet(
                f"QPushButton {{ background-color: transparent; color: {t['accent']}; "
                f"border: 1px solid {t['accent']}; border-radius: 8px; padding: 7px 18px; "
                f"font-weight: 700; font-size: 12px; }}"
                f"QPushButton:hover {{ background-color: {t['accent_soft']}; }}"
            )

    def paintEvent(self, event):
        t = config.get_theme_colors()
        painter = QPainter(self)
        painter.setRenderHint(QPainter.Antialiasing)
        rect = QRectF(self.rect()).adjusted(0.5, 0.5, -0.5, -0.5)
        radius = 14.0

        # Body
        path = QPainterPath()
        path.addRoundedRect(rect, radius, radius)
        painter.fillPath(path, QBrush(QColor(t["bg_card"])))

        # Icon chip tint
        cr = QRectF(self._chip.x(), self._chip.y(), self._chip.width(), self._chip.height())
        ccol = self._color
        tint = QColor(ccol.red(), ccol.green(), ccol.blue(), 42)
        painter.setBrush(QBrush(tint))
        painter.setPen(Qt.NoPen)
        painter.drawRoundedRect(cr, 10, 10)

        # Border (accent when running/done-ish handled by hover via QSS; keep static here)
        border = QColor(t["accent"]) if self._state == "running" else QColor(t["border_light"])
        painter.setPen(QPen(border, 1))
        painter.setBrush(Qt.NoBrush)
        painter.drawRoundedRect(rect, radius, radius)
        painter.end()

    def changeEvent(self, event):
        from PySide6.QtCore import QEvent
        if event.type() in (QEvent.PaletteChange, QEvent.StyleChange):
            self.set_state(self._state)
            self._set_last_run(self.util.get("_last_run_cache", ""))
            self._update_fav_style(self._is_fav)
            self.update()
        super().changeEvent(event)


# ── responsive grid host ─────────────────────────────────────────────────────

class _GridHost(QWidget):
    """Hosts a QGridLayout and recomputes column count on resize."""

    def __init__(self, relayout_cb, parent=None):
        super().__init__(parent)
        self._relayout_cb = relayout_cb
        self._cols = 0
        self.grid = QGridLayout(self)
        self.grid.setSpacing(14)
        self.grid.setContentsMargins(0, 0, 0, 0)

    def resizeEvent(self, event):
        super().resizeEvent(event)
        target = max(1, (self.width() + 14) // 224)  # min card width ~210
        if target != self._cols:
            self._cols = target
            self._relayout_cb(target)


# ── utilities tab ────────────────────────────────────────────────────────────

class UtilitiesTab(QWidget):
    def __init__(self, main_window):
        super().__init__()
        self.main_window = main_window
        self.active_category = "all"
        self.search_text = ""
        self.threads = {}
        self.all_utilities = []
        self.cat_counts = {}
        self.favorites = set(_load_json("favorites.json", []))
        self.last_runs = _load_json("last_runs.json", {})
        self._cards = {}  # uid -> _UtilCard
        self._current_filtered = []
        self._shown_count = 0
        self._load_more_btn = None

        self._ensure_utilities_loaded()
        self._compute_counts()
        self._build_ui()

    def _ensure_utilities_loaded(self):
        if not self.all_utilities:
            from utilities import ALL_UTILITIES
            self.all_utilities = ALL_UTILITIES

    def _compute_counts(self):
        self.cat_counts = {"all": len(self.all_utilities)}
        for u in self.all_utilities:
            c = u["category"]
            self.cat_counts[c] = self.cat_counts.get(c, 0) + 1
        self.cat_counts["favorites"] = len(self.favorites)

    # ── UI ──────────────────────────────────────────────────────────────────

    def _build_ui(self):
        root = QHBoxLayout(self)
        root.setContentsMargins(0, 0, 0, 0)
        root.setSpacing(0)

        # Left rail panel
        rail_panel = QFrame()
        rail_panel.setObjectName("RailPanel")
        rail_panel.setFixedWidth(232)
        rail_layout = QVBoxLayout(rail_panel)
        rail_layout.setContentsMargins(0, 22, 0, 12)
        rail_layout.setSpacing(0)

        rail_title = QLabel("Utilities Hub")
        rail_title.setProperty("class", "Title")
        rail_title.setStyleSheet("font-size: 15px; font-weight: 800; padding: 0 18px 14px 18px;")
        rail_layout.addWidget(rail_title)

        self.rail = CategoryRail(self._rail_categories())
        self.rail.category_changed.connect(self._set_category)
        rail_layout.addWidget(self.rail)

        root.addWidget(rail_panel)

        # Right content
        content = QWidget()
        cl = QVBoxLayout(content)
        cl.setContentsMargins(28, 24, 28, 24)
        cl.setSpacing(16)

        # Header + search
        header = QHBoxLayout()
        header_text = QVBoxLayout()
        header_text.setSpacing(2)
        self.title_lbl = QLabel("All Utilities")
        self.title_lbl.setProperty("class", "Title")
        self.title_lbl.setStyleSheet("font-size: 20px; font-weight: 800;")
        self.sub_lbl = QLabel(f"{len(self.all_utilities)} one-click tools for every Windows problem")
        self.sub_lbl.setProperty("class", "Muted")
        header_text.addWidget(self.title_lbl)
        header_text.addWidget(self.sub_lbl)
        header.addLayout(header_text)
        header.addStretch()

        self.search_entry = QLineEdit()
        self.search_entry.setPlaceholderText("🔍  Search utilities…")
        self.search_entry.setFixedSize(260, 38)
        self.search_entry.textChanged.connect(self._on_search)
        header.addWidget(self.search_entry, alignment=Qt.AlignVCenter)
        cl.addLayout(header)

        # Toast
        self.toast = Toast()
        cl.addWidget(self.toast)

        # Grid scroll
        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QFrame.NoFrame)

        self.grid_host = _GridHost(self._relayout_grid)
        scroll.setWidget(self.grid_host)
        cl.addWidget(scroll, stretch=1)

        root.addWidget(content, stretch=1)

        # Initial layout (will populate on first resize); also force one now
        self._refresh_grid()

    def _rail_categories(self):
        from utilities import CATEGORY_MAP
        cats = [("favorites", "★ Favorites", self.cat_counts.get("favorites", 0))]
        cats.append(("all", CATEGORY_MAP["all"], self.cat_counts.get("all", 0)))
        cats += sorted(
            ([(k, v, self.cat_counts.get(k, 0)) for k, v in CATEGORY_MAP.items() if k != "all"]),
            key=lambda x: x[1],
        )
        return cats

    # ── filtering ───────────────────────────────────────────────────────────

    def _filtered(self):
        out = []
        for u in self.all_utilities:
            if self.active_category == "favorites":
                if u["id"] not in self.favorites:
                    continue
            elif self.active_category != "all" and u["category"] != self.active_category:
                continue
            if self.search_text:
                hay = (u["name"] + " " + u.get("desc", "")).lower()
                if self.search_text not in hay:
                    continue
            out.append(u)
        return out

    # ── category / search ───────────────────────────────────────────────────

    def _set_category(self, cat):
        self.active_category = cat
        label = cat
        from utilities import CATEGORY_MAP
        if cat == "favorites":
            label = "★ Favorites"
        elif cat in CATEGORY_MAP:
            label = CATEGORY_MAP[cat]
        self.title_lbl.setText(label)
        self._refresh_grid()

    def _on_search(self, text):
        self.search_text = text.lower().strip()
        self._refresh_grid()

    # ── grid ────────────────────────────────────────────────────────────────

    def _clear_grid(self):
        while self.grid_host.grid.count():
            item = self.grid_host.grid.takeAt(0)
            if item and item.widget():
                item.widget().setParent(None)
        self._cards = {}

    def _relayout_grid(self, cols: int):
        """Re-place existing cards into the new column count."""
        cards = list(self._cards.values())
        self._clear_grid()
        for idx, card in enumerate(cards):
            r, c = divmod(idx, cols)
            self.grid_host.grid.addWidget(card, r, c)
            self._cards[card.util["id"]] = card
        self._apply_col_stretch(cols)

        # Re-add Load More button if there are remaining items
        if self._shown_count < len(self._current_filtered):
            remaining = len(self._current_filtered) - self._shown_count
            self._load_more_btn = QPushButton(f"Load More ({remaining} remaining)")
            self._load_more_btn.setCursor(Qt.PointingHandCursor)
            t = config.get_theme_colors()
            self._load_more_btn.setStyleSheet(
                f"QPushButton {{ background: {t['bg_card']}; color: {t['accent']}; "
                f"border: 1px solid {t['accent']}; border-radius: 10px; padding: 12px; "
                f"font-weight: 600; font-size: 13px; }}"
                f"QPushButton:hover {{ background: {t['accent_soft']}; }}"
            )
            self._load_more_btn.clicked.connect(self._load_next_batch)
            r_next = (len(cards) // cols) + 1
            self.grid_host.grid.addWidget(self._load_more_btn, r_next, 0, 1, cols)

    def _apply_col_stretch(self, cols: int):
        g = self.grid_host.grid
        for c in range(cols):
            g.setColumnStretch(c, 1)

    def _refresh_grid(self):
        self._clear_grid()
        self._current_filtered = self._filtered()
        self._shown_count = 0
        self._load_more_btn = None
        self._load_next_batch()

    def _load_next_batch(self, batch_size=30):
        filtered = self._current_filtered
        start = self._shown_count
        end = min(start + batch_size, len(filtered))

        if start == 0 and not filtered:
            t = config.get_theme_colors()
            lbl = QLabel("🔍  No utilities found" if self.search_text else "Nothing here yet")
            lbl.setAlignment(Qt.AlignCenter)
            lbl.setStyleSheet(
                f"color: {t['text_muted']}; font-size: 14px; padding: 60px; background: transparent;"
            )
            self.grid_host.grid.addWidget(lbl, 0, 0)
            self.grid_host._cols = 1
            return

        # Remove old load more button if exists
        if self._load_more_btn:
            self.grid_host.grid.removeWidget(self._load_more_btn)
            self._load_more_btn.setParent(None)
            self._load_more_btn = None

        cols = max(1, self.grid_host._cols or 1)
        for idx in range(start, end):
            util = filtered[idx]
            is_fav = util["id"] in self.favorites
            last_run = self.last_runs.get(util["id"])
            card = _UtilCard(util, self._run_utility, self._toggle_favorite, is_fav, last_run)
            card.setSizePolicy(QSizePolicy.Expanding, QSizePolicy.Fixed)
            card.setMinimumWidth(200)
            r, c = divmod(idx, cols)
            self.grid_host.grid.addWidget(card, r, c)
            self._cards[util["id"]] = card

        self._shown_count = end
        self._apply_col_stretch(cols)

        # Add Load More button if there are more items
        if end < len(filtered):
            remaining = len(filtered) - end
            self._load_more_btn = QPushButton(f"Load More ({remaining} remaining)")
            self._load_more_btn.setCursor(Qt.PointingHandCursor)
            t = config.get_theme_colors()
            self._load_more_btn.setStyleSheet(
                f"QPushButton {{ background: {t['bg_card']}; color: {t['accent']}; "
                f"border: 1px solid {t['accent']}; border-radius: 10px; padding: 12px; "
                f"font-weight: 600; font-size: 13px; }}"
                f"QPushButton:hover {{ background: {t['accent_soft']}; }}"
            )
            self._load_more_btn.clicked.connect(self._load_next_batch)
            r_next = (end // cols) + 1
            self.grid_host.grid.addWidget(self._load_more_btn, r_next, 0, 1, cols)

    # ── favorites ───────────────────────────────────────────────────────────

    def _toggle_favorite(self, uid):
        if uid in self.favorites:
            self.favorites.discard(uid)
        else:
            self.favorites.add(uid)
        _save_json("favorites.json", sorted(self.favorites))
        self.cat_counts["favorites"] = len(self.favorites)
        self.rail.update_counts({"favorites": len(self.favorites)})
        card = self._cards.get(uid)
        if card:
            card.set_favorite(uid in self.favorites)
        if self.active_category == "favorites":
            self._refresh_grid()

    # ── execution ───────────────────────────────────────────────────────────

    def _run_utility(self, util):
        uid = util["id"]
        if uid in self.threads:
            return
        card = self._cards.get(uid)
        if card:
            card.set_state("running")

        thread = ToolWorkerThread(uid, util["run"])
        thread.result_ready.connect(self._handle_result)
        self.threads[uid] = thread
        thread.start()

    def _handle_result(self, uid, result):
        if uid in self.threads:
            del self.threads[uid]

        success = result.get("success", False)
        msg = result.get("message", "Done")[:90]

        # record last-run
        self.last_runs[uid] = datetime.now().isoformat()
        _save_json("last_runs.json", self.last_runs)

        card = self._cards.get(uid)
        if card:
            card.util["_last_run_cache"] = self.last_runs[uid]
            card._set_last_run(self.last_runs[uid])
            card.set_state("done")
            # revert to idle after a few seconds
            QTimer.singleShot(3000, lambda c=card: c.set_state("idle") if c else None)

        icon = "✓" if success else "⚠"
        self.toast.show_message(f"{icon}  {msg}", success=success)
        if self.main_window:
            self.main_window.update_status(f"{icon} {msg}")
