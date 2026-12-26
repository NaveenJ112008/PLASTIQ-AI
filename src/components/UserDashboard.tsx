import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  MapPin,
  Sparkles,
  CheckCircle2,
  Crosshair,
  AlertCircle,
  Navigation,
  Radio,
  Square,
  Truck,
  Phone,
  Clock,
  ShieldCheck,
} from 'lucide-react';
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
import {
  apiRequest,
  formatExactTimestamp,
  formatShortDate,
  priorityColorClass,
  statusColorClass,
  validateClientImageFile,
} from '../lib/api';
import {
  AnalyticsPayload,
  ASSETS,
  AuthUser,
  NotificationItem,
  PublicCentre,
  RegionStat,
  REPORT_STATUS_FLOW,
  WasteAnalysisResult,
  WasteReport,
} from '../types';
import { GoogleMapPanel, MapMarkerItem } from './GoogleMapPanel';
import { NotificationsView } from './NotificationsView';

interface UserDashboardProps {
  user: AuthUser;
  activeTab: string;
  regions: RegionStat[];
  centres: PublicCentre[];
  notifications: NotificationItem[];
  onRefreshGlobal: () => void;
  onMarkAllRead: () => void;
  onSwitchTab: (tab: string) => void;
  realtimeTick?: number;
}

export function UserDashboard({
  user,
  activeTab,
  regions,
  centres,
  notifications,
  onRefreshGlobal,
  onMarkAllRead,
  onSwitchTab,
  realtimeTick = 0,
}: UserDashboardProps) {
  const [reports, setReports] = useState<WasteReport[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [selectedReport, setSelectedReport] = useState<WasteReport | null>(null);

  // Route Map state
  const [routeReportId, setRouteReportId] = useState<string>('');
  const [routeSummary, setRouteSummary] = useState<{
    distanceKm: number;
    durationMin: number;
    source: 'routes_api' | 'direct_estimate';
  } | null>(null);

  // Share Live Location state
  const [userLiveCoords, setUserLiveCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [userLiveAccuracy, setUserLiveAccuracy] = useState<number | null>(null);
  const [userLiveAt, setUserLiveAt] = useState<string | null>(null);
  const [userLiveSharing, setUserLiveSharing] = useState(false);
  const [userLiveMode, setUserLiveMode] = useState<'gps' | 'manual' | null>(null);
  const [userLiveMessage, setUserLiveMessage] = useState<string | null>(null);
  const [userLiveError, setUserLiveError] = useState<string | null>(null);
  const [manualLatInput, setManualLatInput] = useState('13.0448');
  const [manualLngInput, setManualLngInput] = useState('77.6382');
  const [manualLabelInput, setManualLabelInput] = useState('');
  const watchUserIdRef = useRef<number | null>(null);

  // New Report Form State
  const userRegion = regions.find((r) => r.id === user.region_id) || regions[0];
  const [regionId, setRegionId] = useState(userRegion?.id || 'reg-hennur');
  const [address, setAddress] = useState('Near Hennur Cross Main Road, Bengaluru');
  const [lat, setLat] = useState(userRegion?.center_lat || 13.0448);
  const [lng, setLng] = useState(userRegion?.center_lng || 77.6382);
  const [locationSource, setLocationSource] = useState<'gps' | 'gps_live' | 'manual_map' | 'manual'>('manual');
  const [locationAccuracyM, setLocationAccuracyM] = useState<number | null>(null);
  const [locationCapturedAt, setLocationCapturedAt] = useState<string | null>(null);
  const [shareWhileReporting, setShareWhileReporting] = useState(false);
  const [description, setDescription] = useState('');
  const [pileDimensions, setPileDimensions] = useState('120x80x40');
  const [sensitivity, setSensitivity] = useState('Residential');
  const [imageData, setImageData] = useState<string>('');
  const [imagePreview, setImagePreview] = useState<string>('');
  const [gpsStatus, setGpsStatus] = useState<string>('');

  // Camera capture state
  const [cameraOpen, setCameraOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // AI analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<WasteAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState<{ id: string; priority: string } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string>(
    `rep-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );

  const loadUserData = async () => {
    try {
      const [repRes, anRes] = await Promise.all([
        apiRequest<{ reports: WasteReport[] }>('/api/reports'),
        apiRequest<AnalyticsPayload>('/api/analytics'),
      ]);
      setReports(repRes.reports);
      setAnalytics(anRes);
      if (repRes.reports.length > 0 && !selectedReport) {
        setSelectedReport(repRes.reports[0]);
      } else if (selectedReport) {
        const refreshed = repRes.reports.find((r) => r.id === selectedReport.id);
        if (refreshed) setSelectedReport(refreshed);
      }
      if (repRes.reports.length > 0 && !routeReportId) {
        setRouteReportId(repRes.reports[0].id);
      }
    } catch {
      // handled gracefully
    }
  };

  useEffect(() => {
    loadUserData();
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [activeTab, realtimeTick]);

  useEffect(() => {
    return () => {
      if (watchUserIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchUserIdRef.current);
        watchUserIdRef.current = null;
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const startCamera = async () => {
    setFormError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 100);
    } catch {
      setFormError('Camera permission unavailable in this browser context. Please upload a photograph or use the sample photo button.');
    }
  };

  const captureFromCamera = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 800;
    canvas.height = videoRef.current.videoHeight || 600;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setImageData(dataUrl);
      setImagePreview(dataUrl);
      setAnalysis(null);
      setAnalysisError(null);
    }
    stopCamera();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationErr = validateClientImageFile(file);
    if (validationErr) {
      setFormError(validationErr);
      setAnalysisError(validationErr);
      e.target.value = '';
      return;
    }
    setFormError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      setImageData(result);
      setImagePreview(result);
      setAnalysis(null);
      setAnalysisError(null);
      idempotencyKeyRef.current = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    };
    reader.readAsDataURL(file);
  };

  const loadSampleWastePhoto = async () => {
    setImagePreview(ASSETS.sampleWaste);
    setAnalysis(null);
    setAnalysisError(null);
    try {
      const resp = await fetch(ASSETS.sampleWaste);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => setImageData(String(reader.result || ''));
      reader.readAsDataURL(blob);
    } catch {
      setImageData(ASSETS.sampleWaste);
    }
  };

  const pushUserLocation = async (
    latVal: number | null,
    lngVal: number | null,
    accuracyM: number | null,
    sharingEnabled: boolean,
    mode: 'gps' | 'manual' = 'gps'
  ) => {
    try {
      await apiRequest('/api/location/share', {
        method: 'POST',
        body: {
          lat: latVal,
          lng: lngVal,
          accuracy_m: accuracyM,
          sharing_enabled: sharingEnabled,
          tracking_mode: mode,
        },
      });
    } catch (err: any) {
      setUserLiveError(err?.message || 'Unable to sync location with server.');
    }
  };

  const shareCurrentLocationOnce = () => {
    setUserLiveError(null);
    setUserLiveMessage(null);
    if (!navigator.geolocation) {
      setUserLiveError('Geolocation is not supported by this browser. Use Manual Location Entry below.');
      return;
    }
    setUserLiveMessage('Requesting device GPS location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const nowIso = new Date().toISOString();
        setUserLiveCoords({ lat: nextLat, lng: nextLng });
        setUserLiveAccuracy(pos.coords.accuracy);
        setUserLiveAt(nowIso);
        setUserLiveMode('gps');
        setUserLiveSharing(false);
        setLat(nextLat);
        setLng(nextLng);
        setLocationSource('gps');
        setLocationAccuracyM(Math.round(pos.coords.accuracy));
        setLocationCapturedAt(nowIso);
        await pushUserLocation(nextLat, nextLng, pos.coords.accuracy, false, 'gps');
        setUserLiveMessage(`Current location shared once (±${Math.round(pos.coords.accuracy)}m accuracy).`);
      },
      () => {
        setUserLiveError('Location permission denied or unavailable. You can enter coordinates manually below.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const startLiveUserSharing = (syncToReportForm = false) => {
    setUserLiveError(null);
    if (!navigator.geolocation) {
      setUserLiveError('Geolocation is unavailable in this browser. Please enter your location manually.');
      return;
    }
    if (watchUserIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchUserIdRef.current);
    }
    setUserLiveMessage('Starting live location sharing...');
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const nowIso = new Date().toISOString();
        setUserLiveCoords({ lat: nextLat, lng: nextLng });
        setUserLiveAccuracy(pos.coords.accuracy);
        setUserLiveAt(nowIso);
        setUserLiveMode('gps');
        setUserLiveSharing(true);
        setUserLiveMessage(`Live location sharing active (±${Math.round(pos.coords.accuracy)}m). Visible only to authorized operations.`);
        if (syncToReportForm || shareWhileReporting) {
          setLat(nextLat);
          setLng(nextLng);
          setLocationSource('gps_live');
          setLocationAccuracyM(Math.round(pos.coords.accuracy));
          setLocationCapturedAt(nowIso);
          setGpsStatus(`Live GPS tracking active (±${Math.round(pos.coords.accuracy)}m)`);
        }
        void pushUserLocation(nextLat, nextLng, pos.coords.accuracy, true, 'gps');
      },
      () => {
        setUserLiveSharing(false);
        setUserLiveError('Unable to read live GPS. Check browser location permissions or use Manual Entry.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    watchUserIdRef.current = id;
  };

  const stopLiveUserSharing = async () => {
    if (watchUserIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchUserIdRef.current);
      watchUserIdRef.current = null;
    }
    setUserLiveSharing(false);
    setShareWhileReporting(false);
    await pushUserLocation(userLiveCoords?.lat ?? null, userLiveCoords?.lng ?? null, userLiveAccuracy, false, userLiveMode || 'gps');
    setUserLiveMessage('Live location sharing stopped.');
  };

  const applyManualLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserLiveError(null);
    const parsedLat = Number(manualLatInput);
    const parsedLng = Number(manualLngInput);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng) || Math.abs(parsedLat) > 90 || Math.abs(parsedLng) > 180) {
      setUserLiveError('Enter valid latitude (-90 to 90) and longitude (-180 to 180) values.');
      return;
    }
    const nowIso = new Date().toISOString();
    setUserLiveCoords({ lat: parsedLat, lng: parsedLng });
    setUserLiveAccuracy(null);
    setUserLiveAt(nowIso);
    setUserLiveMode('manual');
    setUserLiveSharing(false);
    setLat(parsedLat);
    setLng(parsedLng);
    setLocationSource('manual');
    setLocationAccuracyM(null);
    setLocationCapturedAt(nowIso);
    if (manualLabelInput.trim()) {
      setAddress(manualLabelInput.trim());
    }
    await pushUserLocation(parsedLat, parsedLng, null, false, 'manual');
    setUserLiveMessage('Manual location saved and synced to your waste report form.');
  };

  const detectGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus('Geolocation is not supported by your browser. Click the map to drop a pin manually.');
      return;
    }
    setGpsStatus('Requesting GPS permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        const nowIso = new Date().toISOString();
        setLat(nextLat);
        setLng(nextLng);
        setLocationSource('gps');
        setLocationAccuracyM(Math.round(pos.coords.accuracy));
        setLocationCapturedAt(nowIso);
        setUserLiveCoords({ lat: nextLat, lng: nextLng });
        setUserLiveAccuracy(pos.coords.accuracy);
        setUserLiveAt(nowIso);
        setUserLiveMode('gps');
        setGpsStatus(`GPS acquired (±${Math.round(pos.coords.accuracy)}m accuracy) — confirm pin below`);
      },
      () => {
        setGpsStatus('GPS permission denied or unavailable. Click anywhere on the map below to set your location manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const runAiAnalysis = async (forceDemo = false) => {
    if (!imageData) {
      setAnalysisError('Please capture or upload a waste photograph first.');
      return;
    }
    setAnalyzing(true);
    setAnalysisError(null);
    try {
      const result = await apiRequest<WasteAnalysisResult>('/api/ai/analyze-waste', {
        method: 'POST',
        body: {
          imageData,
          pileDimensionsCm: pileDimensions,
          locationSensitivity: sensitivity,
          forceDemo,
        },
      });
      setAnalysis(result);
    } catch (err: any) {
      setAnalysisError(err?.message || 'AI analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!imageData) {
      setFormError('Please capture or upload a waste photograph before submitting.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiRequest<{ id: string; priority: string }>('/api/reports', {
        method: 'POST',
        body: {
          region_id: regionId,
          address,
          lat,
          lng,
          description,
          pile_dimensions_cm: pileDimensions,
          before_image_data: imageData,
          location_sensitivity: sensitivity,
          location_source: locationSource,
          location_accuracy_m: locationAccuracyM,
          location_captured_at: locationCapturedAt || new Date().toISOString(),
          ai_analysis: analysis,
          idempotency_key: idempotencyKeyRef.current,
        },
      });
      idempotencyKeyRef.current = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      setSubmittedReceipt(res);
      setRouteReportId(res.id);
      setDescription('');
      setImageData('');
      setImagePreview('');
      setAnalysis(null);
      if (shareWhileReporting) {
        await stopLiveUserSharing();
      }
      await loadUserData();
      onRefreshGlobal();
    } catch (err: any) {
      setFormError(err?.message || 'Could not submit waste report.');
    } finally {
      setSubmitting(false);
    }
  };

  if (activeTab === 'notifications') {
    return <NotificationsView notifications={notifications} onMarkAllRead={onMarkAllRead} />;
  }

  return (
    <div className="space-y-6">
      {/* TAB: PUBLIC AREA OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">
                Public Citizen Portal · Your Area: {userRegion?.name || 'Bengaluru'}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
                Local Area Waste Transparency & My Impact
              </h1>
            </div>
            <button
              type="button"
              onClick={() => onSwitchTab('report')}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4" />
              Report Dry Waste Site
            </button>
          </div>

          {userRegion && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
                <p className="text-xs text-[#54685E]">{userRegion.name} Waste Reported</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">
                  {userRegion.detected_kg.toLocaleString('en-IN')} kg
                </p>
                <p className="text-[11px] text-[#64786D] mt-1">{userRegion.reported_locations} sites (Demo + Live)</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
                <p className="text-xs text-[#54685E]">{userRegion.name} Waste Cleared</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
                  {userRegion.cleared_kg.toLocaleString('en-IN')} kg
                </p>
                <p className="text-[11px] text-[#64786D] mt-1">{userRegion.cleared_locations} sites restored</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
                <p className="text-xs text-[#54685E]">Pending Collection</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">
                  {userRegion.pending_kg.toLocaleString('en-IN')} kg
                </p>
                <p className="text-[11px] text-[#64786D] mt-1">{userRegion.pending_locations} active sites</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
                <p className="text-xs text-[#54685E]">Your Submitted Reports</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">{reports.length}</p>
                <p className="text-[11px] text-[#64786D] mt-1">
                  {reports.filter((r) => r.status === 'Cleared').length} verified cleared
                </p>
              </div>
            </div>
          )}

          {analytics && (
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-6">
              <p className="text-xs font-mono text-emerald-700">Public Area Performance · Demo Baseline + Live</p>
              <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5 mb-4">
                Weekly Collection Progress in {userRegion?.name || 'Your Area'} (kg)
              </h3>
              <div className="h-[260px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={analytics.weeklyProgress} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                    <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#37473F' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="reportedKg" name="Reported (Est. kg)" fill="#0B261C" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="clearedKg" name="Cleared (kg)" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: SUBMIT NEW WASTE REPORT + AI DETECTION */}
      {activeTab === 'report' && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700">Steps 1–4 · Capture, Geotag, AI Estimate & Submit</p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C]">Submit a New Dry Waste Report</h2>
          </div>

          {submittedReceipt && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-emerald-950">
                    Waste Report Submitted — ID: <span className="font-mono">{submittedReceipt.id}</span>
                  </p>
                  <p className="text-xs text-emerald-900 mt-0.5">
                    Assigned Priority: {submittedReceipt.priority}. The responsible Collection Centre Head has been notified.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubmittedReceipt(null);
                  onSwitchTab('my-reports');
                }}
                className="px-4 py-2 bg-[#0B261C] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                Track Collection Status
              </button>
            </div>
          )}

          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{formError}</div>
          )}

          <form onSubmit={handleSubmitReport} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Photo + Gemini AI Panel */}
            <div className="lg:col-span-6 bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-[#0B261C]">
                1. Waste Photograph & Gemini AI Detection
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={cameraOpen ? stopCamera : startCamera}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {cameraOpen ? 'Close Camera' : 'Open Camera'}
                </button>
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD8D1] hover:border-[#0B261C] text-xs font-semibold text-[#141D19] rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-emerald-700" />
                  Upload Photo
                  <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={loadSampleWastePhoto}
                  className="px-3 py-2 bg-[#EDF3EF] hover:bg-[#DDE7E1] text-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Use Sample Bengaluru Photo
                </button>
              </div>

              {cameraOpen && (
                <div className="space-y-2">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    className="w-full h-56 object-cover rounded-lg bg-black border border-[#DDE7E1]"
                  />
                  <button
                    type="button"
                    onClick={captureFromCamera}
                    className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Capture Waste Photograph
                  </button>
                </div>
              )}

              {imagePreview && !cameraOpen && (
                <div className="rounded-lg overflow-hidden border border-[#DDE7E1] bg-[#0B261C]">
                  <img
                    src={imagePreview}
                    alt="Waste photograph preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-56 object-cover"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#54685E] mb-1">
                    Approx. Pile Dimensions (L×W×H cm, optional)
                  </label>
                  <input
                    value={pileDimensions}
                    onChange={(e) => setPileDimensions(e.target.value)}
                    placeholder="e.g., 120x80x40"
                    className="w-full px-3 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#54685E] mb-1">
                    Location Sensitivity
                  </label>
                  <select
                    value={sensitivity}
                    onChange={(e) => setSensitivity(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                  >
                    <option value="Residential">Residential Street</option>
                    <option value="School / Institutional Zone">School / Hospital Zone</option>
                    <option value="Waterbody Buffer Zone">Near Lake / Storm Drain</option>
                    <option value="Market / High-Footfall Zone">Market / Commercial Hub</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={analyzing || !imageData}
                  onClick={() => runAiAnalysis(false)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {analyzing ? 'Analyzing with Gemini...' : 'Analyze Waste with Gemini AI'}
                </button>
                <button
                  type="button"
                  disabled={analyzing || !imageData}
                  onClick={() => runAiAnalysis(true)}
                  className="px-3 py-2 border border-[#CBD8D1] hover:bg-[#F6F9F7] disabled:opacity-50 text-xs font-medium text-[#2E3C35] rounded-lg cursor-pointer"
                >
                  Run Labeled Demo Mode
                </button>
              </div>

              {analysisError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{analysisError}</span>
                </div>
              )}

              {analysis && (
                <div className="bg-[#F6F9F7] border border-[#DDE7E1] rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0B261C]">
                      {analysis.isDemoMode ? 'Demo Analysis Mode Result' : 'Gemini Vision Waste Analysis'}
                    </span>
                    <span className="font-mono text-emerald-800 font-semibold">
                      {Math.round(analysis.confidenceScore * 100)}% confidence
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-[#54685E]">Primary Waste Type</p>
                      <p className="font-semibold text-[#0B261C]">{analysis.primaryWasteType}</p>
                    </div>
                    <div>
                      <p className="text-[#54685E]">Plastic Category</p>
                      <p className="font-semibold text-[#0B261C]">{analysis.plasticCategory}</p>
                    </div>
                    <div>
                      <p className="text-[#54685E]">Estimated Quantity (Range)</p>
                      <p className="font-mono font-semibold text-amber-800">{analysis.estimatedQtyRange}</p>
                    </div>
                    <div>
                      <p className="text-[#54685E]">Visible Objects · Suggested Priority</p>
                      <p className="font-mono font-semibold text-[#0B261C]">
                        ~{analysis.visibleObjectCount} items ·{' '}
                        <span className={priorityColorClass(analysis.suggestedPriority)}>
                          {analysis.suggestedPriority}
                        </span>
                      </p>
                    </div>
                  </div>

                  {analysis.breakdown.length > 0 && (
                    <div className="pt-2 border-t border-[#DDE7E1] space-y-1 text-xs">
                      {analysis.breakdown.map((b, idx) => (
                        <div key={idx} className="flex items-center justify-between font-mono text-[11px]">
                          <span className="text-[#2E3C35]">{b.category}</span>
                          <span className="text-[#54685E]">
                            ~{b.count} items ({b.sharePct}%)
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-[11px] text-[#54685E] pt-2 border-t border-[#DDE7E1]">
                    <strong>Estimate Notice:</strong> {analysis.uncertaintyNote}
                  </p>
                </div>
              )}
            </div>

            {/* Right: GPS Location + Map Pin Picker + Submit */}
            <div className="lg:col-span-6 bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#0B261C]">
                  2. GPS Location & Report Details
                </h3>
                <button
                  type="button"
                  onClick={detectGps}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EDF3EF] hover:bg-[#DDE7E1] text-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Crosshair className="w-3.5 h-3.5 text-emerald-700" />
                  Use My GPS
                </button>
              </div>

              {gpsStatus && <p className="text-xs font-mono text-emerald-800">{gpsStatus}</p>}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2E3C35] mb-1">Bengaluru Region</label>
                  <select
                    value={regionId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setRegionId(nextId);
                      const found = regions.find((r) => r.id === nextId);
                      if (found) {
                        setLat(found.center_lat);
                        setLng(found.center_lng);
                      }
                    }}
                    className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                  >
                    {regions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2E3C35] mb-1">Coordinates (GPS / Map)</label>
                  <p className="px-3 py-2 text-xs font-mono bg-[#F6F9F7] border border-[#DDE7E1] rounded-lg text-[#0B261C]">
                    {lat.toFixed(5)}, {lng.toFixed(5)}
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2E3C35] mb-1">Landmark / Street Address</label>
                <input
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Enter nearest road, cross, or landmark"
                  className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2E3C35] mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe visible plastic waste or access details for the collection vehicle"
                  className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F6F9F7] border border-[#DDE7E1] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={shareWhileReporting}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShareWhileReporting(checked);
                    if (checked) {
                      startLiveUserSharing(true);
                    } else {
                      void stopLiveUserSharing();
                    }
                  }}
                  className="mt-0.5 accent-emerald-700"
                />
                <span>
                  <strong className="text-[#0B261C]">Share live GPS while submitting this report</strong>
                  <span className="block text-[11px] text-[#54685E]">
                    Optional. Automatically stops when submitted and is never visible to other citizens.
                  </span>
                </span>
              </label>

              <GoogleMapPanel
                center={{ lat, lng }}
                zoom={14}
                height="240px"
                allowSatelliteToggle={false}
                onMapClickPick={(coords) => {
                  setLat(coords.lat);
                  setLng(coords.lng);
                  setLocationSource('manual_map');
                  setLocationAccuracyM(null);
                  setLocationCapturedAt(new Date().toISOString());
                  setGpsStatus('Location pinned manually on map.');
                }}
                markers={[
                  {
                    id: 'picked-pin',
                    lat,
                    lng,
                    title: 'Selected Waste Report Location',
                    subtitle: address,
                    kind: 'selected',
                  },
                ]}
              />

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 px-4 bg-[#0B261C] hover:bg-[#11382A] disabled:opacity-50 text-white text-sm font-semibold rounded-lg cursor-pointer"
              >
                {submitting ? 'Generating Report ID...' : 'Submit Waste Complaint & Generate Report ID'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB: MY REPORTS & PROGRESS TRACKER */}
      {activeTab === 'my-reports' && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700">Live Collection Progress</p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C]">My Waste Reports ({reports.length})</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl divide-y divide-[#EDF3EF]">
              {reports.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#54685E]">
                  You have not submitted any reports yet.
                </div>
              ) : (
                reports.map((rep) => (
                  <button
                    key={rep.id}
                    type="button"
                    onClick={() => setSelectedReport(rep)}
                    className={`w-full text-left p-4 transition-colors cursor-pointer ${
                      selectedReport?.id === rep.id ? 'bg-emerald-50/70' : 'hover:bg-[#F6F9F7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-[#0B261C]">{rep.id}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            rep.is_demo_record
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          }`}
                        >
                          {rep.is_demo_record ? 'DEMO DATA' : 'LIVE'}
                        </span>
                      </div>
                      <span className={statusColorClass(rep.status)}>{rep.status}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#141D19] mt-1">{rep.primary_waste_type}</p>
                    <p className="text-xs text-[#54685E] truncate">{rep.address}</p>
                    <p className="text-[11px] font-mono text-[#64786D] mt-1.5">
                      {formatShortDate(rep.created_at)} · Est. {rep.estimated_qty_range || `${rep.estimated_qty_kg} kg`}
                    </p>
                    <p className="text-[11px] mt-1 text-[#2E3C35]">
                      {rep.driver_name ? (
                        <span className="text-sky-800 font-medium">
                          Driver: {rep.driver_name} ({rep.vehicle_reg || 'Assigned'})
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">Awaiting Driver Assignment</span>
                      )}
                    </p>
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-7">
              {selectedReport ? (
                <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EDF3EF]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-emerald-700">
                        <span>
                          Report ID: {selectedReport.id} · {selectedReport.region_name}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border ${
                            selectedReport.is_demo_record
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          }`}
                        >
                          {selectedReport.is_demo_record ? 'DEMO DATA' : 'LIVE'}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-[#0B261C] mt-1">
                        {selectedReport.primary_waste_type}
                      </h3>
                      <p className="text-xs text-[#4A5B52] mt-1 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        {selectedReport.address} ({selectedReport.lat.toFixed(5)}, {selectedReport.lng.toFixed(5)})
                      </p>
                      <p className="text-[11px] font-mono text-[#64786D] mt-1">
                        Submitted: {formatExactTimestamp(selectedReport.created_at)} · Est. Qty:{' '}
                        {selectedReport.estimated_qty_range || `${selectedReport.estimated_qty_kg} kg`}
                        {selectedReport.location_source ? ` · Source: ${selectedReport.location_source}` : ''}
                        {selectedReport.location_accuracy_m ? ` (±${Math.round(selectedReport.location_accuracy_m)}m)` : ''}
                      </p>
                    </div>
                    <div className="text-right space-y-1.5">
                      <span className={`text-sm block ${statusColorClass(selectedReport.status)}`}>
                        {selectedReport.status}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRouteReportId(selectedReport.id);
                          onSwitchTab('route-map');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#CBD8D1] hover:border-[#0B261C] rounded-md text-xs font-semibold text-[#0B261C] cursor-pointer"
                      >
                        <Navigation className="w-3 h-3 text-emerald-700" />
                        View Route Map
                      </button>
                    </div>
                  </div>

                  {/* Assigned DWCC & Driver Details */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="bg-[#F6F9F7] border border-[#DDE7E1] rounded-xl p-4 space-y-1">
                      <p className="font-mono text-[10px] uppercase tracking-wide text-[#54685E]">
                        Assigned Collection Centre
                      </p>
                      <p className="font-semibold text-[#0B261C]">
                        {selectedReport.centre_name || 'Pending Centre Routing'}
                      </p>
                      {selectedReport.centre_address && (
                        <p className="text-[11px] text-[#54685E]">{selectedReport.centre_address}</p>
                      )}
                      {selectedReport.actual_collected_kg && (
                        <p className="font-mono text-[11px] text-emerald-800 pt-1">
                          Actual Collected: {selectedReport.actual_collected_kg} kg
                        </p>
                      )}
                    </div>

                    {selectedReport.driver_name ? (
                      <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-mono text-[10px] uppercase tracking-wide text-sky-900 font-semibold">
                            Assigned Driver & Vehicle
                          </p>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-sky-200 text-sky-900">
                            {selectedReport.driver_live_sharing === 1 && selectedReport.tracking_mode === 'gps'
                              ? 'LIVE GPS'
                              : selectedReport.tracking_mode === 'simulated'
                                ? 'SIMULATED (DEMO)'
                                : 'LAST KNOWN'}
                          </span>
                        </div>
                        <p className="font-semibold text-[#0B261C] flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-sky-700" />
                          {selectedReport.driver_name}
                        </p>
                        <p className="text-[11px] text-[#2E3C35] font-mono">
                          Vehicle: {selectedReport.vehicle_reg || '—'}
                          {selectedReport.vehicle_type ? ` (${selectedReport.vehicle_type})` : ''}
                        </p>
                        {selectedReport.driver_phone && (
                          <p className="text-[11px] text-[#2E3C35] flex items-center gap-1">
                            <Phone className="w-3 h-3 text-sky-700" />
                            Authorized Contact: <span className="font-mono">{selectedReport.driver_phone}</span>
                          </p>
                        )}
                        <p className="text-[11px] text-[#4A5B52] flex items-center gap-1">
                          <Clock className="w-3 h-3 text-sky-700" />
                          Assigned: {formatExactTimestamp(selectedReport.assigned_at)}
                        </p>
                        {selectedReport.expected_collection_at && (
                          <p className="text-[11px] text-[#4A5B52]">
                            Expected Collection: {formatExactTimestamp(selectedReport.expected_collection_at)}
                          </p>
                        )}
                        {selectedReport.driver_lat !== null && selectedReport.driver_lat !== undefined && selectedReport.driver_lng !== null && selectedReport.driver_lng !== undefined ? (
                          <p className="text-[11px] font-mono text-sky-900 pt-1 border-t border-sky-200/80">
                            Last Driver Location: {selectedReport.driver_lat.toFixed(5)}, {selectedReport.driver_lng.toFixed(5)} ·{' '}
                            {formatExactTimestamp(selectedReport.driver_last_location_at)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#54685E] pt-1 border-t border-sky-200/80">
                            Driver GPS location not shared yet.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-col justify-center">
                        <p className="font-mono text-[10px] uppercase tracking-wide text-amber-800">
                          Dispatch Status
                        </p>
                        <p className="font-display text-base font-bold text-amber-950 mt-1">
                          Awaiting Driver Assignment
                        </p>
                        <p className="text-[11px] text-amber-900 mt-0.5">
                          Your assigned Collection Centre Head will assign a driver and vehicle soon. Details will appear here automatically.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* 9-step linear progress timeline */}
                  <div>
                    <p className="text-xs font-semibold text-[#2E3C35] mb-3">Collection Workflow Progress</p>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                      {REPORT_STATUS_FLOW.map((stage, idx) => {
                        const currentIdx = REPORT_STATUS_FLOW.indexOf(selectedReport.status);
                        const reached = currentIdx >= idx;
                        return (
                          <div
                            key={stage}
                            className={`p-2 rounded-lg border text-[11px] leading-tight ${
                              reached
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                                : 'bg-[#F6F9F7] border-[#E5EEE9] text-[#7B8E84]'
                            }`}
                          >
                            {idx + 1}. {stage}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Before & After Photos */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#2E3C35] mb-1.5">Your Submitted Photo</p>
                      <div className="h-44 rounded-lg overflow-hidden border border-[#DDE7E1]">
                        <img
                          src={selectedReport.before_image_url}
                          alt="Before cleaning"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#2E3C35] mb-1.5">After-Cleaning Verification Photo</p>
                      <div className="h-44 rounded-lg overflow-hidden border border-[#DDE7E1] bg-[#F6F9F7] flex items-center justify-center">
                        {selectedReport.after_image_url ? (
                          <img
                            src={selectedReport.after_image_url}
                            alt="After cleaning verification"
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs text-[#64786D] px-4 text-center">
                            After-cleaning photograph will appear here once collection completes
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-white border border-[#DDE7E1] rounded-xl p-10 text-center text-sm text-[#54685E]">
                  Select a report to view live collection status and before/after cleaning evidence.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: ROUTE MAP */}
      {activeTab === 'route-map' && (() => {
        const activeRouteReport = reports.find((r) => r.id === routeReportId) || reports[0] || null;
        const targetCentre = activeRouteReport
          ? centres.find((c) => c.id === activeRouteReport.centre_id) ||
            (activeRouteReport.centre_lat && activeRouteReport.centre_lng
              ? {
                  id: activeRouteReport.centre_id || 'centre',
                  name: activeRouteReport.centre_name || 'Assigned DWCC',
                  address: activeRouteReport.centre_address || '',
                  region_id: activeRouteReport.region_id,
                  service_region_ids: [],
                  lat: activeRouteReport.centre_lat,
                  lng: activeRouteReport.centre_lng,
                  status: 'active',
                }
              : centres[0])
          : centres[0];

        const hasDriverCoords =
          activeRouteReport &&
          activeRouteReport.driver_name &&
          activeRouteReport.driver_lat !== null &&
          activeRouteReport.driver_lat !== undefined &&
          activeRouteReport.driver_lng !== null &&
          activeRouteReport.driver_lng !== undefined;

        const markers: MapMarkerItem[] = [];
        centres.forEach((c) => {
          markers.push({
            id: `c-${c.id}`,
            lat: c.lat,
            lng: c.lng,
            title: c.name,
            subtitle: c.address,
            kind: 'centre',
          });
        });

        reports.forEach((rep) => {
          const isCleared = rep.status === 'Cleared';
          const isAssigned = Boolean(rep.driver_name) && !isCleared;
          markers.push({
            id: `r-${rep.id}`,
            lat: rep.lat,
            lng: rep.lng,
            title: `${rep.id} — ${rep.primary_waste_type}`,
            subtitle: rep.address,
            kind: isCleared ? 'cleared' : isAssigned ? 'assigned' : 'pending',
            status: rep.status,
            qtyLabel: `Est. ${rep.estimated_qty_kg} kg`,
          });
        });

        if (userLiveCoords) {
          markers.push({
            id: 'user-current',
            lat: userLiveCoords.lat,
            lng: userLiveCoords.lng,
            title: userLiveSharing ? 'Your Live GPS Location' : 'Your Current Location',
            subtitle: userLiveAt ? formatExactTimestamp(userLiveAt) : undefined,
            kind: 'user',
          });
        }

        if (hasDriverCoords && activeRouteReport) {
          const modeLabel =
            activeRouteReport.driver_live_sharing === 1 && activeRouteReport.tracking_mode === 'gps'
              ? 'LIVE GPS'
              : activeRouteReport.tracking_mode === 'simulated'
                ? 'SIMULATED (DEMO)'
                : 'LAST KNOWN';
          markers.push({
            id: `drv-${activeRouteReport.id}`,
            lat: activeRouteReport.driver_lat!,
            lng: activeRouteReport.driver_lng!,
            title: `${activeRouteReport.driver_name} (${modeLabel})`,
            subtitle: `${activeRouteReport.vehicle_reg || 'Assigned Vehicle'} · ${formatExactTimestamp(
              activeRouteReport.driver_last_location_at
            )}`,
            kind: 'driver',
          });
        }

        const routeSpec =
          activeRouteReport && targetCentre
            ? hasDriverCoords
              ? {
                  origin: { lat: activeRouteReport.driver_lat!, lng: activeRouteReport.driver_lng! },
                  waypoints: [{ lat: activeRouteReport.lat, lng: activeRouteReport.lng }],
                  destination: { lat: targetCentre.lat, lng: targetCentre.lng },
                }
              : {
                  origin: { lat: activeRouteReport.lat, lng: activeRouteReport.lng },
                  destination: { lat: targetCentre.lat, lng: targetCentre.lng },
                }
            : null;

        const mapCenter = activeRouteReport
          ? { lat: activeRouteReport.lat, lng: activeRouteReport.lng }
          : userLiveCoords || { lat: userRegion?.center_lat || 13.0448, lng: userRegion?.center_lng || 77.6382 };

        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-emerald-700">Interactive Google Maps · Route Visualization</p>
                <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
                  Collection Route Map
                </h2>
              </div>
              <button
                type="button"
                onClick={shareCurrentLocationOnce}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5" />
                Show My Current Location
              </button>
            </div>

            {/* Report selector + route summary */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl p-4 space-y-2">
                <label className="block text-xs font-semibold text-[#0B261C]">Select Report to Plot Route</label>
                <select
                  value={routeReportId}
                  onChange={(e) => {
                    setRouteReportId(e.target.value);
                    setRouteSummary(null);
                  }}
                  className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  {reports.length === 0 ? (
                    <option value="">No submitted reports yet</option>
                  ) : (
                    reports.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.id} — {r.primary_waste_type} ({r.status})
                      </option>
                    ))
                  )}
                </select>
                {activeRouteReport && (
                  <p className="text-[11px] text-[#54685E]">
                    {hasDriverCoords
                      ? `Route: Driver (${activeRouteReport.driver_name}) → Waste Site → ${targetCentre?.name || 'DWCC'}`
                      : `Route: Waste Site → ${targetCentre?.name || 'Assigned DWCC'}`}
                  </p>
                )}
              </div>

              <div className="lg:col-span-7 bg-white border border-[#DDE7E1] rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <p className="text-[#54685E]">Starting Point</p>
                  <p className="font-semibold text-[#0B261C] mt-0.5 truncate">
                    {hasDriverCoords ? activeRouteReport?.driver_name : activeRouteReport?.id || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#54685E]">Destination</p>
                  <p className="font-semibold text-[#0B261C] mt-0.5 truncate">{targetCentre?.name || '—'}</p>
                </div>
                <div>
                  <p className="text-[#54685E]">Distance</p>
                  <p className="font-mono font-semibold text-emerald-700 mt-0.5">
                    {routeSummary ? `${routeSummary.distanceKm} km` : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#54685E]">Est. Duration</p>
                  <p className="font-mono font-semibold text-[#0B261C] mt-0.5">
                    {routeSummary ? `${routeSummary.durationMin} mins` : '—'}
                  </p>
                </div>
              </div>
            </div>

            {activeRouteReport && (
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-[11px] text-amber-900">
                {routeSummary?.source === 'routes_api'
                  ? 'Road route computed via Google Maps Routes API.'
                  : routeSummary?.source === 'direct_estimate'
                    ? 'Direct distance estimate shown because live driving route data is unavailable.'
                    : 'Select a waste report to view route details.'}{' '}
                {activeRouteReport.driver_name ? (
                  <>
                    Driver marker status:{' '}
                    <strong>
                      {activeRouteReport.driver_live_sharing === 1 && activeRouteReport.tracking_mode === 'gps'
                        ? 'LIVE GPS'
                        : activeRouteReport.tracking_mode === 'simulated'
                          ? 'SIMULATED (DEMO)'
                          : 'LAST KNOWN'}
                    </strong>{' '}
                    ({formatExactTimestamp(activeRouteReport.driver_last_location_at)}).
                  </>
                ) : (
                  <>Driver status: <strong>Awaiting Driver Assignment</strong>.</>
                )}
              </div>
            )}

            <GoogleMapPanel
              center={mapCenter}
              zoom={13}
              height="440px"
              allowSatelliteToggle={true}
              markers={markers}
              route={routeSpec}
              onRouteComputed={(s) => setRouteSummary(s)}
            />

            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#4A5B52]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600" /> Pending Report
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-600" /> Assigned Report
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" /> Cleared Report
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0B261C]" /> DWCC Centre
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-600" /> Assigned Driver
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600" /> Your Location
              </span>
            </div>
          </div>
        );
      })()}

      {/* TAB: SHARE LIVE LOCATION */}
      {activeTab === 'live-location' && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Private & Revocable GPS Sharing
            </p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
              Share Live Location
            </h2>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-950">
            <strong>Privacy Notice:</strong> Your location is never shared with other public users. It is used only to help you geotag waste reports accurately or coordinate pickup when you explicitly opt in. You can stop sharing at any time.
          </div>

          {userLiveMessage && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              {userLiveMessage}
            </div>
          )}
          {userLiveError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              {userLiveError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-5">
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-base font-bold text-[#0B261C]">GPS Sharing Controls</h3>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded border font-semibold ${
                      userLiveSharing
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-slate-100 border-slate-200 text-slate-600'
                    }`}
                  >
                    {userLiveSharing ? 'SHARING LIVE' : 'NOT SHARING'}
                  </span>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={shareCurrentLocationOnce}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <Crosshair className="w-4 h-4" />
                    Share Current Location Once
                  </button>

                  {userLiveSharing ? (
                    <button
                      type="button"
                      onClick={stopLiveUserSharing}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop Location Sharing
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startLiveUserSharing(false)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <Radio className="w-4 h-4" />
                      Start Live Location Sharing
                    </button>
                  )}
                </div>

                {userLiveCoords && (
                  <div className="p-3 rounded-lg bg-[#F6F9F7] border border-[#DDE7E1] text-xs space-y-1">
                    <p className="font-mono font-semibold text-[#0B261C]">
                      {userLiveCoords.lat.toFixed(6)}, {userLiveCoords.lng.toFixed(6)}
                    </p>
                    <p className="text-[11px] text-[#54685E]">
                      Source: {userLiveMode === 'gps' ? (userLiveSharing ? 'Live Device GPS' : 'One-Time Device GPS') : 'Manual Entry'}
                      {userLiveAccuracy ? ` · ±${Math.round(userLiveAccuracy)}m` : ''}
                    </p>
                    <p className="text-[11px] text-[#64786D]">Updated: {formatExactTimestamp(userLiveAt)}</p>
                  </div>
                )}
              </div>

              <form onSubmit={applyManualLocation} className="bg-white border border-[#DDE7E1] rounded-xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-[#0B261C]">Manual Location Entry (Fallback)</h3>
                <p className="text-[11px] text-[#54685E]">
                  Use this if device GPS is blocked or unavailable in your browser.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-[#54685E] mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      required
                      value={manualLatInput}
                      onChange={(e) => setManualLatInput(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#54685E] mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      required
                      value={manualLngInput}
                      onChange={(e) => setManualLngInput(e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#54685E] mb-1">Landmark / Label (Optional)</label>
                  <input
                    value={manualLabelInput}
                    onChange={(e) => setManualLabelInput(e.target.value)}
                    placeholder="e.g., Outside Hennur Bus Stop"
                    className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-2 border border-[#0B261C] hover:bg-[#0B261C] hover:text-white text-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                >
                  Save Manual Location
                </button>
              </form>
            </div>

            <div className="lg:col-span-7">
              <GoogleMapPanel
                center={
                  userLiveCoords || { lat: userRegion?.center_lat || 13.0448, lng: userRegion?.center_lng || 77.6382 }
                }
                zoom={userLiveCoords ? 15 : 12}
                height="440px"
                allowSatelliteToggle={true}
                onMapClickPick={(coords) => {
                  setManualLatInput(String(coords.lat));
                  setManualLngInput(String(coords.lng));
                  setUserLiveCoords(coords);
                  setUserLiveAccuracy(null);
                  setUserLiveMode('manual');
                  setUserLiveAt(new Date().toISOString());
                  setUserLiveMessage('Pin updated from map click. Click Save Manual Location to confirm.');
                }}
                markers={[
                  ...(userLiveCoords
                    ? [
                        {
                          id: 'my-live-pin',
                          lat: userLiveCoords.lat,
                          lng: userLiveCoords.lng,
                          title: userLiveSharing ? 'Your Live GPS Location' : 'Your Selected Location',
                          subtitle: formatExactTimestamp(userLiveAt),
                          kind: 'user' as const,
                        },
                      ]
                    : []),
                  ...centres.map((c) => ({
                    id: `lc-${c.id}`,
                    lat: c.lat,
                    lng: c.lng,
                    title: c.name,
                    subtitle: c.address,
                    kind: 'centre' as const,
                  })),
                ]}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
