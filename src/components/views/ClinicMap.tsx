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
  /** Change this number to bring the map back to the person's position */
  recenterKey?: number;
}

// Street level: close enough to see the roads around you
const USER_ZOOM = 17;

const dot = (bg: string, size: number, ring = '#fff') =>
  L.divIcon({
    className: '',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:3px solid ${ring};box-shadow:0 0 0 6px rgba(37,99,235,.18),0 1px 4px rgba(0,0,0,.35)"></div>`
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

export const ClinicMap: React.FC<ClinicMapProps> = ({
  user,
  points,
  onPointClick,
  onPick,
  picked,
  className,
  recenterKey = 0
}) => {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userCircleRef = useRef<L.Circle | null>(null);
  const followRef = useRef(true); // keep the person in the middle until they move the map themselves
  const hadUserRef = useRef(false);
  const fittedRef = useRef<string>('');
  const [ready, setReady] = useState(0);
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
    map.on('dragstart', () => {
      followRef.current = false;
    });
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setTimeout(() => {
      map.invalidateSize();
      fittedRef.current = '';
      setReady((t) => t + 1);
    }, 250);
    return () => {
      map.remove();
      mapRef.current = null;
      userMarkerRef.current = null;
      userCircleRef.current = null;
      hadUserRef.current = false;
      fittedRef.current = '';
    };
  }, []);

  // Clinics (and the admin's placed pin)
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    points.forEach((p) => {
      const m = L.marker([p.lat, p.lng], { icon: clinicIcon(!!p.highlight) })
        .bindTooltip(p.label, { direction: 'top', offset: [0, -26] })
        .addTo(layer);
      if (onPointClick) m.on('click', () => onPointClick(p.id));
    });
    if (picked) {
      L.marker([picked.lat, picked.lng], { icon: clinicIcon(true) }).addTo(layer);
    }

    // Without a position, show the clinics (or the admin's pin)
    const key = `${picked ? `${picked.lat},${picked.lng}` : ''}|${points.length}`;
    if (key !== fittedRef.current && !hadUserRef.current) {
      fittedRef.current = key;
      if (picked) {
        map.setView([picked.lat, picked.lng], Math.max(map.getZoom(), 15), { animate: false });
      } else if (!user && points.length) {
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as L.LatLngExpression)).pad(0.2), {
          maxZoom: 14,
          animate: false
        });
      }
    }
  }, [points, picked, onPointClick, ready, user]);

  // The person's live position: moves smoothly as the phone reports new readings
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!user) {
      userMarkerRef.current?.remove();
      userCircleRef.current?.remove();
      userMarkerRef.current = null;
      userCircleRef.current = null;
      hadUserRef.current = false;
      return;
    }
    const at: L.LatLngExpression = [user.lat, user.lng];
    const radius = user.accuracy && user.accuracy < 3000 ? user.accuracy : 0;
    if (!userMarkerRef.current) {
      userCircleRef.current = L.circle(at, {
        radius,
        color: '#2563eb',
        weight: 1,
        fillColor: '#3b82f6',
        fillOpacity: 0.12,
        interactive: false
      }).addTo(map);
      userMarkerRef.current = L.marker(at, { icon: dot('#2563eb', 20), zIndexOffset: 1000 })
        .bindTooltip('You are here', { direction: 'top', offset: [0, -10] })
        .addTo(map);
    } else {
      userMarkerRef.current.setLatLng(at);
      userCircleRef.current?.setLatLng(at).setRadius(radius);
    }

    if (picked) return; // the admin is placing a clinic: don't move the map
    if (!hadUserRef.current) {
      hadUserRef.current = true;
      followRef.current = true;
      map.setView(at, USER_ZOOM, { animate: false });
    } else if (followRef.current) {
      map.panTo(at, { animate: true, duration: 0.5 });
    }
  }, [user, picked, ready]);

  // "Show my location" button: zoom back in on the person and follow them again
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !recenterKey) return;
    followRef.current = true;
    if (user) map.setView([user.lat, user.lng], Math.max(map.getZoom(), USER_ZOOM), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterKey]);

  return <div ref={elRef} className={className || 'w-full h-64 rounded-2xl overflow-hidden border border-slate-200 z-0'} />;
};
