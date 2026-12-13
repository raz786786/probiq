# Product Overview
**Name:** Probiq (*"Know what's inside"*)
**Description:** A comprehensive, cross-platform (Windows, Linux, macOS) Rust + Tauri v2 hardware diagnostic, 56-test pre-purchase inspection lab, benchmarking, and system maintenance desktop suite with cost-ordered fix guides, PKR/USD repair price estimates, stress testing, and AI troubleshooting.

# Brand & Aesthetic Vision
**Current State:** Implemented with Rust (Tauri v2) + React 19 + TypeScript + Tailwind CSS v4 with persistent Dark and Light themes using semantic CSS tokens.
**Target Vision:** We want to modernize this application to look like a premium, state-of-the-art system utility (comparable to Razer Cortex, NZXT CAM, or advanced macOS performance monitors). The UI must feel incredibly fast, responsive, and trustworthy.
**Vibe:** Professional, Sleek, Futuristic, Technical but Accessible.

# Target Audience
PC enthusiasts, gamers, IT technicians, and power users who need deep visibility into their system's health, performance, and maintenance without relying on dozens of fragmented legacy tools.

# Color Palette (Semantic Tokens Needed)
We require a cohesive, modernized color system that supports both True Dark and Clean Light modes:
- **Backgrounds:** Main application background, elevated surfaces (cards/panels), and deeper sidebar backgrounds.
- **Borders:** Subtle borders for defining cards without making them look boxy.
- **Primary Accent:** A bold, trustworthy color (currently blue) for active states, primary buttons, and progress bars.
- **Status Colors:** Success (Green), Warning (Yellow), Danger (Red), Info (Cyan/Blue) for badges, health grades, and hardware temperature alerts.
- **Typography:** High-contrast primary text and muted secondary text for data density.

# Typography
We want to move away from default system fonts. We are targeting a modern, clean sans-serif like **Inter**, **Roboto**, or **Outfit**. 
We need a structured scaling system:
- **Hero/Display:** For the main Health Score (e.g., 32px-48px).
- **Titles/Headers:** For tab titles and card headers (e.g., 16px-20px).
- **Body:** For standard lists and descriptions (e.g., 13px-14px).
- **Muted/Small:** For metadata, timestamps, and secondary labels (e.g., 11px-12px).

# Key Screens & Layouts

## 1. Sidebar Navigation
A persistent left-hand sidebar containing navigation to all modules. Needs active-state indicators and smooth hover effects.

## 2. Dashboard Tab
The overview screen showing high-level system specs (CPU, GPU, RAM, Storage, Motherboard). Includes circular progress rings and interactive hardware summary cards.

## 3. Diagnostics Tab
Features a top summary card with badge counts for Critical/Warning issues, and sub-tabs for:
- **Scan Results:** Detailed list of detected system anomalies.
- **Quick Tools:** A grid of common one-click fixes (Flush DNS, SFC Scan).
- **Advanced Tools:** List of deep analysis tools (Minidump parser, Registry scanner).

## 4. Benchmark Tab
Allows users to run rigorous tests on CPU, GPU, RAM, and Storage. Contains sub-tabs for:
- **Run:** Start benchmark execution with progress bars.
- **Results:** Display grades (S, A, B, C, D, F) for each component.
- **Compare:** View current vs. previous benchmark metrics.
- **History:** A historical table of past runs.
- **AI Analysis:** Hardware degradation and bottleneck reports.
- **Stress Test:** Real-time line charts mapping CPU/RAM usage over time.

## 5. Utilities Tab
A massive hub of 177+ tools. Layout features a top search bar, a horizontally scrolling row of 21 Category Pills (e.g., Network, Privacy, Drivers), and a responsive masonry/grid of individual utility cards containing an icon, title, description, and "Run" button.

## 6. Network Suite
Contains tools for live network monitoring. Sub-tabs include Live Stats (data transfer rates), Ping Graph (real-time latency plotting), Port Scanner, and Speed Test.

## 7. AI Chat
An embedded chatbot interface allowing users to converse with various AI models (Gemini, Nova, Groq). Needs distinct user vs. AI message bubbles, a model-selection dropdown, and markdown rendering support for code/logs.

## 8. Health Score
A detailed breakdown of why the system received its specific health rating (0-100), featuring a breakdown of Deductions (penalties) and Commendations (bonuses) in a clean list format.

## 9. Settings
Configuration page featuring modern, iOS-style toggle switches, theme selectors (Dark/Light radio buttons), and API key input fields.

# Design Requirements
- **High Information Density:** The app displays a lot of technical data. The design must use whitespace, typography, and subtle card borders to organize information without overwhelming the user.
- **Micro-interactions:** Hover states on buttons, cards, and sidebar items must feel tactile.
- **Consistency:** Padding, border-radii, and shadow depths must be mathematically consistent across all tabs.
