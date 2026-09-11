from PySide6.QtCore import QThread, Signal
import wmi
import psutil
import socket
from utils.system_info import DeepSystemInfo

class AsyncHWFetcher(QThread):
    category_ready = Signal(str, dict)
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self.w = None
        self._deep = None
        
    def _mask_serial(self, serial: str) -> str:
        if not serial or serial == "N/A" or len(serial) <= 4:
            return serial
        return serial[:3] + "***" + serial[-3:]
        
    def _mask_mac(self, mac: str) -> str:
        if not mac or mac == "N/A":
            return mac
        parts = mac.split(":")
        if len(parts) == 6:
            return f"{parts[0]}:{parts[1]}:{parts[2]}:XX:XX:XX"
        return "XX:XX:XX:XX:XX:XX"
        
    def run(self):
        # WMI init must happen inside the thread
        import pythoncom
        pythoncom.CoInitialize()
        
        self.w = wmi.WMI()
        self._deep = DeepSystemInfo()
        self._deep._w = self.w # Override with thread-local WMI
        
        # 1. CPU
        try:
            cpu_data = self._deep.get_cpu_details()
            temp = "N/A"
            if hasattr(psutil, "sensors_temperatures"):
                temps = psutil.sensors_temperatures()
                if "coretemp" in temps and temps["coretemp"]:
                    temp = f"{temps['coretemp'][0].current}°C"
            cpu_data["temp"] = temp
            self.category_ready.emit("cpu", cpu_data)
        except Exception as e:
            self.category_ready.emit("cpu", {"error": str(e)})
            
        # 2. GPU
        try:
            gpu_data = self._deep.get_gpu_details()
            self.category_ready.emit("gpu", {"gpus": gpu_data})
        except Exception as e:
            self.category_ready.emit("gpu", {"error": str(e)})
            
        # 3. RAM
        try:
            ram_data = self._deep.get_ram_details()
            mem = psutil.virtual_memory()
            ram_data["usage_str"] = f"{mem.used / (1024**3):.1f} GB Used / {mem.total / (1024**3):.1f} GB Total"
            self.category_ready.emit("ram", ram_data)
        except Exception as e:
            self.category_ready.emit("ram", {"error": str(e)})
            
        # 4. Storage
        try:
            drives = []
            total_gb = 0
            for disk in psutil.disk_partitions(all=False):
                if disk.fstype:
                    try:
                        usage = psutil.disk_usage(disk.mountpoint)
                        cap_gb = usage.total / (1024**3)
                        total_gb += cap_gb
                        drives.append({
                            "mountpoint": disk.mountpoint,
                            "fstype": disk.fstype,
                            "capacity_gb": cap_gb,
                            "used_gb": usage.used / (1024**3),
                            "percent": usage.percent
                        })
                    except:
                        pass
            # Try to get hardware details from WMI for drives
            try:
                logical_disks = self.w.Win32_LogicalDisk()
                disk_drives = self.w.Win32_DiskDrive()
                # Basic matching (not perfect but gets model info)
                for i, d in enumerate(drives):
                    d["model"] = disk_drives[min(i, len(disk_drives)-1)].Model if disk_drives else "Unknown Drive"
                    d["interface"] = disk_drives[min(i, len(disk_drives)-1)].InterfaceType if disk_drives else "Unknown"
            except:
                pass
            self.category_ready.emit("storage", {"total_gb": total_gb, "drives": drives})
        except Exception as e:
            self.category_ready.emit("storage", {"error": str(e)})
            
        # 5. Motherboard
        try:
            mobo_data = self._deep.get_motherboard_details()
            # Mask serial if present
            try:
                board = self.w.Win32_BaseBoard()[0]
                mobo_data["serial"] = self._mask_serial(board.SerialNumber)
            except:
                mobo_data["serial"] = "N/A"
            self.category_ready.emit("motherboard", mobo_data)
        except Exception as e:
            self.category_ready.emit("motherboard", {"error": str(e)})
            
        # 6. Network
        try:
            net_data = {}
            active_conn = "Disconnected"
            ip_addr = "N/A"
            mac = "N/A"
            adapter = "N/A"
            
            # WMI Network adapter
            try:
                adapters = self.w.Win32_NetworkAdapterConfiguration(IPEnabled=True)
                if adapters:
                    adapter_conf = adapters[0]
                    ip_addr = adapter_conf.IPAddress[0] if adapter_conf.IPAddress else "N/A"
                    mac = self._mask_mac(adapter_conf.MACAddress)
                    adapter = adapter_conf.Description
                    active_conn = "Connected"
            except:
                pass
            
            net_data["connection"] = active_conn
            net_data["ip"] = ip_addr
            net_data["mac"] = mac
            net_data["adapter"] = adapter
            self.category_ready.emit("network", net_data)
        except Exception as e:
            self.category_ready.emit("network", {"error": str(e)})
            
        # 7. Display
        try:
            display_data = {"monitors": []}
            try:
                monitors = self.w.Win32_DesktopMonitor()
                for m in monitors:
                    display_data["monitors"].append({
                        "name": m.Name or m.Description or "Generic Monitor",
                        "res": f"{m.ScreenWidth}x{m.ScreenHeight}" if m.ScreenWidth else "N/A",
                        "refresh": "60 Hz" # hardcoded default fallback
                    })
            except:
                pass
            self.category_ready.emit("display", display_data)
        except Exception as e:
            self.category_ready.emit("display", {"error": str(e)})
            
        # 8. Audio
        try:
            audio_data = {"devices": []}
            try:
                sound_devices = self.w.Win32_SoundDevice()
                for s in sound_devices:
                    audio_data["devices"].append({
                        "name": s.Name or s.Description
                    })
            except:
                pass
            self.category_ready.emit("audio", audio_data)
        except Exception as e:
            self.category_ready.emit("audio", {"error": str(e)})
            
        # 9. Battery
        try:
            battery = psutil.sensors_battery()
            if battery:
                bat_data = {
                    "percent": battery.percent,
                    "plugged": battery.power_plugged,
                    "time_left": battery.secsleft
                }
                self.category_ready.emit("battery", bat_data)
        except Exception as e:
            pass # Ignore battery if absent
            
        # 10. OS
        try:
            os_data = self._deep.get_os_details()
            self.category_ready.emit("os", os_data)
        except Exception as e:
            self.category_ready.emit("os", {"error": str(e)})

        pythoncom.CoUninitialize()
