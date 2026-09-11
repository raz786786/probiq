"""
VitalEngine Utilities Hub — Flet Edition (Bento UI/UX Pro Max)
"""

import flet as ft
import os
import json
import threading
from datetime import datetime
import config
from utilities import ALL_UTILITIES, CATEGORY_MAP

from gui_flet.theme import (
    COLOR_BG, COLOR_SURFACE, COLOR_CARD, COLOR_BORDER,
    COLOR_TEXT_PRIMARY, COLOR_TEXT_MUTED, COLOR_TEXT_SOFT,
    COLOR_ACCENT, COLOR_ACCENT_SOFT, COLOR_ACCENT_GLOW,
    COLOR_BLUE, COLOR_PURPLE, COLOR_ORANGE, COLOR_AMBER, COLOR_RED,
    COLOR_CYAN, COLOR_GREEN, COLOR_GREEN_SOFT, COLOR_GREEN_GLOW,
    COLOR_SIDEBAR, COLOR_ORANGE_SOFT, COLOR_ORANGE_GLOW, COLOR_PURPLE_DARK,
    FONT_SIZE_H1, FONT_SIZE_H2, FONT_SIZE_H3, FONT_SIZE_BODY,
    FONT_SIZE_SMALL, FONT_SIZE_TINY,
    RADIUS_SM, RADIUS_MD, RADIUS_LG,
    SPACING_XS, SPACING_SM, SPACING_MD, SPACING_LG, SPACING_XL,
    safe_update as _safe_update,
    show as _show, close as _close,
)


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

class UtilitiesPage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = 0
        
        self.active_category = "all"
        self.search_text = ""
        
        self.favorites = set(_load_json("favorites.json", []))
        self.last_runs = _load_json("last_runs.json", {})
        
        self.filtered_utilities = []
        self.shown_count = 0
        self.batch_size = 30
        
        self.grid = None
        self.search_field = None
        self.title_lbl = None
        self.sub_lbl = None
        self.rail_col = None
        self.load_more_btn = None
        
        self._build_ui()
        self._update_filter()
        
    def _build_ui(self):
        self.rail_col = ft.Column(spacing=4, scroll=ft.ScrollMode.ADAPTIVE)
        self._build_rail_categories()
        
        rail_panel = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Text("CATEGORIES", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ft.Container(height=4),
                    self.rail_col
                ],
                expand=True,
            ),
            width=210,
            padding=ft.Padding.only(left=14, right=10, top=16, bottom=16),
            bgcolor=COLOR_SIDEBAR,
            border=ft.Border.only(right=ft.BorderSide(1, COLOR_BORDER)),
        )
        
        self.title_lbl = ft.Text("All Utilities", size=16, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY)
        self.sub_lbl = ft.Text("177 one-click tools for Windows optimization", size=11, color=COLOR_TEXT_MUTED)
        
        self.search_field = ft.TextField(
            hint_text="Search utilities...",
            prefix_icon=ft.Icons.SEARCH_ROUNDED,
            width=250,
            height=38,
            content_padding=ft.Padding.symmetric(vertical=0, horizontal=10),
            border_color=COLOR_BORDER,
            focused_border_color=COLOR_ACCENT,
            text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=11),
            on_change=self._on_search_change,
        )
        
        header = ft.Row(
            controls=[
                ft.Column(controls=[self.title_lbl, self.sub_lbl], spacing=2),
                self.search_field
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
        )
        
        self.grid = ft.GridView(
            expand=True,
            max_extent=240,
            child_aspect_ratio=1.45,
            spacing=12,
            run_spacing=12,
        )
        
        self.load_more_btn = ft.ElevatedButton(
            content="Load More",
            icon=ft.Icons.ARROW_DROP_DOWN_ROUNDED,
            on_click=self._load_next_batch,
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            visible=False,
            height=38,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8)),
        )
        
        right_panel = ft.Container(
            content=ft.Column(
                controls=[
                    header,
                    ft.Divider(height=1, color=COLOR_BORDER),
                    self.grid,
                    ft.Row(controls=[self.load_more_btn], alignment=ft.MainAxisAlignment.CENTER),
                ],
                expand=True,
                spacing=12,
            ),
            expand=True,
            padding=20,
            bgcolor=COLOR_BG,
        )
        
        self.content = ft.Row(
            controls=[rail_panel, right_panel],
            spacing=0,
            expand=True,
        )
        
    def _build_rail_categories(self):
        self.rail_col.controls.clear()
        cats = [
            ("favorites", "★ Favorites"),
            ("all", "All Utilities")
        ]
        for k, v in CATEGORY_MAP.items():
            if k != "all":
                cats.append((k, v))
                
        for key, label in cats:
            is_active = (key == self.active_category)
            btn = ft.Container(
                content=ft.Text(label, size=11, weight=ft.FontWeight.W_800 if is_active else ft.FontWeight.W_500,
                                color=COLOR_TEXT_PRIMARY if is_active else COLOR_TEXT_MUTED),
                padding=ft.Padding.symmetric(horizontal=12, vertical=8),
                border_radius=8,
                bgcolor=COLOR_ACCENT_SOFT if is_active else None,
                border=ft.Border.all(1, COLOR_ACCENT_GLOW) if is_active else None,
                on_click=lambda e, k=key: self._select_category(k),
            )
            self.rail_col.controls.append(btn)
            
    def _select_category(self, key: str):
        self.active_category = key
        self._build_rail_categories()
        
        label = key
        if key == "favorites":
            label = "Favorites"
        elif key in CATEGORY_MAP:
            label = CATEGORY_MAP[key]
            
        clean_label = label
        for emoji in ["🧹 ", "🔧 ", "🌐 ", "🔒 ", "⚡ ", "🖥️ ", "🔌 ", "🔋 ", "🪟 ", "💾 ", "♿ ", "🔄 ", "⚙️ ", "🎨 ", "🎮 ", "🛠️ ", "🌎 ", "💻 ", "🕵️ ", "🖱️ "]:
            clean_label = clean_label.replace(emoji, "")
            
        self.title_lbl.value = clean_label
        self._update_filter()
        _safe_update(self.main_page)
        
    def _on_search_change(self, e):
        self.search_text = self.search_field.value.lower().strip()
        self._update_filter()
        _safe_update(self.main_page)
        
    def _update_filter(self):
        out = []
        for u in ALL_UTILITIES:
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
            
        self.filtered_utilities = out
        self.shown_count = 0
        self.grid.controls.clear()
        self._load_next_batch(None)
        
    def _load_next_batch(self, e):
        start = self.shown_count
        end = min(start + self.batch_size, len(self.filtered_utilities))
        
        if start == 0 and not self.filtered_utilities:
            self.grid.controls.append(
                ft.Container(
                    content=ft.Text("No utilities found.", size=12, color=COLOR_TEXT_MUTED),
                    alignment=ft.alignment.Alignment(0, 0),
                    expand=True,
                    padding=30,
                )
            )
            self.load_more_btn.visible = False
            return
            
        for idx in range(start, end):
            util = self.filtered_utilities[idx]
            is_fav = util["id"] in self.favorites
            last_run = self.last_runs.get(util["id"])
            card = self._build_util_card(util, is_fav, last_run)
            self.grid.controls.append(card)
            
        self.shown_count = end
        has_more = (end < len(self.filtered_utilities))
        self.load_more_btn.visible = has_more
        if has_more:
            remaining = len(self.filtered_utilities) - end
            self.load_more_btn.content = f"Load More ({remaining} remaining)"
            
        if e:
            try:
                # `page` is a property that raises when detached — guard it.
                if self.page is not None:
                    self.main_page.update()
            except Exception:
                pass

    def _build_util_card(self, util: dict, is_fav: bool, last_run: str):
        last_run_text = ""
        if last_run:
            try:
                dt = datetime.fromisoformat(last_run)
                last_run_text = f"last run {dt.strftime('%b %d, %H:%M')}"
            except: pass
            
        fav_btn = ft.IconButton(
            icon=ft.Icons.STAR_ROUNDED if is_fav else ft.Icons.STAR_BORDER_ROUNDED,
            icon_color=COLOR_AMBER if is_fav else COLOR_TEXT_MUTED,
            icon_size=16,
            on_click=lambda e, u=util["id"]: self._toggle_favorite(e, u),
        )
        
        run_btn = ft.ElevatedButton(
            content="Run",
            height=28,
            bgcolor=COLOR_ACCENT,
            color=COLOR_TEXT_PRIMARY,
            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=6)),
            on_click=lambda e, u=util: self._run_utility(e, u),
        )
        
        card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Container(
                                content=ft.Text(util.get("icon", "🔧"), size=14),
                                width=30,
                                height=30,
                                border_radius=6,
                                bgcolor=COLOR_ACCENT_SOFT,
                                alignment=ft.alignment.Alignment(0, 0),
                            ),
                            fav_btn,
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    ),
                    ft.Text(util["name"], size=11, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY, max_lines=1, overflow=ft.TextOverflow.ELLIPSIS),
                    ft.Text(util.get("desc", ""), size=10, color=COLOR_TEXT_MUTED, max_lines=2, overflow=ft.TextOverflow.ELLIPSIS),
                    ft.Row(
                        controls=[
                            ft.Text(last_run_text, size=9, color=COLOR_TEXT_MUTED),
                            run_btn
                        ],
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                    )
                ],
                spacing=4,
            ),
            bgcolor=COLOR_CARD,
            padding=12,
            border_radius=10,
            border=ft.Border.all(1, COLOR_BORDER),
        )
        return card

    def _toggle_favorite(self, e, uid: str):
        if uid in self.favorites:
            self.favorites.discard(uid)
            e.control.icon = ft.Icons.STAR_BORDER_ROUNDED
            e.control.icon_color = COLOR_TEXT_MUTED
        else:
            self.favorites.add(uid)
            e.control.icon = ft.Icons.STAR_ROUNDED
            e.control.icon_color = COLOR_AMBER
            
        _safe_update(self.main_page)
        _save_json("favorites.json", sorted(self.favorites))
        
        if self.active_category == "favorites":
            self._update_filter()
            _safe_update(self.main_page)

    def _run_utility(self, e, util: dict):
        e.control.content = "Running..."
        e.control.disabled = True
        _safe_update(self.main_page)
        _show(self.main_page, ft.SnackBar(content=ft.Text(f"⏳ Running {util['name']}..."), open=True))
        
        def run_job():
            res = util["run"]()
            success = res.get("success", False)
            msg = res.get("message", "Done")
            
            self.last_runs[util["id"]] = datetime.now().isoformat()
            _save_json("last_runs.json", self.last_runs)
            
            e.control.content = "Done ✓" if success else "Error ⚠️"
            icon = "✓" if success else "⚠️"
            if True:  # main_page always bound; safe even if child control detached
                _show(self.main_page, ft.SnackBar(content=ft.Text(f"{icon} {msg[:80]}"), open=True))
                _safe_update(self.main_page)
            
            import time
            time.sleep(2)
            e.control.content = "Run"
            e.control.disabled = False
            _safe_update(self.main_page)
            
        threading.Thread(target=run_job, daemon=True).start()
