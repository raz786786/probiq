"""
VitalEngine Flet — Shared Design Tokens & Component Primitives
Single source of truth for colors, typography, spacing, and reusable UI atoms.
Imported by every page module to avoid duplication.

Visual system (ui-ux-pro-max · "Soft UI Evolution"):
  - Dark: slate base (#020617 bg, #0F172A surfaces, #F8FAFC text)
  - Light: crisp slate-100 canvas (#F1F5F9) with pure-white cards + soft depth
  - Emerald accent (#22C55E / #16A34A) for primary & positive states
  - Plus Jakarta Sans UI type + Fira Code mono for telemetry readouts
  - Improved shadows (softer than flat, clearer than neumorphism), WCAG-aware
    contrast in both modes, 4px spacing scale, 8/12/16px radii
"""

import asyncio
import flet as ft

# ── Typography ────────────────────────────────────────────────────────────────
FONT_FAMILY = "Plus Jakarta Sans"
FONT_MONO = "Fira Code"  # technical dashboard readouts (CPU %, latency, scores)

# ── Palettes (semantic token → color) ─────────────────────────────────────────
DARK = {
    # Surfaces & backgrounds (slate scale — deep, OLED-friendly)
    "COLOR_BG":           "#020617",
    "COLOR_SURFACE":      "#0B1220",
    "COLOR_CARD":         "#0F172A",      # elevated card surface (slate-900)
    "COLOR_CARD_HOVER":   "#16213A",
    "COLOR_SIDEBAR":      "#05080F",
    "COLOR_BORDER":       "#263044",
    "COLOR_BORDER_SOFT":  "#1A2336",
    "COLOR_OVERLAY_DIM":  "#B3020617",
    # Text
    "COLOR_TEXT_PRIMARY": "#F8FAFC",
    "COLOR_TEXT_MUTED":   "#94A3B8",
    "COLOR_TEXT_SOFT":    "#64748B",
    # Brand accent (emerald)
    "COLOR_ACCENT":        "#22C55E",
    "COLOR_ACCENT_SOFT":   "#1422C55E",
    "COLOR_ACCENT_GLOW":   "#4D22C55E",
    "COLOR_ACCENT_DEEP":   "#16A34A",
    "COLOR_GREEN_SOFT":    "#1410B981",
    "COLOR_GREEN_GLOW":    "#4D10B981",
    "COLOR_ORANGE_SOFT":   "#14F97316",
    "COLOR_ORANGE_GLOW":   "#4DF97316",
    "COLOR_PURPLE_DARK":   "#8B5CF6",
    "COLOR_BTN_TEXT_DARK": "#04150B",
    # Semantic status
    "COLOR_BLUE":   "#38BDF8",
    "COLOR_PURPLE": "#A78BFA",
    "COLOR_ORANGE": "#FB923C",
    "COLOR_AMBER":  "#FBBF24",
    "COLOR_RED":    "#F87171",
    "COLOR_CYAN":   "#22D3EE",
    "COLOR_GREEN":  "#34D399",
    # Buttons
    "COLOR_BTN":          "#22C55E",
    "COLOR_BTN_DISABLED": "#233044",
}

LIGHT = {
    # Surfaces & backgrounds (crisp slate canvas + pure white cards)
    "COLOR_BG":           "#F1F5F9",
    "COLOR_SURFACE":      "#FFFFFF",
    "COLOR_CARD":         "#FFFFFF",
    "COLOR_CARD_HOVER":   "#F8FAFC",
    "COLOR_SIDEBAR":      "#E4EAF3",
    "COLOR_BORDER":       "#D8E1EE",
    "COLOR_BORDER_SOFT":  "#E9EFF7",
    "COLOR_OVERLAY_DIM":  "#6610162B",
    "COLOR_TEXT_PRIMARY": "#0F172A",
    "COLOR_TEXT_MUTED":   "#526077",
    "COLOR_TEXT_SOFT":    "#94A3B8",
    "COLOR_ACCENT":        "#16A34A",
    "COLOR_ACCENT_SOFT":   "#1416A34A",
    "COLOR_ACCENT_GLOW":   "#4D16A34A",
    "COLOR_ACCENT_DEEP":   "#15803D",
    "COLOR_GREEN_SOFT":    "#1415803D",
    "COLOR_GREEN_GLOW":    "#4D15803D",
    "COLOR_ORANGE_SOFT":   "#14EA580C",
    "COLOR_ORANGE_GLOW":   "#4DEA580C",
    "COLOR_PURPLE_DARK":   "#7C3AED",
    "COLOR_BTN_TEXT_DARK": "#FFFFFF",
    "COLOR_BLUE":   "#2563EB",
    "COLOR_PURPLE": "#9333EA",
    "COLOR_ORANGE": "#EA580C",
    "COLOR_AMBER":  "#D97706",
    "COLOR_RED":    "#DC2626",
    "COLOR_CYAN":   "#0891B2",
    "COLOR_GREEN":  "#15803D",
    "COLOR_BTN":          "#16A34A",
    "COLOR_BTN_DISABLED": "#CBD5E1",
}

# Expose the active palette as module-level names (matches legacy imports).
def apply_theme(mode: str):
    """Switch the active palette ("dark" or "light") and rebind globals."""
    global _PALETTE
    _PALETTE = DARK if mode != "light" else LIGHT
    for _name, _val in _PALETTE.items():
        globals()[_name] = _val
    return _PALETTE

_PALETTE = apply_theme("dark")  # default

# ── Typography tokens ─────────────────────────────────────────────────────────
FONT_SIZE_LOGO      = 16
FONT_SIZE_H1        = 18
FONT_SIZE_H2        = 15
FONT_SIZE_H3        = 13
FONT_SIZE_BODY      = 12
FONT_SIZE_SMALL     = 10
FONT_SIZE_TINY      = 9

FONT_WEIGHT_BODY    = ft.FontWeight.W_500
FONT_WEIGHT_STRONG  = ft.FontWeight.W_700
FONT_WEIGHT_HEADLINE= ft.FontWeight.W_800
FONT_WEIGHT_SUPER   = ft.FontWeight.W_900

# ── Spacing scale (4px baseline) ──────────────────────────────────────────────
SPACING_XS  = 4
SPACING_SM  = 8
SPACING_MD  = 12
SPACING_LG  = 16
SPACING_XL  = 20
SPACING_XXL = 24
SPACING_XXXL= 32

# ── Radius ────────────────────────────────────────────────────────────────────
RADIUS_SM  = 8
RADIUS_MD  = 12
RADIUS_LG  = 16
RADIUS_XL  = 24   # pills / hero cards

# ── Border helpers ────────────────────────────────────────────────────────────
def border_subtle() -> ft.Border:
    """1px hairline border used on most cards."""
    return ft.Border.all(1, COLOR_BORDER)


def border_accent() -> ft.Border:
    """Soft emerald glow for active states."""
    return ft.Border.all(1, COLOR_ACCENT_GLOW)


def bg_accent_soft() -> str:
    """Translucent emerald background."""
    return COLOR_ACCENT_SOFT


# ── Thread-safe update helpers ───────────────────────────────────────────────
# Flet's embedded desktop bridge (dart_bridge) silently DROPS patches pushed
# directly from raw background threads (telemetry loops, prefetch jobs,
# benchmark runners...). Values then only appear after the next user click,
# because click handlers run on the asyncio event loop — the one thread whose
# sends the client reliably renders. Every helper below therefore marshals its
# update onto that event loop via call_soon_threadsafe when invoked off-loop.


def _page_loop(page):
    """Return the running asyncio loop backing `page`, or None."""
    try:
        loop = getattr(getattr(getattr(page, "session", None), "connection", None), "loop", None)
        if loop is not None and loop.is_running():
            return loop
    except Exception:
        pass
    return None


def _threadsafe_update(page, fn):
    """Run `fn` on the page's event-loop thread when called off-loop."""
    try:
        asyncio.get_running_loop()  # raises RuntimeError off the loop thread
    except RuntimeError:
        loop = _page_loop(page)
        if loop is not None:
            try:
                loop.call_soon_threadsafe(fn)
                return
            except Exception:
                pass
    try:
        fn()
    except Exception:
        pass


def safe_update(page, *controls):
    """Call page.update() (or update() each given control) thread-safely."""
    def _do():
        try:
            if controls:
                for c in controls:
                    c.update()
            else:
                page.update()
        except Exception:
            pass
    _threadsafe_update(page, _do)


# ── Component factories ───────────────────────────────────────────────────────

def section_label(text: str) -> ft.Text:
    """Tiny uppercase tracking label used inside cards."""
    return ft.Text(
        text.upper(),
        size=FONT_SIZE_TINY,
        weight=ft.FontWeight.W_900,
        color=COLOR_TEXT_MUTED,
    )


def page_title(text: str) -> ft.Text:
    return ft.Text(
        text, size=FONT_SIZE_H1,
        weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
    )


def page_subtitle(text: str) -> ft.Text:
    return ft.Text(
        text, size=FONT_SIZE_BODY, color=COLOR_TEXT_MUTED,
    )


def card_shadow() -> ft.BoxShadow:
    """Soft, theme-aware elevation shadow (Soft UI Evolution depth)."""
    if _PALETTE is DARK:  # dark canvas → faint dark lift
        return ft.BoxShadow(
            blur_radius=18, color="#0A0F1E80", offset=ft.Offset(0, 3),
        )
    # light canvas → soft neutral drop shadow
    return ft.BoxShadow(
        blur_radius=16, color="#1018281C", offset=ft.Offset(0, 2),
    )


def glass_card(content, *, padding=18, expand=False, height=None, col=None,
               radius=RADIUS_LG, border=None, bgcolor=None, on_click=None,
               ink=False, shadow=None):
    """Premium card: elevated surface + hairline border + soft depth shadow.

    The default border uses a subtle hairline so cards separate from the
    background without looking boxy; `shadow=None` adds the theme's default
    soft elevation.
    """
    return ft.Container(
        content=content,
        bgcolor=bgcolor or COLOR_CARD,
        padding=padding,
        border_radius=radius,
        border=border if border is not None else border_subtle(),
        shadow=card_shadow() if shadow is None else shadow,
        expand=expand,
        height=height,
        col=col,
        on_click=on_click,
        ink=ink,
    )


def card_container(content, *, padding=18, expand=False, height=None, col=None):
    """Legacy alias — card with consistent radius, surface, hairline border."""
    return glass_card(content, padding=padding, expand=expand, height=height, col=col)


def stat_card(title: str, value_lbl: ft.Control, sub_lbl=None, *, accent=None,
              icon=None, expand=True):
    """Compact KPI card used on dashboards and network page."""
    header = ft.Row(
        controls=[
            ft.Icon(icon, size=16, color=accent or COLOR_ACCENT) if icon else ft.Container(),
            ft.Text(title.upper(), size=9, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED, expand=True),
        ],
        spacing=8,
    )
    cols = [header, value_lbl]
    if sub_lbl is not None:
        cols.append(sub_lbl)
    return glass_card(
        ft.Column(controls=cols, spacing=3),
        padding=16,
        expand=expand,
        radius=RADIUS_MD,
    )


def primary_button(content, *, icon=None, on_click=None, height=None):
    """Solid emerald CTA button for primary actions on every page — KEEP CALLBACKS!"""
    return ft.ElevatedButton(
        content=content,
        icon=icon,
        bgcolor=COLOR_BTN,
        color=COLOR_BTN_TEXT_DARK,
        on_click=on_click,
        height=height or 38,
        style=ft.ButtonStyle(
            shape=ft.RoundedRectangleBorder(radius=RADIUS_SM),
            elevation=0,
        ),
    )


def secondary_button(content, *, icon=None, on_click=None, height=None):
    """Subtle bordered button for secondary actions — KEEP CALLBACKS!"""
    return ft.ElevatedButton(
        content=content,
        icon=icon,
        bgcolor=COLOR_SURFACE,
        color=COLOR_TEXT_PRIMARY,
        on_click=on_click,
        height=height or 38,
        style=ft.ButtonStyle(
            shape=ft.RoundedRectangleBorder(radius=RADIUS_SM),
            side=ft.BorderSide(1, COLOR_BORDER),
            elevation=0,
        ),
    )


def text_input(hint: str, *, label=None, on_change=None, password=False,
               can_reveal_password=False, expand=True, value=None):
    """Standard themed text input."""
    kw = dict(
        hint_text=hint,
        value=value,
        on_change=on_change,
        password=password,
        can_reveal_password=can_reveal_password,
        content_padding=ft.Padding.symmetric(vertical=10, horizontal=14),
        border_radius=RADIUS_SM,
        border_color=COLOR_BORDER,
        focused_border_color=COLOR_ACCENT,
        text_style=ft.TextStyle(color=COLOR_TEXT_PRIMARY, size=12),
    )
    if label:
        kw["label"] = label
        kw["label_style"] = ft.TextStyle(color=COLOR_TEXT_MUTED, size=11)
    return ft.TextField(**kw)


def snack_success(text: str) -> ft.SnackBar:
    return ft.SnackBar(content=ft.Text(text), bgcolor=COLOR_CARD)


def show_snackbar(page, message: str):
    """Show an ephemeral snackbar in a way safe for flet 0.86+."""
    def _do():
        try:
            page.show_dialog(ft.SnackBar(content=ft.Text(message), open=True))
        except Exception:
            try:
                page.overlay.append(ft.SnackBar(content=ft.Text(message), open=True))
                page.update()
            except Exception:
                pass
    _threadsafe_update(page, _do)


def alert_dialog(title: str, body, *, width=520, height=420):
    """Standard modal dialog with title + a scrollable body."""
    content = ft.Container(
        width=width,
        height=height,
        bgcolor=COLOR_CARD,
        padding=18,
        content=body if isinstance(body, ft.Control) else ft.Text(
            body, size=12, color=COLOR_TEXT_PRIMARY,
        ),
    )
    return ft.AlertDialog(
        title=ft.Text(title, color=COLOR_TEXT_PRIMARY, weight=ft.FontWeight.W_800),
        content=content,
        bgcolor=COLOR_SURFACE,
    )


# — Dialog scaffolding (canonical `_show` / `_close` for Flet 0.86+) ------------
def show(page, control):
    """Show a SnackBar/AlertDialog. Replaces removed page.open()."""
    def _do():
        try:
            page.show_dialog(control)
        except Exception:
            try:
                page.dialog = control
                control.open = True
                page.update()
            except Exception:
                pass
    _threadsafe_update(page, _do)


def close(page, control):
    """Close an open dialog. Replaces removed page.close()."""
    def _do():
        try:
            if hasattr(control, "open"):
                control.open = False
        except Exception:
            pass
        try:
            page.pop_dialog()
        except Exception:
            pass
        try:
            page.update()
        except Exception:
            pass
    _threadsafe_update(page, _do)
