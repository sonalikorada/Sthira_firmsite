# Lunar Lander — Aerospace Engineering Project Website

A static, framework-free engineering website for the **Lunar Lander** student project built with **HTML5**, **CSS3**, **Vanilla JavaScript**, **Three.js** (`GLTFLoader` + `OrbitControls`), **Chart.js**, and **Lucide Icons**.

---

## Project Structure

```text
./
├── index.html            # Hero, Mission Overview, 3D Viewer, Conceptual Mission Sequence
├── mission.html          # Mission brief, challenges table, proposed prototype, outcomes
├── lander-design.html    # Schematics, editable TBD specs, landing gear, CAD preview & registry
├── simulation.html       # Educational 1D vertical descent simulator, telemetry & charts
├── technology.html       # Governing equations, numerical methods, WebGL & CAD documentation
├── about.html            # Problem statement, methodology, editable team roster, references
├── css/
│   ├── global.css        # Design tokens, typography, editorial primitives, tables, footer
│   ├── navbar.css        # Responsive header, scroll transition, active indicator, mobile menu
│   ├── home.css          # Hero, mission layout, sequence timeline, documentation index
│   ├── lander.css        # 3D viewer layout, toolbar, honest missing-model overlay, CAD list
│   ├── simulation.css    # 3-column simulator layout, controls, telemetry, charts, event log
│   └── responsive.css    # Breakpoints for laptop, tablet, and mobile viewports
├── js/
│   ├── main.js           # Lucide icon init, reduced-motion-safe scroll reveal, footer year
│   ├── navigation.js     # Solid-on-scroll navbar, active link detection, mobile drawer
│   ├── lander-viewer.js  # ES module Three.js GLTFLoader viewer & dynamic mesh inspector
│   ├── physics.js        # Pure 1D vertical descent physics (SI units, RK4, g = 1.62 m/s²)
│   ├── charts.js         # Chart.js Altitude-vs-Time and Velocity-vs-Time wrappers
│   └── simulation.js     # Simulation UI orchestration, HTML5 Canvas renderer & event log
├── assets/
│   ├── images/           # hero-lander.jpg, lunar-surface.jpg, lander-detail.jpg
│   ├── models/           # Place lunar-lander.glb (and optional .step / .stl) here
│   ├── icons/            # logo.svg
│   ├── diagrams/         # Precision engineering SVG schematics
│   └── fonts/            # Optional local font files (currently loaded via Google Fonts)
└── README.md
```

---

## Running Locally

Because `js/lander-viewer.js` uses ES modules and `GLTFLoader` performs `fetch()` requests, serve the folder over a local HTTP server instead of opening `index.html` with `file://`.

### Option A — Python 3
```bash
python -m http.server 8000
```
Then open `http://localhost:8000` in your browser.

### Option B — VS Code Live Server
Install the **Live Server** extension, right-click `index.html`, and select **Open with Live Server**.

### Option C — Node.js
```bash
npx serve .
```

---

## Adding Your 3D Lunar Lander Model

1. Export your spacecraft assembly in **glTF 2.0 Binary (`.glb`)** format with **+Y up** and descriptive mesh names (e.g., `Landing_Legs`, `Main_Body`, `Propulsion_System`, `Structural_Frame`, `Footpads`, `Payload_Compartment`, `Sensors`).
2. Save the file at:
   ```text
   assets/models/lunar-lander.glb
   ```
3. Reload `index.html` or `lander-design.html`. The viewer automatically scales the model to fit the reference grid, places the lowest vertices on `Y = 0`, and lists **only** the actual meshes present in the file.
4. While the file is absent, the viewer honestly displays a **Model Placeholder — Not Loaded** state and also lets you test any local `.glb` / `.gltf` file immediately via the **Preview Local GLB / GLTF** button.

---

## Editing Project Data & Placeholders

- **Specifications (`lander-design.html`)**: Search for `[TBD` to replace dimensions, mass, thrust, Isp, and materials with finalized CAD/analysis figures.
- **Team & Institution (`about.html`)**: Replace `[Member Name X]`, roles, affiliation, and `[Faculty Advisor Name]` with your actual team details.
- **Simulation Thresholds (`js/physics.js`)**: Adjust `TOUCHDOWN_THRESHOLDS.safeMaxSpeed` and `TOUCHDOWN_THRESHOLDS.cautionMaxSpeed` to match your landing gear's structural velocity limits.
- **CAD Downloads (`lander-design.html#cad-assets`)**: Add `.step` or `.stl` files to `assets/models/` and wire real `<a download>` links only after the files exist.

---

## Assumptions & External Dependencies

- **Physics Model**: Simplified 1D vertical descent with constant mass, zero atmospheric drag, and `g = 1.62 m/s²`. Intended strictly for education—not validated flight software.
- **Touchdown Thresholds**: Nominal (`≤ 2.0 m/s`), Caution (`2.0–4.0 m/s`), Critical (`> 4.0 m/s`) are explicitly labeled illustrative prototype limits.
- **CDN Libraries**: Google Fonts (`Space Grotesk`, `Inter`, `IBM Plex Mono`), Lucide Icons (`0.460.0`), Chart.js (`4.4.6`), and Three.js (`0.170.0`) are loaded via CDN; an internet connection is required unless you vendor them locally.
- **Missing Asset**: `assets/models/lunar-lander.glb` is not included in this repository yet, as no CAD file was supplied.
- **Optional Links**: A GitHub repository link is intentionally omitted from the footer until a real repository URL is provided.
