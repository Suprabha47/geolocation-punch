'use client';

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Coordinates, OfficeSite, formatDistance } from '@/lib/geo';

export type MapTileStyle = 'osm' | 'light' | 'dark';

interface GeofenceMapProps {
  office: OfficeSite;
  employeeCoords: Coordinates | null;
  distanceMeters: number | null;
  isInside: boolean | null;
  tileStyle: MapTileStyle;
  fitTrigger: number;
}

const TILE_CONFIGS: Record<
  MapTileStyle,
  { url: string; attribution: string }
> = {
  osm: {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
  light: {
    url: 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
  dark: {
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
  },
};

function createOfficeIcon(): L.DivIcon {
  return L.divIcon({
    className: '',
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    html: `
      <div style="
        width:28px;height:28px;border-radius:6px;
        background:#131416;border:2px solid #ffffff;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 2px 6px rgba(0,0,0,0.28);
      ">
        <div style="width:8px;height:8px;border-radius:2px;background:#ffffff;"></div>
      </div>
    `,
  });
}

function createEmployeeIcon(isInside: boolean | null): L.DivIcon {
  const color =
    isInside === null ? '#1b6c80' : isInside ? '#1e7b4f' : '#c4242a';
  const halo =
    isInside === null
      ? 'rgba(27,108,128,0.22)'
      : isInside
      ? 'rgba(30,123,79,0.22)'
      : 'rgba(196,36,42,0.22)';

  return L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    html: `
      <div style="
        width:30px;height:30px;border-radius:999px;
        background:${halo};
        display:flex;align-items:center;justify-content:center;
      ">
        <div style="
          width:14px;height:14px;border-radius:999px;
          background:${color};border:2.5px solid #ffffff;
          box-shadow:0 1px 4px rgba(0,0,0,0.3);
        "></div>
      </div>
    `,
  });
}

export default function GeofenceMap({
  office,
  employeeCoords,
  distanceMeters,
  isInside,
  tileStyle,
  fitTrigger,
}: GeofenceMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const officeMarkerRef = useRef<L.Marker | null>(null);
  const employeeMarkerRef = useRef<L.Marker | null>(null);
  const lineRef = useRef<L.Polyline | null>(null);

  // Initialize Leaflet map once
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [office.lat, office.lng],
      zoom: 16,
      zoomControl: true,
    });

    const cfg = TILE_CONFIGS[tileStyle];
    const tileLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      circleRef.current = null;
      officeMarkerRef.current = null;
      employeeMarkerRef.current = null;
      lineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap tile layer when tileStyle changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIGS[tileStyle];
    tileLayerRef.current = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    }).addTo(map);
  }, [tileStyle]);

  // Update office pin, geofence circle, employee pin, and connector line
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const zoneColor =
      isInside === null ? '#1b6c80' : isInside ? '#1e7b4f' : '#c4242a';

    // Geofence circle
    if (circleRef.current) {
      circleRef.current.setLatLng([office.lat, office.lng]);
      circleRef.current.setRadius(office.radiusMeters);
      circleRef.current.setStyle({
        color: zoneColor,
        fillColor: zoneColor,
        fillOpacity: 0.12,
        weight: 2,
      });
    } else {
      circleRef.current = L.circle([office.lat, office.lng], {
        radius: office.radiusMeters,
        color: zoneColor,
        fillColor: zoneColor,
        fillOpacity: 0.12,
        weight: 2,
      }).addTo(map);
    }

    // Office marker
    const officePopup = `<strong>${office.name}</strong><br/>Geofence radius: ${office.radiusMeters} m`;
    if (officeMarkerRef.current) {
      officeMarkerRef.current.setLatLng([office.lat, office.lng]);
      officeMarkerRef.current.setPopupContent(officePopup);
    } else {
      officeMarkerRef.current = L.marker([office.lat, office.lng], {
        icon: createOfficeIcon(),
      })
        .bindPopup(officePopup)
        .addTo(map);
    }

    // Employee marker + connector line
    if (employeeCoords) {
      const distText =
        distanceMeters !== null ? formatDistance(distanceMeters) : 'Calculating';
      const empPopup = `<strong>Employee GPS</strong><br/>Distance to site: ${distText}`;

      if (employeeMarkerRef.current) {
        employeeMarkerRef.current.setLatLng([
          employeeCoords.lat,
          employeeCoords.lng,
        ]);
        employeeMarkerRef.current.setIcon(createEmployeeIcon(isInside));
        employeeMarkerRef.current.setPopupContent(empPopup);
      } else {
        employeeMarkerRef.current = L.marker(
          [employeeCoords.lat, employeeCoords.lng],
          { icon: createEmployeeIcon(isInside) }
        )
          .bindPopup(empPopup)
          .addTo(map);
      }

      const linePoints: L.LatLngExpression[] = [
        [office.lat, office.lng],
        [employeeCoords.lat, employeeCoords.lng],
      ];

      if (lineRef.current) {
        lineRef.current.setLatLngs(linePoints);
        lineRef.current.setStyle({
          color: zoneColor,
        });
      } else {
        lineRef.current = L.polyline(linePoints, {
          color: zoneColor,
          weight: 2,
          dashArray: '5 5',
          opacity: 0.8,
        }).addTo(map);
      }
    } else {
      if (employeeMarkerRef.current) {
        map.removeLayer(employeeMarkerRef.current);
        employeeMarkerRef.current = null;
      }
      if (lineRef.current) {
        map.removeLayer(lineRef.current);
        lineRef.current = null;
      }
    }
  }, [office, employeeCoords, distanceMeters, isInside]);

  // Fit bounds when office, employee coords, or manual fitTrigger changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (employeeCoords && circleRef.current) {
      const bounds = circleRef.current.getBounds();
      bounds.extend([employeeCoords.lat, employeeCoords.lng]);
      map.fitBounds(bounds, { padding: [44, 44], maxZoom: 17 });
    } else if (circleRef.current) {
      map.fitBounds(circleRef.current.getBounds(), {
        padding: [44, 44],
        maxZoom: 16,
      });
    } else {
      map.setView([office.lat, office.lng], 16);
    }
  }, [
    office.lat,
    office.lng,
    office.radiusMeters,
    employeeCoords?.lat,
    employeeCoords?.lng,
    fitTrigger,
  ]);

  return (
    <div
      ref={containerRef}
      className="map-stage"
      aria-label="Interactive geofence attendance map"
    />
  );
}
