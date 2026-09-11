"""
VitalEngine Network Suite — ui-ux-pro-max glass redesign.
Real-time latency + adapter telemetry that keeps updating across tab switches
thanks to the shell's explicit on_tab_shown()/on_tab_hidden() lifecycle.
"""

import os
import flet as ft
import config
import threading
import time
import subprocess
import re

from gui_flet.theme import (
    COLOR_BG, COLOR_SURFACE, COLOR_CARD, COLOR_BORDER,
    COLOR_TEXT_PRIMARY, COLOR_TEXT_MUTED, COLOR_TEXT_SOFT,
    COLOR_ACCENT, COLOR_ACCENT_SOFT, COLOR_ACCENT_GLOW,
    COLOR_BLUE, COLOR_PURPLE, COLOR_ORANGE, COLOR_AMBER, COLOR_RED,
    COLOR_CYAN, COLOR_GREEN, COLOR_GREEN_SOFT, COLOR_GREEN_GLOW,
    COLOR_BTN_TEXT_DARK, FONT_MONO,
    RADIUS_SM, RADIUS_MD, RADIUS_LG,
    safe_update as _safe_update,
    show as _show, close as _close,
)


class NetworkSuitePage(ft.Container):
    def __init__(self, shell):
        super().__init__()
        self.shell = shell
        self.main_page = shell.main_page
        self.expand = True
        self.padding = ft.Padding.all(20)

        self.ping_history = [0] * 40
        self.running = False
        self._adapter_fetched = False

        self.ping_lbl = None
        self.adapter_lbl = None
        self.dhcp_lbl = None
        self.status_lbl = None
        self.chart = None
        self.chart_bars = []
        self._monitor_thread = None
        self._monitor_lock = threading.Lock()

        self._build_ui()

    # ── Shell lifecycle hooks (fixes tab-switch freeze) ──────────────────────
    def on_tab_shown(self):
        """Called by the shell every time this tab becomes visible."""
        # Always re-arm the loop flag FIRST: the previous thread may still be
        # lingering in sleep() when we return, and must pick up running=True.
        self.running = True
        # Atomic check-and-start: the shell heartbeat may call this every
        # second, so guard against double-starting a monitor thread.
        with self._monitor_lock:
            if self._monitor_thread and self._monitor_thread.is_alive():
                return  # existing loop will keep going
            self._monitor_thread = threading.Thread(target=self._monitor_loop, daemon=True)
            self._monitor_thread.start()
            if not self._adapter_fetched:
                self._adapter_fetched = True
                threading.Thread(target=self._fetch_adapter_info, daemon=True).start()

    def on_tab_hidden(self):
        """Called by the shell when the user navigates away."""
        self.running = False

    def did_mount(self):
        self.on_tab_shown()

    def will_unmount(self):
        self.running = False

    def _build_ui(self):
        self.ping_lbl = ft.Text("— ms", size=24, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY,
                                font_family=FONT_MONO)
        self.adapter_lbl = ft.Text("Detecting Adapter...", size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY)
        self.dhcp_lbl = ft.Text("Checking IP Lease...", size=10, color=COLOR_TEXT_MUTED)
        self.status_lbl = ft.Text("SCANNING", size=20, weight=ft.FontWeight.W_900, color=COLOR_AMBER)

        ping_card = self._create_stat_card(
            "LIVE LATENCY (8.8.8.8)", self.ping_lbl,
            ft.Text("ICMP Ping Response", size=10, color=COLOR_TEXT_MUTED),
            icon=ft.Icons.NETWORK_PING_ROUNDED, accent=COLOR_CYAN,
        )
        status_card = self._create_stat_card(
            "CONNECTIVITY STATUS", self.status_lbl,
            ft.Text("Active Default Gateway", size=10, color=COLOR_TEXT_MUTED),
            icon=ft.Icons.WIFI_TETHERING_ROUNDED, accent=COLOR_GREEN,
        )
        adapter_card = self._create_stat_card(
            "PRIMARY NETWORK ADAPTER", self.adapter_lbl, self.dhcp_lbl,
            icon=ft.Icons.ROUTER_ROUNDED, accent=COLOR_PURPLE,
        )

        stats_row = ft.Row(controls=[ping_card, status_card, adapter_card], spacing=14)

        self.chart_bars = [
            ft.Container(width=6, height=4, bgcolor=COLOR_ACCENT, border_radius=2)
            for _ in range(40)
        ]

        y_axis = ft.Column(
            controls=[
                ft.Text("200ms", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("100ms", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("50ms", size=9, color=COLOR_TEXT_MUTED),
                ft.Text("0ms", size=9, color=COLOR_TEXT_MUTED),
            ],
            alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
            height=140,
        )

        self.chart = ft.Container(
            content=ft.Row(
                controls=[
                    y_axis,
                    ft.VerticalDivider(width=1, color=COLOR_BORDER),
                    ft.Row(
                        controls=self.chart_bars,
                        alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                        vertical_alignment=ft.CrossAxisAlignment.END,
                        expand=True,
                    ),
                ],
                spacing=10,
                expand=True,
                vertical_alignment=ft.CrossAxisAlignment.END,
            ),
            height=160,
            padding=ft.Padding.symmetric(vertical=10, horizontal=14),
            border=ft.Border.all(1, COLOR_BORDER),
            border_radius=12,
            bgcolor=COLOR_BG,
            expand=True,
        )

        self.live_badge = ft.Container(
            content=ft.Row(
                controls=[
                    ft.Container(width=7, height=7, border_radius=4, bgcolor=COLOR_GREEN,
                                 shadow=ft.BoxShadow(blur_radius=8, color=COLOR_GREEN_GLOW)),
                    ft.Text("LIVE · 2s", size=9, weight=ft.FontWeight.W_900, color=COLOR_GREEN),
                ],
                spacing=6,
            ),
            padding=ft.Padding.symmetric(horizontal=10, vertical=4),
            bgcolor=COLOR_GREEN_SOFT,
            border_radius=7,
            border=ft.Border.all(1, COLOR_GREEN_GLOW),
        )

        chart_card = ft.Container(
            content=ft.Column(
                controls=[
                    ft.Row(
                        controls=[
                            ft.Icon(ft.Icons.SHOW_CHART_ROUNDED, size=16, color=COLOR_ACCENT),
                            ft.Text("LATENCY STREAM (8.8.8.8)", size=10, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                            self.live_badge,
                        ],
                        spacing=8,
                    ),
                    ft.Container(content=self.chart, height=170, padding=ft.Padding.only(top=8)),
                ]
            ),
            bgcolor=COLOR_CARD,
            padding=18,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
        )

        fixes = [
            ("Flush DNS Cache", "Clears DNS resolver cache to fix domain resolution failures", "dns_flush"),
            ("Reset IP/TCP Stack", "Reinstates Winsock catalog and TCP/IP protocol stack", "ip_reset"),
            ("Release/Renew DHCP", "Queries local DHCP server to refresh network IP lease", "ip_renew"),
        ]

        fix_buttons = []
        for name, desc, cmd in fixes:
            tile = ft.Container(
                content=ft.Row(
                    controls=[
                        ft.Column(
                            controls=[
                                ft.Text(name, size=12, weight=ft.FontWeight.W_800, color=COLOR_TEXT_PRIMARY),
                                ft.Text(desc, size=10, color=COLOR_TEXT_MUTED),
                            ],
                            spacing=2,
                            expand=True,
                        ),
                        ft.ElevatedButton(
                            content="Run Fix",
                            height=32,
                            on_click=lambda e, c=cmd: self._run_network_fix(e, c),
                            bgcolor=COLOR_ACCENT,
                            color=COLOR_BTN_TEXT_DARK,
                            style=ft.ButtonStyle(shape=ft.RoundedRectangleBorder(radius=8), elevation=0),
                        ),
                    ],
                    alignment=ft.MainAxisAlignment.SPACE_BETWEEN,
                ),
                bgcolor=COLOR_CARD,
                padding=14,
                border_radius=RADIUS_MD,
                border=ft.Border.all(1, COLOR_BORDER),
            )
            fix_buttons.append(tile)

        fixes_column = ft.Column(
            controls=[
                ft.Row(
                    controls=[
                        ft.Icon(ft.Icons.CONSTRUCTION_ROUNDED, size=15, color=COLOR_ORANGE),
                        ft.Text("ONE-CLICK NETWORK REPAIR", size=11, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
                    ],
                    spacing=8,
                ),
                ft.Column(controls=fix_buttons, spacing=8),
            ],
            spacing=8,
        )

        self.content = ft.Column(
            controls=[
                ft.Text("NETWORK DIAGNOSTICS & TELEMETRY", size=16, weight=ft.FontWeight.W_900, color=COLOR_TEXT_PRIMARY),
                ft.Text("Real-time latency monitoring and adapter diagnostics", size=11, color=COLOR_TEXT_MUTED),
                ft.Container(height=6),
                stats_row,
                chart_card,
                fixes_column,
            ],
            spacing=12,
            expand=True,
            scroll=ft.ScrollMode.AUTO,
        )

    def _create_stat_card(self, title: str, val_lbl: ft.Control, sub_lbl: ft.Control,
                          *, icon=None, accent=None):
        header = ft.Row(
            controls=[
                ft.Icon(icon, size=15, color=accent or COLOR_ACCENT) if icon else ft.Container(),
                ft.Text(title, size=9, weight=ft.FontWeight.W_900, color=COLOR_TEXT_MUTED),
            ],
            spacing=8,
        )
        return ft.Container(
            content=ft.Column(
                controls=[header, val_lbl, sub_lbl],
                spacing=3,
            ),
            bgcolor=COLOR_CARD,
            padding=16,
            border_radius=RADIUS_LG,
            border=ft.Border.all(1, COLOR_BORDER),
            expand=True,
        )

    def _monitor_loop(self):
        while self.running:
            try:
                # Abort promptly if hidden while a ping is in flight.
                if not self.running:
                    return

                out = subprocess.run(
                    ["ping", "-n", "1", "-w", "1500", "8.8.8.8"],
                    capture_output=True, text=True, timeout=3,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
                )

                m = re.search(r"time[=<](\d+)", out.stdout)
                latency = float(m.group(1)) if m else -1

                self.ping_history.pop(0)
                self.ping_history.append(max(0, latency))

                if latency > 0:
                    self.ping_lbl.value = f"{int(latency)} ms"
                    self.status_lbl.value = "ONLINE"
                    self.status_lbl.color = COLOR_GREEN
                else:
                    self.ping_lbl.value = "Timed Out"
                    self.status_lbl.value = "OFFLINE"
                    self.status_lbl.color = COLOR_RED

                for i, val in enumerate(self.ping_history[-40:]):
                    h = max(3, int((val / 200.0) * 135)) if val > 0 else 3
                    self.chart_bars[i].height = h
                    self.chart_bars[i].bgcolor = COLOR_ACCENT if val > 0 else COLOR_RED

                _safe_update(self.main_page)

            except Exception:
                # Never let one bad tick kill the monitor loop
                pass

            # Short segmented sleep so the loop stops promptly when hidden.
            for _ in range(10):
                if not self.running:
                    return
                time.sleep(0.2)

    def _fetch_adapter_info(self):
        try:
            out = subprocess.run(
                ["powershell", "-Command", "Get-NetAdapter | Where-Object Status -eq Up | Select-Object -First 1 Name,LinkSpeed | Format-List"],
                capture_output=True, text=True, timeout=8,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
            )

            adapter_name = "Ethernet / Wi-Fi"
            speed = "Up"
            for line in out.stdout.splitlines():
                if "Name" in line and ":" in line:
                    adapter_name = line.split(":", 1)[1].strip()
                if "LinkSpeed" in line and ":" in line:
                    speed = line.split(":", 1)[1].strip()

            out2 = subprocess.run(
                ["powershell", "-Command", "(Get-NetIPConfiguration | Where-Object {$_.IPv4DefaultGateway -ne $null} | Select-Object -First 1).NetIPv4Interface.Dhcp"],
                capture_output=True, text=True, timeout=8,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
            )
            dhcp = out2.stdout.strip()
            dhcp_assigned = "DHCP Lease Active" if "Enabled" in dhcp else "Static IP Assigned"

            self.adapter_lbl.value = f"{adapter_name} ({speed})"
            self.dhcp_lbl.value = dhcp_assigned
            _safe_update(self.main_page)

        except Exception:
            pass

    def _run_network_fix(self, e, cmd_id: str):
        e.control.disabled = True
        e.control.content = "Working..."
        _safe_update(self.main_page)

        def fix_job():
            try:
                if cmd_id == "dns_flush":
                    subprocess.run(["ipconfig", "/flushdns"], creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
                    msg = "DNS cache flushed."
                elif cmd_id == "ip_reset":
                    subprocess.run(["netsh", "int", "ip", "reset"], creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
                    msg = "IP Stack reset complete."
                elif cmd_id == "ip_renew":
                    subprocess.run(["ipconfig", "/release"], creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
                    subprocess.run(["ipconfig", "/renew"], creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0)
                    msg = "DHCP IP Renewed."
                else:
                    msg = "Fix complete."
                _show(self.main_page, ft.SnackBar(content=ft.Text(f"✓ {msg}"), open=True))
            except Exception as ex:
                _show(self.main_page, ft.SnackBar(content=ft.Text(f"⚠ Network command error: {ex}"), open=True))

            e.control.disabled = False
            e.control.content = "Run Fix"
            _safe_update(self.main_page)

        threading.Thread(target=fix_job, daemon=True).start()
