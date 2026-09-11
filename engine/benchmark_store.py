"""
BenchmarkStore — Centralized data store with Qt Signals (Observer Pattern).
Single source of truth for benchmark results, history, and AI analysis.
All sub-modules subscribe to signals instead of cross-connecting.
"""

from PySide6.QtCore import QObject, Signal
import config
import json
import os
import time


class BenchmarkStore(QObject):
    """Centralized store for benchmark data. Instantiated once in BenchmarkTab."""
    
    # Signals for fan-out to all listeners
    new_run_completed = Signal(dict)      # Emitted after benchmark finishes
    history_loaded = Signal(list)         # Emitted when history entries are fetched
    ai_analysis_ready = Signal(str, list) # Emitted when AI text + suggested repairs are ready
    baseline_updated = Signal(str)        # Emitted when baseline is set for a component
    
    def __init__(self):
        super().__init__()
        
        # Current run state
        self.current_results = {}       # {comp_name: result_dict}
        self.current_comparisons = {}   # {comp_name: comparison_dict}
        self.current_summary = {}       # summary dict
        self.current_ai_text = ""
        self.suggested_repairs = []
        
        # Engine references (lazy-loaded)
        self._history = None
        self._aggregator = None
        self._exporter = None
        self._degradation = None
        
    @property
    def history(self):
        if self._history is None:
            from engine.history import BenchmarkHistory
            self._history = BenchmarkHistory()
        return self._history
    
    @property
    def aggregator(self):
        if self._aggregator is None:
            from engine.scorer import SystemScoreAggregator
            self._aggregator = SystemScoreAggregator()
        return self._aggregator
    
    @property
    def exporter(self):
        if self._exporter is None:
            from engine.report_exporter import ReportExporter
            self._exporter = ReportExporter()
        return self._exporter
    
    @property
    def degradation(self):
        if self._degradation is None:
            from engine.ai_factory import AIFactory
            from engine.degradation import DegradationAnalyzer
            provider = AIFactory.get_provider(config.AI_PROVIDER, config.GEMINI_API_KEY)
            self._degradation = DegradationAnalyzer(provider)
        return self._degradation
    
    def add_run(self, full_results: dict):
        """Process and store a completed benchmark run, then notify listeners."""
        self.current_results = full_results.get("results", {})
        self.current_comparisons = full_results.get("comparisons", {})
        self.current_summary = full_results.get("summary", {})
        self.new_run_completed.emit(full_results)
    
    def get_overall_score(self) -> dict:
        """Compute aggregated overall score from current results."""
        if not self.current_results:
            return {"overall_score": 0, "overall_grade": "?", "overall_tier": "No Data"}
        scores = {k: v.get("overall_score", 0) for k, v in self.current_results.items()}
        return self.aggregator.compute_overall(scores)
    
    def get_grouped_results(self) -> dict:
        """
        Group 10 components into 5 parent cards with extended sub-metrics.
        Returns: { "CPU": { "primary": {...}, "extended": {...} }, ... }
        """
        groups = {}
        for comp, result in self.current_results.items():
            if result.get("overall_score", 0) <= 0:
                continue
                
            if comp.endswith("_Extended"):
                parent = comp.replace("_Extended", "")
                if parent not in groups:
                    groups[parent] = {"primary": None, "extended": None}
                groups[parent]["extended"] = {
                    "name": comp,
                    "score": result.get("overall_score", 0),
                    "grade": result.get("grade", "?"),
                    "tier": result.get("tier", "Unknown"),
                    "standing": result.get("standing", {}),
                    "tests": result.get("tests", []),
                    "label": self._get_extended_label(comp),
                }
            else:
                if comp not in groups:
                    groups[comp] = {"primary": None, "extended": None}
                groups[comp]["primary"] = {
                    "name": comp,
                    "score": result.get("overall_score", 0),
                    "grade": result.get("grade", "?"),
                    "tier": result.get("tier", "Unknown"),
                    "standing": result.get("standing", {}),
                    "tests": result.get("tests", []),
                }
        return groups
    
    def _get_extended_label(self, comp_name: str) -> str:
        """Get a human-readable label for extended benchmarks."""
        labels = {
            "CPU_Extended": "Multi-thread sustained",
            "GPU_Extended": "Extended render pipeline",
            "RAM_Extended": "Memory bandwidth sustained",
            "SSD_Extended": "Sequential + random mixed",
        }
        return labels.get(comp_name, "Extended tests")
    
    def get_history_entries(self, component_filter=None, limit=20) -> list:
        """Fetch history entries from SQLite."""
        comps = self.history.get_all_components()
        if not comps:
            return []
        
        if component_filter and component_filter != "all":
            comps = [c for c in comps if c.lower().startswith(component_filter.lower())]
        
        entries = []
        for comp in comps:
            trend = self.history.get_trend_data(comp, n_runs=limit)
            if not trend.get("insufficient_data"):
                entries.append({"component": comp, **trend})
        
        self.history_loaded.emit(entries)
        return entries
        
    def get_recent_runs(self, component_filter=None, limit=20) -> list:
        return self.history.get_recent_runs(component_filter, limit)
    
    def get_compare_data(self, comp: str) -> dict:
        """Get comparison data for a specific component."""
        return self.current_comparisons.get(comp, {})
    
    def set_baseline(self, comp: str, run_id: int):
        """Set a specific run as baseline for a component."""
        self.history.set_baseline(comp, run_id)
        self.baseline_updated.emit(comp)
    
    def save_all_as_baseline(self):
        """Save all current results as baseline."""
        for comp, result in self.current_results.items():
            if result.get("overall_score", 0) > 0:
                run_id = self.history.save_run(result, notes="Manual baseline", auto_baseline=False)
                self.history.set_baseline(comp, run_id)
        self.baseline_updated.emit("System")
    
    def set_ai_analysis(self, text: str, repairs: list):
        """Store AI analysis text and suggested repairs, notify listeners."""
        self.current_ai_text = text
        self.suggested_repairs = repairs
        self.ai_analysis_ready.emit(text, repairs)
    
    def has_results(self) -> bool:
        return bool(self.current_results)
