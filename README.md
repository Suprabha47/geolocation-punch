# Perimeter — Geofenced Employee Attendance & Check-In Tracker

A Next.js web application where employees can only **Check In** or **Check Out** when they are physically inside a defined office or client-site geofence radius (e.g., 200 meters). It plots live GPS coordinates on an interactive map, draws the geofence boundary, resolves coordinates into a readable street/locality address, logs every punch attempt with timestamp and distance status, and exports logs to CSV.

---

## What This App Does

1. **Live GPS Tracking (`navigator.geolocation`)**
   Reads the employee's current latitude and longitude directly from the browser (`Chrome`, `Edge`, `Safari`, mobile browsers) with high-accuracy mode enabled.
2. **Interactive Geofence Map (`Leaflet.js` + OpenStreetMap / CARTO)**
   Displays the office pin, draws the allowed perimeter radius using `L.circle()`, plots the employee's live GPS pin, and connects them with a dashed distance line. Includes **Street** (OpenStreetMap), **Light** (CARTO Positron), and **Dark** (CARTO Dark Matter) tile modes.
3. **Exact Distance Verification (Haversine Formula)**
   Computes the great-circle distance in meters between the employee's coordinates and the active site pin. Punches inside the radius are **Approved**; punches outside the radius are **Blocked** and still recorded in the audit log with exact distance.
4. **Free Reverse Geocoding (BigDataCloud)**
   Converts raw latitude/longitude into a readable street/locality/city name via BigDataCloud's free client-side endpoint—no API key or signup required.
5. **Local Attendance Audit Log & CSV Export**
   Persists all punches and active site settings in browser `localStorage` (`All`, `Approved`, and `Blocked` filters, search, and one-click `.csv` export).
6. **Built-In Live Demo Controls**
   - **Set Office Here**: Centers the geofence on your current desk GPS so you can immediately demonstrate an approved punch.
   - **Simulate Remote Location**: Moves the employee pin ~1,000 m outside the geofence so you can immediately demonstrate a blocked punch.

---

## 100% Free Stack (No Credit Card, No API Keys)

| Capability | Technology |
| --- | --- |
| Framework | Next.js 15 + React 19 + TypeScript |
| GPS Tracking | Native browser `navigator.geolocation` API |
| Interactive Map | Leaflet.js + OpenStreetMap / CARTO basemaps |
| Geofence Math | Haversine formula in TypeScript (`src/lib/geo.ts`) |
| Reverse Geocoding | BigDataCloud client-side reverse geocode API |
| Persistence & Export | Browser `localStorage` + RFC 4180 CSV download |

---

## Getting Started

### Prerequisites

- Node.js 20+ and npm

### Run Locally

```bash
npm install
npm run dev
```

Then open **http://localhost:3000** in your browser.

> **Important:** Browsers treat `http://localhost` as a secure context, so GPS works over HTTP on your machine. If you deploy the app to a remote server or access it from a phone over LAN IP, serve it over **HTTPS** so mobile browsers allow `navigator.geolocation`.

### Production Build

```bash
npm run build
npm run start
```

---

## How to Set Your Current Location as the Office

You can set the office geofence to your current physical location in two ways:

### Option 1: From the Main Screen (**Check-In & Map**)
1. In the **Punch Control Panel** on the right, scroll to **Demo controls** at the bottom.
2. Click **Set Office Here** and allow browser location access when prompted.
3. The office pin and geofence circle immediately move to your current GPS coordinates, your distance drops to `0 m`, and your status turns **Inside zone** (green).

### Option 2: From **Site & Geofence** (Sidebar)
1. Click **Site & Geofence** in the left sidebar.
2. Click the teal **Set Office to My Current GPS** button to fill **Latitude** and **Longitude** with your real GPS coordinates automatically.
3. Optionally edit the **Site name** (e.g., `"Main Office"`) or **Allowed geofence radius (meters)** (e.g., `200`), then click **Save Site Geofence**.
4. Switch back to **Check-In & Map** in the sidebar to see the map centered on your new office boundary.

---

## How to Demo Approved vs. Blocked Check-Ins

1. **Test an Approved Check-In:**
   - Click **Set Office Here** (or **Set Office to My Current GPS**).
   - Enter an employee name and click **Check In**.
   - Result: Green **Approved** banner + new `Approved` row in the **Attendance Log**.
2. **Test a Blocked Check-In:**
   - Click **Simulate Remote Location** under **Demo controls**.
   - The map places the employee pin `~1.00 km` outside the geofence circle and shows **Outside zone**.
   - Click **Check In**.
   - Result: Red **Blocked** banner + new `Blocked` row logged with the exact distance (`~1.00 km`) and remote street address.
3. **Return to Live GPS:**
   - Click **Use Live GPS** to resume reading real browser coordinates.
4. **Export Report:**
   - Click **Export CSV** in the top-right header or **Attendance Log** view to download `perimeter-attendance-YYYY-MM-DD.csv`.

---

## Project Structure

```text
src/
├── app/
│   ├── globals.css          # Framed-sheet design tokens and responsive layout styles
│   ├── layout.tsx           # Root HTML layout & IBM Plex Sans / Mono font links
│   └── page.tsx             # Entry page rendering PerimeterApp
├── components/
│   ├── GeofenceMap.tsx      # Client-only Leaflet map, L.circle() geofence, pins & tiles
│   └── PerimeterApp.tsx     # Main dashboard, check-in panel, audit log & site settings
└── lib/
    ├── attendance.ts        # Attendance types, localStorage keys, seed data & CSV export
    └── geo.ts               # Haversine formula, remote offset helper & BigDataCloud geocoder
```
