import React, { useEffect, useState } from 'react';
import { Upload, Sparkles, AlertTriangle, MapPin, Layers } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { apiRequest, validateClientImageFile } from '../lib/api';
import {
  AerialAnalysisResult,
  ASSETS,
  AuthUser,
  HotspotItem,
  RegionStat,
} from '../types';
import { GoogleMapPanel, MapHotspotItem, MapMarkerItem } from './GoogleMapPanel';

interface SatelliteMonitoringViewProps {
  user: AuthUser;
}

interface MonitoringPayload {
  regions: RegionStat[];
  hotspots: HotspotItem[];
  reports: Array<{
    id: string;
    region_id: string;
    region_name: string;
    address: string;
    lat: number;
    lng: number;
    status: string;
    priority: string;
    estimated_qty_kg: number;
    actual_collected_kg: number | null;
    primary_waste_type: string;
  }>;
  centres: Array<{
    id: string;
    name: string;
    address: string;
    region_id: string;
    lat: number;
    lng: number;
  }>;
  aerialHistory: Array<{
    id: string;
    region_name: string | null;
    image_url: string;
    raw_summary: string;
    priority: string;
    is_demo_mode: number;
    created_at: string;
    zones: AerialAnalysisResult['suspectedZones'];
  }>;
}

export function SatelliteMonitoringView({ user }: SatelliteMonitoringViewProps) {
  const [data, setData] = useState<MonitoringPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRegionId, setSelectedRegionId] = useState<string>('all');
  const [showHotspots, setShowHotspots] = useState(true);
  const [showCleared, setShowCleared] = useState(true);
  const [showPending, setShowPending] = useState(true);

  // Aerial image upload & Gemini hotspot analysis
  const [aerialImageData, setAerialImageData] = useState<string>('');
  const [aerialPreview, setAerialPreview] = useState<string>('');
  const [analyzingAerial, setAnalyzingAerial] = useState(false);
  const [aerialResult, setAerialResult] = useState<AerialAnalysisResult | null>(null);
  const [aerialError, setAerialError] = useState<string | null>(null);

  const loadMonitoring = async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await apiRequest<MonitoringPayload>('/api/monitoring');
      setData(payload);
      if (payload.regions.length === 1) {
        setSelectedRegionId(payload.regions[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load regional satellite monitoring.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMonitoring();
  }, []);

  if (loading) {
    return <div className="p-8 text-sm text-[#4A5B52]">Loading authorized geographical monitoring layers...</div>;
  }
  if (error || !data) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-xl text-sm text-red-800">
        {error || 'Monitoring data unavailable.'}
      </div>
    );
  }

  const activeRegion =
    selectedRegionId === 'all'
      ? null
      : data.regions.find((r) => r.id === selectedRegionId) || data.regions[0];

  const mapCenter = activeRegion
    ? { lat: activeRegion.center_lat, lng: activeRegion.center_lng }
    : data.regions[0]
      ? { lat: data.regions[0].center_lat, lng: data.regions[0].center_lng }
      : { lat: 13.0358, lng: 77.641 };

  const visibleReports = data.reports.filter((rep) => {
    if (selectedRegionId !== 'all' && rep.region_id !== selectedRegionId) return false;
    if (rep.status === 'Cleared' && !showCleared) return false;
    if (rep.status !== 'Cleared' && rep.status !== 'Rejected' && !showPending) return false;
    return true;
  });

  const markers: MapMarkerItem[] = [
    ...visibleReports.map((rep) => ({
      id: rep.id,
      lat: rep.lat,
      lng: rep.lng,
      title: `${rep.id} — ${rep.primary_waste_type}`,
      subtitle: rep.address,
      kind: (rep.status === 'Cleared' ? 'cleared' : 'pending') as MapMarkerItem['kind'],
      status: rep.status,
      qtyLabel: rep.actual_collected_kg
        ? `${rep.actual_collected_kg} kg (Weighed)`
        : `Est. ${rep.estimated_qty_kg} kg`,
    })),
    ...data.centres
      .filter((c) => selectedRegionId === 'all' || c.region_id === selectedRegionId)
      .map((c) => ({
        id: c.id,
        lat: c.lat,
        lng: c.lng,
        title: c.name,
        subtitle: c.address,
        kind: 'centre' as const,
        status: 'Active DWCC Hub',
      })),
  ];

  const hotspots: MapHotspotItem[] = showHotspots
    ? data.hotspots
        .filter((h) => selectedRegionId === 'all' || h.region_id === selectedRegionId)
        .map((h) => ({
          id: h.id,
          lat: h.lat,
          lng: h.lng,
          title: h.title,
          severity: h.severity,
          sourceType: h.source_type,
          notes: h.notes,
        }))
    : [];

  const handleAerialFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationErr = validateClientImageFile(file);
    if (validationErr) {
      setAerialError(validationErr);
      e.target.value = '';
      return;
    }
    setAerialError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const resultStr = String(reader.result || '');
      setAerialImageData(resultStr);
      setAerialPreview(resultStr);
      setAerialResult(null);
      setAerialError(null);
    };
    reader.readAsDataURL(file);
  };

  const loadSampleAerialPhoto = async () => {
    setAerialPreview(ASSETS.aerialHotspot);
    setAerialError(null);
    setAerialResult(null);
    try {
      const resp = await fetch(ASSETS.aerialHotspot);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => setAerialImageData(String(reader.result || ''));
      reader.readAsDataURL(blob);
    } catch {
      setAerialImageData(ASSETS.aerialHotspot);
    }
  };

  const runAerialAnalysis = async (forceDemo = false) => {
    if (!aerialImageData) {
      setAerialError('Please upload an aerial/satellite photograph or load the demonstration survey image first.');
      return;
    }
    setAnalyzingAerial(true);
    setAerialError(null);
    try {
      const targetRegionId = activeRegion?.id || data.regions[0]?.id;
      const result = await apiRequest<AerialAnalysisResult>('/api/ai/analyze-aerial', {
        method: 'POST',
        body: { imageData: aerialImageData, regionId: targetRegionId, forceDemo },
      });
      setAerialResult(result);
      loadMonitoring();
    } catch (err: any) {
      setAerialError(err?.message || 'Aerial analysis failed.');
    } finally {
      setAnalyzingAerial(false);
    }
  };

  const displayedStats = activeRegion
    ? [activeRegion]
    : data.regions;

  const aggDetected = displayedStats.reduce((s, r) => s + r.detected_kg, 0);
  const aggCleared = displayedStats.reduce((s, r) => s + r.cleared_kg, 0);
  const aggPending = displayedStats.reduce((s, r) => s + r.pending_kg, 0);
  const aggReportedLoc = displayedStats.reduce((s, r) => s + r.reported_locations, 0);
  const aggClearedLoc = displayedStats.reduce((s, r) => s + r.cleared_locations, 0);
  const aggArea = Number(displayedStats.reduce((s, r) => s + r.affected_area_km2, 0).toFixed(1));

  return (
    <div className="space-y-6">
      {/* Header & Region Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-emerald-700">
            Authorized Access Only ({user.role === 'creator' ? 'Super Admin — All Regions' : 'Head — Assigned Service Regions'})
          </p>
          <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
            Satellite & Regional Pollution Monitoring
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg">
          {data.regions.length > 1 && (
            <button
              type="button"
              onClick={() => setSelectedRegionId('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedRegionId === 'all' ? 'bg-[#0B261C] text-white' : 'text-[#37473F] hover:text-[#0B261C]'
              }`}
            >
              All Authorized Areas
            </button>
          )}
          {data.regions.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setSelectedRegionId(r.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                selectedRegionId === r.id ? 'bg-[#0B261C] text-white' : 'text-[#37473F] hover:text-[#0B261C]'
              }`}
            >
              {r.name}
            </button>
          ))}
        </div>
      </div>

      {/* Honesty Notice */}
      <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p>
          <strong>Imagery & Data Notice:</strong> Satellite layers display archived licensed Google Maps imagery (not a live satellite feed). User-reported geotagged sites (solid pins) are strictly separated from AI-suspected aerial anomalies (dashed rings). Regional totals combine clearly labeled demonstration baseline data with live verified records.
        </p>
      </div>

      {/* KPI Strip for Selected Area */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Est. Waste Detected</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#0B261C] mt-1">
            {aggDetected.toLocaleString('en-IN')} kg
          </p>
          <p className="text-[11px] text-[#64786D] mt-0.5">Demo + Live</p>
        </div>
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Total Cleared</p>
          <p className="font-mono tabular-nums text-xl font-bold text-emerald-700 mt-1">
            {aggCleared.toLocaleString('en-IN')} kg
          </p>
          <p className="text-[11px] text-[#64786D] mt-0.5">
            {aggDetected > 0 ? `${Math.round((aggCleared / aggDetected) * 100)}% clearance` : '0%'}
          </p>
        </div>
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Total Pending</p>
          <p className="font-mono tabular-nums text-xl font-bold text-amber-700 mt-1">
            {aggPending.toLocaleString('en-IN')} kg
          </p>
          <p className="text-[11px] text-[#64786D] mt-0.5">Requires dispatch</p>
        </div>
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Reported Sites</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#0B261C] mt-1">{aggReportedLoc}</p>
          <p className="text-[11px] text-[#64786D] mt-0.5">{aggClearedLoc} cleared</p>
        </div>
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Est. Affected Area</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#0B261C] mt-1">{aggArea} km²</p>
          <p className="text-[11px] text-[#64786D] mt-0.5">Monitored footprint</p>
        </div>
        <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
          <p className="text-xs text-[#54685E]">Active DWCC Hubs</p>
          <p className="font-mono tabular-nums text-xl font-bold text-[#0B261C] mt-1">
            {data.centres.filter((c) => selectedRegionId === 'all' || c.region_id === selectedRegionId).length}
          </p>
          <p className="text-[11px] text-[#64786D] mt-0.5">Operational</p>
        </div>
      </div>

      {/* Layer Filter Bar + Interactive Satellite Map */}
      <div className="bg-white border border-[#DDE7E1] rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#2E3C35]">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showPending}
                onChange={(e) => setShowPending(e.target.checked)}
                className="accent-[#0B261C]"
              />
              <span>Pending Waste Markers (Red)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showCleared}
                onChange={(e) => setShowCleared(e.target.checked)}
                className="accent-[#0B261C]"
              />
              <span>Cleared Location Markers (Green)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={showHotspots}
                onChange={(e) => setShowHotspots(e.target.checked)}
                className="accent-[#0B261C]"
              />
              <span>Suspected Hotspot Overlays (Dashed Rings)</span>
            </label>
          </div>
          <span className="text-xs font-mono text-[#54685E] inline-flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-emerald-700" />
            {markers.length} pins · {hotspots.length} overlays
          </span>
        </div>

        <GoogleMapPanel
          center={mapCenter}
          zoom={selectedRegionId === 'all' ? 12 : 14}
          height="460px"
          markers={markers}
          hotspots={hotspots}
          allowSatelliteToggle={true}
          defaultSatellite={true}
        />
      </div>

      {/* Regional Historical Comparison & Aerial AI Hotspot Analyzer */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Regional Comparison Chart */}
        <div className="lg:col-span-6 bg-white border border-[#DDE7E1] rounded-xl p-6 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-emerald-700">Regional Breakdown · Demo Baseline + Live Records</p>
            <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5">
              Area-Wise Detected, Cleared & Pending Waste (kg)
            </h3>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.regions} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#37473F' }} />
                <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="detected_kg" name="Detected (kg)" fill="#0B261C" radius={[4, 4, 0, 0]} />
                <Bar dataKey="cleared_kg" name="Cleared (kg)" fill="#059669" radius={[4, 4, 0, 0]} />
                <Bar dataKey="pending_kg" name="Pending (kg)" fill="#D97706" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Aerial / Drone / Satellite Image AI Hotspot Analysis */}
        <div className="lg:col-span-6 bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">AI-Assisted Aerial Review</p>
              <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5">
                Aerial / Satellite Hotspot Image Analyzer
              </h3>
            </div>
            <Layers className="w-5 h-5 text-emerald-700 shrink-0" />
          </div>

          <p className="text-xs text-[#4A5B52] leading-relaxed">
            Upload a drone orthophoto or high-resolution aerial capture to highlight suspected open-plot dry plastic anomalies for ground verification.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 border border-[#CBD8D1] hover:border-[#0B261C] rounded-lg text-xs font-semibold text-[#141D19] cursor-pointer">
              <Upload className="w-4 h-4 text-emerald-700" />
              Upload Aerial Image
              <input type="file" accept="image/*" onChange={handleAerialFileChange} className="hidden" />
            </label>
            <button
              type="button"
              onClick={loadSampleAerialPhoto}
              className="px-3.5 py-2 bg-[#EDF3EF] hover:bg-[#DDE7E1] text-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer"
            >
              Load Bengaluru Demo Aerial Capture
            </button>
          </div>

          {aerialPreview && (
            <div className="rounded-lg overflow-hidden border border-[#DDE7E1] bg-[#0B261C]">
              <img
                src={aerialPreview}
                alt="Uploaded aerial survey image for hotspot review"
                referrerPolicy="no-referrer"
                className="w-full h-44 object-cover"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={analyzingAerial || !aerialImageData}
              onClick={() => runAerialAnalysis(false)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {analyzingAerial ? 'Analyzing with Gemini...' : 'Run Gemini Hotspot Scan'}
            </button>
            <button
              type="button"
              disabled={analyzingAerial || !aerialImageData}
              onClick={() => runAerialAnalysis(true)}
              className="px-3.5 py-2 border border-[#CBD8D1] hover:bg-[#F6F9F7] disabled:opacity-50 text-[#2E3C35] text-xs font-medium rounded-lg cursor-pointer"
            >
              Run Labeled Demo Scan
            </button>
          </div>

          {aerialError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{aerialError}</div>
          )}

          {aerialResult && (
            <div className="border-t border-[#EDF3EF] pt-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#0B261C]">
                  {aerialResult.isDemoMode ? 'Demo Aerial Scan Results' : 'Gemini Vision Aerial Scan Results'}
                </span>
                <span className="font-mono text-amber-700 font-semibold">
                  Suspected Risk: {aerialResult.overallRisk}
                </span>
              </div>
              <p className="text-xs text-[#37473F] leading-relaxed">{aerialResult.summary}</p>
              <div className="space-y-2">
                {aerialResult.suspectedZones.map((z, idx) => (
                  <div key={idx} className="bg-[#F6F9F7] border border-[#DDE7E1] rounded-lg p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B261C]">{z.label}</span>
                      <span className="font-mono text-[#4A5B52]">
                        {z.severity} · ~{z.estimatedCoverageSqm} m² · {Math.round(z.confidence * 100)}% conf.
                      </span>
                    </div>
                    <p className="text-[#4A5B52] mt-1">{z.suspectedMaterials}</p>
                    <p className="text-emerald-800 mt-1">{z.recommendation}</p>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#64786D] italic">{aerialResult.disclaimer}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
