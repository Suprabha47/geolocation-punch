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

## How Geolocation Works

Perimeter relies on the browser's built-in **W3C Geolocation API** (`navigator.geolocation`), combined with client-side math and free reverse geocoding:

1. **Where the Coordinates Come From:**
   - **On a phone (iOS / Android):** Uses the device's **GPS chip** plus Wi-Fi/cellular assistance—typically accurate within **5–30 meters**.
   - **On a laptop or desktop:** Most laptops do not have a GPS chip, so the OS location service estimates coordinates using **nearby Wi-Fi access points (BSSIDs)** and **IP/hotspot routing**. Accuracy is typically **50–2,000+ meters** (`± accuracy` is displayed right next to `Detected location` in the app), and coordinates can shift if you switch Wi-Fi or mobile hotspots.
2. **One-Shot vs. Live Tracking:**
   - Clicking **Locate Me** or **Check In / Check Out** calls `navigator.geolocation.getCurrentPosition({ enableHighAccuracy: true })` for a fresh coordinate snapshot.
   - Toggling **Live GPS** in the top bar starts `navigator.geolocation.watchPosition()`, updating the map pin, distance, and status automatically as the device moves.
3. **Geofence Distance Check (Haversine Formula):**
   - `haversineDistanceMeters()` in `src/lib/geo.ts` calculates the exact surface distance in meters between the employee's `[lat, lng]` and the office `[lat, lng]` using Earth's mean radius (`6,371,000 m`).
   - If `distanceMeters <= office.radiusMeters`, the punch is **Approved**; otherwise it is **Blocked**.
   - Changing the **Geofence radius** dropdown or dragging the **Live geofence radius** slider (`50 m – 2,000 m`) updates the circle on the map and recalculates Inside/Outside status instantaneously.
4. **Street Address Lookup:**
   - The coordinates are sent directly from your browser to BigDataCloud's free `reverse-geocode-client` endpoint to display a human-readable locality/city name.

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
