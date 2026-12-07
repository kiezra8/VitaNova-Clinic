import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  highlight?: boolean;
}

interface ClinicMapProps {
  user?: { lat: number; lng: number; accuracy?: number } | null;
  points: MapPoint[];
  onPointClick?: (id: string) => void;
  /** When set, tapping the map calls this (used by the admin to place a clinic) */
  onPick?: (lat: number, lng: number) => void;
  picked?: { lat: number; lng: number } | null;
  className?: string;
}

const dot = (bg: string, size: number, ring = '#fff') =>
  L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:3px solid ${ring};box-shadow:0 1px 4px rgba(0,0,0,.35)"></div>`
  });

const clinicIcon = (highlight: boolean) =>
  L.divIcon({
    className: '',
    iconSize: [30, 30],
    iconAnchor: [15, 28],
    html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:${
      highlight ? '#e11d48' : '#0d9488'
    };border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><span style="transform:rotate(45deg);color:#fff;font:700 15px system-ui">+</span></div>`
  });

export const ClinicMap: React.FC<ClinicMapProps> = ({ user, points, onPointClick, onPick, picked, className }) => {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const fittedRef = useRef<string>('');
  const [tick, setTick] = useState(0);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, { zoomControl: true, attributionControl: true }).setView([0.3476, 32.5825], 12);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap'
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => pickRef.current?.(e.latlng.lat, e.latlng.lng));
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setTimeout(() => {
      map.invalidateSize();
      fittedRef.current = ''; // fit again now that the map knows its real size
      setTick((t) => t + 1);
    }, 250);
    return () => {
      map.remove();
      mapRef.current = null;
      fittedRef.current = '';
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();

    const bounds: L.LatLngExpression[] = [];
    if (user) {
      if (user.accuracy && user.accuracy < 2000) {
        L.circle([user.lat, user.lng], {
          radius: user.accuracy,
          color: '#2563eb',
          weight: 1,
          fillColor: '#3b82f6',
          fillOpacity: 0.12
        }).addTo(layer);
      }
      L.marker([user.lat, user.lng], { icon: dot('#2563eb', 20), zIndexOffset: 1000 })
        .bindTooltip('You are here', { direction: 'top', offset: [0, -10] })
        .addTo(layer);
      bounds.push([user.lat, user.lng]);
    }
    points.forEach((p) => {
      const m = L.marker([p.lat, p.lng], { icon: clinicIcon(!!p.highlight) })
        .bindTooltip(p.label, { direction: 'top', offset: [0, -26] })
        .addTo(layer);
      if (onPointClick) m.on('click', () => onPointClick(p.id));
    });
    if (picked) {
      L.marker([picked.lat, picked.lng], { icon: clinicIcon(true) }).addTo(layer);
    }

    // Fit the view once per change of "who/what" is shown, not on every re-render
    const key = `${user ? `${user.lat.toFixed(3)},${user.lng.toFixed(3)}` : 'nouser'}|${points.length}|${picked ? 'p' : ''}`;
    if (key !== fittedRef.current) {
      fittedRef.current = key;
      if (picked) {
        map.setView([picked.lat, picked.lng], Math.max(map.getZoom(), 15), { animate: false });
      } else if (user) {
        // Show the closest clinic, plus any other highlighted ones within 15 km
        const dist = (p: MapPoint) => map.distance([user.lat, user.lng], [p.lat, p.lng]);
        const ranked = points.filter((p) => p.highlight).sort((a, b) => dist(a) - dist(b));
        const near = ranked
          .filter((p, i) => i === 0 || dist(p) < 15000)
          .map((p) => [p.lat, p.lng] as L.LatLngExpression);
        const b = L.latLngBounds([[user.lat, user.lng], ...near] as L.LatLngExpression[]);
        map.fitBounds(b.pad(0.25), { maxZoom: 15, animate: false });
      } else if (points.length) {
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as L.LatLngExpression)).pad(0.2), { maxZoom: 14, animate: false });
      }
    }
  }, [user, points, picked, onPointClick, tick]);

  return <div ref={elRef} className={className || 'w-full h-64 rounded-2xl overflow-hidden border border-slate-200 z-0'} />;
};
