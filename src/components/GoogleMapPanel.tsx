import { useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Layers, MapPin, Navigation } from 'lucide-react';

export interface MapMarkerItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  kind: 'pending' | 'assigned' | 'cleared' | 'centre' | 'driver' | 'selected' | 'user';
  status?: string;
  qtyLabel?: string;
}

export interface MapHotspotItem {
  id: string;
  lat: number;
  lng: number;
  title: string;
  severity: 'Low' | 'Medium' | 'High';
  sourceType: 'user_cluster' | 'ai_suspected_aerial' | 'demo_baseline';
  notes?: string | null;
}

interface RouteSpec {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  waypoints?: Array<{ lat: number; lng: number }>;
}

interface GoogleMapPanelProps {
  center: { lat: number; lng: number };
  zoom?: number;
  height?: string;
  markers?: MapMarkerItem[];
  hotspots?: MapHotspotItem[];
  allowSatelliteToggle?: boolean;
  defaultSatellite?: boolean;
  onMapClickPick?: (coords: { lat: number; lng: number }) => void;
  route?: RouteSpec | null;
  onRouteComputed?: (summary: { distanceKm: number; durationMin: number; source: 'routes_api' | 'direct_estimate' }) => void;
}

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const HAS_MAPS_KEY = Boolean(MAPS_API_KEY && MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY');

function CameraSync({ center, zoom }: { center: { lat: number; lng: number }; zoom: number }) {
  const map = useMap();
  const centerKey = `${center.lat.toFixed(5)},${center.lng.toFixed(5)}:${zoom}`;
  const lastKeyRef = useRef<string>('');

  useEffect(() => {
    if (!map || lastKeyRef.current === centerKey) return;
    lastKeyRef.current = centerKey;
    map.panTo({ lat: center.lat, lng: center.lng });
    map.setZoom(zoom);
  }, [map, centerKey, center.lat, center.lng, zoom]);

  return null;
}

interface GmpPolyline {
  setMap: (map: unknown) => void;
  getMap: () => unknown;
  setOptions: (opts: Record<string, unknown>) => void;
}

interface GmpRouteResult {
  createPolylines: () => GmpPolyline[];
  viewport?: unknown;
  distanceMeters?: number;
  durationMillis?: number;
}

function ModernRouteRenderer({
  route,
  onRouteComputed,
}: {
  route: RouteSpec | null;
  onRouteComputed?: GoogleMapPanelProps['onRouteComputed'];
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes') as unknown as {
    Route?: {
      computeRoutes: (req: Record<string, unknown>) => Promise<{ routes?: GmpRouteResult[] }>;
    };
  } | null;
  const polylinesRef = useRef<GmpPolyline[]>([]);
  const lastKeyRef = useRef<string | null>(null);
  const onRouteRef = useRef(onRouteComputed);

  useEffect(() => {
    onRouteRef.current = onRouteComputed;
  });

  const originKey = route ? `${route.origin.lat.toFixed(5)},${route.origin.lng.toFixed(5)}` : '';
  const destKey = route ? `${route.destination.lat.toFixed(5)},${route.destination.lng.toFixed(5)}` : '';
  const wpKey = route?.waypoints?.map((w) => `${w.lat.toFixed(5)},${w.lng.toFixed(5)}`).join('|') || '';

  useEffect(() => {
    if (!map || !route || !originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastKeyRef.current = null;
      return;
    }

    const requestKey = `${originKey}->${wpKey}->${destKey}`;
    if (lastKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;

    const drawDirectFallback = () => {
      if (cancelled) return;
      polylinesRef.current.forEach((p) => p.setMap(null));
      const gMaps = (window as unknown as { google?: { maps?: { Polyline?: new (opts: Record<string, unknown>) => GmpPolyline } } }).google?.maps;
      if (gMaps?.Polyline) {
        const pathPts = [
          { lat: route.origin.lat, lng: route.origin.lng },
          ...(route.waypoints || []),
          { lat: route.destination.lat, lng: route.destination.lng },
        ];
        const fallbackLine = new gMaps.Polyline({
          path: pathPts,
          geodesic: true,
          strokeColor: '#059669',
          strokeOpacity: 0.9,
          strokeWeight: 4,
        });
        fallbackLine.setMap(map);
        polylinesRef.current = [fallbackLine];
      }
      const dLat = (route.destination.lat - route.origin.lat) * 111;
      const dLng = (route.destination.lng - route.origin.lng) * 108;
      const distKm = Math.max(0.4, Number(Math.sqrt(dLat * dLat + dLng * dLng).toFixed(1)));
      onRouteRef.current?.({
        distanceKm: distKm,
        durationMin: Math.max(4, Math.round((distKm / 24) * 60)),
        source: 'direct_estimate',
      });
    };

    if (!routesLib?.Route) {
      drawDirectFallback();
      return;
    }

    lastKeyRef.current = requestKey;
    const request: Record<string, unknown> = {
      origin: { lat: route.origin.lat, lng: route.origin.lng },
      destination: { lat: route.destination.lat, lng: route.destination.lng },
      ...(route.waypoints && route.waypoints.length > 0
        ? { intermediates: route.waypoints.map((w) => ({ location: { lat: w.lat, lng: w.lng } })) }
        : {}),
      travelMode: 'DRIVING',
      fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
    };

    routesLib.Route.computeRoutes(request)
      .then(({ routes }) => {
        if (cancelled) return;
        polylinesRef.current.forEach((p) => p.setMap(null));
        polylinesRef.current = [];

        if (!routes || routes.length === 0) {
          drawDirectFallback();
          return;
        }
        const primary = routes[0];
        const lines = primary.createPolylines();
        lines.forEach((line) => {
          line.setOptions({ strokeColor: '#059669', strokeWeight: 5, strokeOpacity: 0.92 });
          line.setMap(map);
        });
        polylinesRef.current = lines;
        if (primary.viewport && typeof (map as unknown as { fitBounds?: (b: unknown) => void }).fitBounds === 'function') {
          (map as unknown as { fitBounds: (b: unknown) => void }).fitBounds(primary.viewport);
        }
        const distanceKm = Number(((primary.distanceMeters || 0) / 1000).toFixed(2));
        const durationMin = Math.max(1, Math.round((primary.durationMillis || 0) / 60000));
        onRouteRef.current?.({ distanceKm, durationMin, source: 'routes_api' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const msg = String(err || '');
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429') || msg.includes('OVER_QUERY_LIMIT')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        drawDirectFallback();
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, wpKey, route]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function pinStyle(kind: MapMarkerItem['kind']) {
  switch (kind) {
    case 'cleared':
      return { background: '#059669', borderColor: '#064E3B', glyphColor: '#FFFFFF' };
    case 'assigned':
      return { background: '#D97706', borderColor: '#78350F', glyphColor: '#FFFFFF' };
    case 'centre':
      return { background: '#0B261C', borderColor: '#10B981', glyphColor: '#A7F3D0' };
    case 'driver':
      return { background: '#0284C7', borderColor: '#0C4A6E', glyphColor: '#FFFFFF' };
    case 'user':
      return { background: '#2563EB', borderColor: '#1E3A8A', glyphColor: '#FFFFFF' };
    case 'selected':
      return { background: '#10B981', borderColor: '#064E3B', glyphColor: '#FFFFFF' };
    default:
      return { background: '#DC2626', borderColor: '#7F1D1D', glyphColor: '#FFFFFF' };
  }
}

export function GoogleMapPanel({
  center,
  zoom = 13,
  height = '420px',
  markers = [],
  hotspots = [],
  allowSatelliteToggle = true,
  defaultSatellite = false,
  onMapClickPick,
  route = null,
  onRouteComputed,
}: GoogleMapPanelProps) {
  const [mapType, setMapType] = useState<'roadmap' | 'hybrid'>(defaultSatellite ? 'hybrid' : 'roadmap');
  const [activeMarker, setActiveMarker] = useState<MapMarkerItem | null>(null);
  const [activeHotspot, setActiveHotspot] = useState<MapHotspotItem | null>(null);

  // Fallback interactive coordinate grid if user runs locally without VITE_GOOGLE_MAPS_API_KEY
  if (!HAS_MAPS_KEY) {
    return (
      <div
        className="relative rounded-xl border border-[#CBD8D1] bg-[#0B261C] text-white overflow-hidden flex flex-col justify-between p-5"
        style={{ height }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-emerald-300">Fallback Coordinate Map Mode</p>
            <p className="text-xs text-[#CBE0D6] mt-1">
              Add <code className="font-mono text-white">VITE_GOOGLE_MAPS_API_KEY</code> in your environment to enable Google Maps tiles and satellite basemaps.
            </p>
          </div>
          {onMapClickPick && (
            <button
              type="button"
              onClick={() =>
                onMapClickPick({
                  lat: Number((center.lat + (Math.random() - 0.5) * 0.01).toFixed(5)),
                  lng: Number((center.lng + (Math.random() - 0.5) * 0.01).toFixed(5)),
                })
              }
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 rounded-lg whitespace-nowrap cursor-pointer"
            >
              Drop Pin Near Center
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 overflow-y-auto my-3 max-h-[240px]">
          {markers.map((m) => (
            <div key={m.id} className="bg-white/10 border border-white/15 rounded-lg px-3 py-2 text-xs">
              <p className="font-semibold text-white truncate">{m.title}</p>
              <p className="font-mono text-[11px] text-emerald-300">
                {m.lat.toFixed(4)}, {m.lng.toFixed(4)} {m.status ? `· ${m.status}` : ''}
              </p>
            </div>
          ))}
        </div>

        <p className="text-[11px] font-mono text-[#9BB7A9]">
          Center: {center.lat.toFixed(4)}, {center.lng.toFixed(4)} · {markers.length} markers · {hotspots.length} hotspot overlays
        </p>
      </div>
    );
  }

  return (
    <div className="relative rounded-xl overflow-hidden border border-[#DDE7E1] bg-[#EDF3EF]" style={{ height }}>
      {/* Layer Switcher & Imagery Honesty Bar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {allowSatelliteToggle && (
          <div className="pointer-events-auto inline-flex items-center gap-1 p-1 bg-white/95 backdrop-blur border border-[#DDE7E1] rounded-lg shadow-xs">
            <button
              type="button"
              onClick={() => setMapType('roadmap')}
              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mapType === 'roadmap' ? 'bg-[#0B261C] text-white' : 'text-[#37473F] hover:text-[#0B261C]'
              }`}
            >
              Standard Map
            </button>
            <button
              type="button"
              onClick={() => setMapType('hybrid')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                mapType === 'hybrid' ? 'bg-[#0B261C] text-white' : 'text-[#37473F] hover:text-[#0B261C]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Satellite Layer
            </button>
          </div>
        )}

        {mapType === 'hybrid' && (
          <div className="pointer-events-auto bg-[#0B261C]/90 text-white px-3 py-1.5 rounded-lg text-[11px] backdrop-blur">
            Archived Google Maps satellite basemap (not a live real-time satellite feed)
          </div>
        )}
      </div>

      {onMapClickPick && (
        <div className="absolute bottom-3 left-3 z-10 bg-white/95 border border-[#DDE7E1] rounded-lg px-3 py-1.5 text-xs text-[#141D19] shadow-xs flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-emerald-700" />
          <span>Click anywhere on the map to place the waste report pin</span>
        </div>
      )}

      <APIProvider
        apiKey={MAPS_API_KEY}
        language="en"
        region="IN"
        libraries={['marker', 'routes']}
      >
        <GoogleMap
          defaultCenter={center}
          defaultZoom={zoom}
          mapId="DEMO_MAP_ID"
          mapTypeId={mapType}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          fullscreenControl={true}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
          onClick={(ev) => {
            if (onMapClickPick && ev.detail?.latLng) {
              onMapClickPick({
                lat: Number(ev.detail.latLng.lat.toFixed(6)),
                lng: Number(ev.detail.latLng.lng.toFixed(6)),
              });
            }
            setActiveMarker(null);
            setActiveHotspot(null);
          }}
        >
          <CameraSync center={center} zoom={zoom} />

          {route && <ModernRouteRenderer route={route} onRouteComputed={onRouteComputed} />}

          {/* Suspected Hotspot Overlays */}
          {hotspots.map((hs) => {
            const ringBg =
              hs.sourceType === 'ai_suspected_aerial'
                ? 'bg-amber-500/30 border-amber-600'
                : hs.severity === 'High'
                  ? 'bg-red-500/25 border-red-600'
                  : 'bg-orange-500/25 border-orange-600';
            return (
              <AdvancedMarker
                key={hs.id}
                position={{ lat: hs.lat, lng: hs.lng }}
                title={hs.title}
                onClick={() => {
                  setActiveMarker(null);
                  setActiveHotspot(hs);
                }}
              >
                <div
                  className={`w-12 h-12 rounded-full border-2 border-dashed flex items-center justify-center cursor-pointer ${ringBg}`}
                >
                  <span className="text-[10px] font-mono font-bold text-[#141D19] bg-white/90 px-1 rounded">
                    {hs.sourceType === 'ai_suspected_aerial' ? 'AI?' : 'HS'}
                  </span>
                </div>
              </AdvancedMarker>
            );
          })}

          {/* Waste Reports, Centres, Driver & Picked Markers */}
          {markers.map((m) => {
            const p = pinStyle(m.kind);
            return (
              <AdvancedMarker
                key={m.id}
                position={{ lat: m.lat, lng: m.lng }}
                title={m.title}
                onClick={() => {
                  setActiveHotspot(null);
                  setActiveMarker(m);
                }}
              >
                {m.kind === 'driver' ? (
                  <div className="w-8 h-8 rounded-full bg-sky-600 border-2 border-white shadow-md flex items-center justify-center text-white">
                    <Navigation className="w-4 h-4" />
                  </div>
                ) : m.kind === 'user' ? (
                  <div className="relative flex items-center justify-center">
                    <span className="w-7 h-7 rounded-full bg-blue-500/25 border border-blue-600/60 absolute animate-ping" />
                    <span className="w-4 h-4 rounded-full bg-blue-600 border-2 border-white shadow-md relative" />
                  </div>
                ) : (
                  <Pin
                    background={p.background}
                    borderColor={p.borderColor}
                    glyphColor={p.glyphColor}
                    scale={m.kind === 'centre' ? 1.15 : 1.0}
                  />
                )}
              </AdvancedMarker>
            );
          })}

          {activeMarker && (
            <InfoWindow
              position={{ lat: activeMarker.lat, lng: activeMarker.lng }}
              onCloseClick={() => setActiveMarker(null)}
            >
              <div className="p-1 max-w-[230px] text-[#141D19]">
                <p className="text-xs font-bold text-[#0B261C]">{activeMarker.title}</p>
                {activeMarker.subtitle && (
                  <p className="text-[11px] text-[#4A5B52] mt-0.5">{activeMarker.subtitle}</p>
                )}
                <div className="mt-1.5 text-[11px] font-mono text-[#37473F] flex flex-wrap gap-x-2">
                  {activeMarker.status && <span>{activeMarker.status}</span>}
                  {activeMarker.qtyLabel && <span>· {activeMarker.qtyLabel}</span>}
                </div>
              </div>
            </InfoWindow>
          )}

          {activeHotspot && (
            <InfoWindow
              position={{ lat: activeHotspot.lat, lng: activeHotspot.lng }}
              onCloseClick={() => setActiveHotspot(null)}
            >
              <div className="p-1 max-w-[250px] text-[#141D19]">
                <p className="text-[11px] font-mono text-amber-700 font-semibold">
                  {activeHotspot.sourceType === 'ai_suspected_aerial'
                    ? 'AI-Suspected Anomaly (Unverified)'
                    : activeHotspot.sourceType === 'user_cluster'
                      ? 'Citizen Report Cluster'
                      : 'Demo Baseline Zone'}
                </p>
                <p className="text-xs font-bold text-[#0B261C] mt-0.5">{activeHotspot.title}</p>
                {activeHotspot.notes && (
                  <p className="text-[11px] text-[#4A5B52] mt-1">{activeHotspot.notes}</p>
                )}
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </APIProvider>
    </div>
  );
}
