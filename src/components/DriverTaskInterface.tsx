import React, { useEffect, useRef, useState } from 'react';
import {
  Navigation,
  Upload,
  CheckCircle2,
  Truck,
  MapPin,
  Radio,
  Square,
} from 'lucide-react';
import {
  apiRequest,
  formatExactTimestamp,
  formatShortDate,
  statusColorClass,
  validateClientImageFile,
} from '../lib/api';
import { ASSETS, AuthUser, CollectionCentre, NotificationItem, WasteReport } from '../types';
import { GoogleMapPanel } from './GoogleMapPanel';
import { NotificationsView } from './NotificationsView';

interface DriverTaskInterfaceProps {
  user: AuthUser;
  activeTab: string;
  notifications: NotificationItem[];
  onRefreshGlobal: () => void;
  onMarkAllRead: () => void;
  realtimeTick?: number;
}

export function DriverTaskInterface({
  activeTab,
  notifications,
  onRefreshGlobal,
  onMarkAllRead,
  realtimeTick = 0,
}: DriverTaskInterfaceProps) {
  const [tasks, setTasks] = useState<WasteReport[]>([]);
  const [centre, setCentre] = useState<CollectionCentre | null>(null);
  const [selectedTask, setSelectedTask] = useState<WasteReport | null>(null);
  const [trackingMode, setTrackingMode] = useState<'simulated' | 'gps'>('simulated');
  const [liveSharing, setLiveSharing] = useState(false);
  const [lastGpsAt, setLastGpsAt] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number } | null>(null);
  const [routeSummary, setRouteSummary] = useState<{
    distanceKm: number;
    durationMin: number;
    source: string;
  } | null>(null);

  // After-cleaning submission
  const [afterImgData, setAfterImgData] = useState('');
  const [afterImgPreview, setAfterImgPreview] = useState('');
  const [actualQtyKg, setActualQtyKg] = useState('');
  const [driverNotes, setDriverNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTasks = async () => {
    try {
      const [repRes, ctrRes] = await Promise.all([
        apiRequest<{ reports: WasteReport[] }>('/api/reports'),
        apiRequest<{ centres: CollectionCentre[] }>('/api/centres'),
      ]);
      setTasks(repRes.reports);
      const myCentre = ctrRes.centres[0] || null;
      setCentre(myCentre);

      if (selectedTask) {
        const refreshed = repRes.reports.find((r) => r.id === selectedTask.id);
        if (refreshed) {
          setSelectedTask(refreshed);
          if (refreshed.driver_lat && refreshed.driver_lng) {
            setDriverPos({ lat: refreshed.driver_lat, lng: refreshed.driver_lng });
          }
        }
      } else if (repRes.reports.length > 0) {
        const first = repRes.reports[0];
        setSelectedTask(first);
        setActualQtyKg(String(first.actual_collected_kg ?? first.estimated_qty_kg));
        setDriverPos({
          lat: first.driver_lat ?? myCentre?.lat ?? first.lat,
          lng: first.driver_lng ?? myCentre?.lng ?? first.lng,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load assigned pickup tasks.');
    }
  };

  useEffect(() => {
    loadTasks();
  }, [activeTab, realtimeTick]);

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, []);

  const handleSelectTask = (task: WasteReport) => {
    setSelectedTask(task);
    setActualQtyKg(String(task.actual_collected_kg ?? task.estimated_qty_kg));
    setDriverNotes(task.driver_notes || '');
    setAfterImgData('');
    setAfterImgPreview(task.after_image_url || '');
    setDriverPos({
      lat: task.driver_lat ?? centre?.lat ?? task.lat,
      lng: task.driver_lng ?? centre?.lng ?? task.lng,
    });
    setMessage(null);
    setError(null);
  };

  const advanceStatus = async (nextStatus: string, customPos?: { lat: number; lng: number }) => {
    if (!selectedTask) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const pos = customPos || driverPos || { lat: selectedTask.lat, lng: selectedTask.lng };
      await apiRequest(`/api/driver/tasks/${selectedTask.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          current_lat: pos.lat,
          current_lng: pos.lng,
          tracking_mode: trackingMode,
        },
      });
      setMessage(`Task ${selectedTask.id} updated to "${nextStatus}".`);
      await loadTasks();
      onRefreshGlobal();
    } catch (err: any) {
      setError(err?.message || 'Failed to update task status.');
    } finally {
      setBusy(false);
    }
  };

  const pushLocationToServer = async (
    latVal: number,
    lngVal: number,
    accuracyM: number | null,
    sharingEnabled: boolean,
    mode: 'gps' | 'simulated' = 'gps'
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
          report_id: selectedTask?.id || null,
        },
      });
    } catch {
      // handled gracefully in UI
    }
  };

  const simulateMoveCloser = async () => {
    if (!selectedTask || !driverPos) return;
    if (liveSharing) {
      await stopLiveGps();
    }
    const nextPos = {
      lat: Number((driverPos.lat + (selectedTask.lat - driverPos.lat) * 0.55).toFixed(6)),
      lng: Number((driverPos.lng + (selectedTask.lng - driverPos.lng) * 0.55).toFixed(6)),
    };
    setTrackingMode('simulated');
    setDriverPos(nextPos);
    setLastGpsAt(new Date().toISOString());
    await advanceStatus(
      selectedTask.status === 'Assigned' ? 'Collector On The Way' : selectedTask.status,
      nextPos
    );
  };

  const startLiveGps = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('Device GPS is unavailable in this browser. You can use the clearly labeled Demo Advance button.');
      setTrackingMode('simulated');
      return;
    }
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    setMessage('Starting authorized live GPS sharing...');
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setTrackingMode('gps');
        setLiveSharing(true);
        setDriverPos(coords);
        setLastGpsAt(new Date().toISOString());
        setMessage(`Live GPS active (±${Math.round(pos.coords.accuracy)}m). Syncing with Super Admin & citizen tracker.`);
        void pushLocationToServer(coords.lat, coords.lng, pos.coords.accuracy, true, 'gps');
      },
      () => {
        setLiveSharing(false);
        setTrackingMode('simulated');
        setError('GPS permission declined or unavailable. Live sharing stopped; simulated demo mode remains separate.');
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 }
    );
    watchIdRef.current = id;
  };

  const stopLiveGps = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLiveSharing(false);
    await apiRequest('/api/location/share', {
      method: 'POST',
      body: {
        lat: driverPos?.lat ?? null,
        lng: driverPos?.lng ?? null,
        sharing_enabled: false,
        tracking_mode: trackingMode,
        report_id: selectedTask?.id || null,
      },
    }).catch(() => {});
    setMessage('Live GPS sharing stopped. Only your last known timestamp remains visible.');
  };

  const handleAfterPhotoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validationErr = validateClientImageFile(file);
    if (validationErr) {
      setError(validationErr);
      e.target.value = '';
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setAfterImgData(dataUrl);
      setAfterImgPreview(dataUrl);
    };
    reader.readAsDataURL(file);
  };

  const loadSampleAfterPhoto = async () => {
    setAfterImgPreview(ASSETS.sampleCleared);
    try {
      const resp = await fetch(ASSETS.sampleCleared);
      const blob = await resp.blob();
      const reader = new FileReader();
      reader.onload = () => setAfterImgData(String(reader.result || ''));
      reader.readAsDataURL(blob);
    } catch {
      setAfterImgData(ASSETS.sampleCleared);
    }
  };

  const handleSubmitEvidence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask) return;
    const qtyNum = Number(actualQtyKg);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0 || qtyNum > 50000) {
      setError('Please enter a valid positive collected waste weight (up to 50,000 kg).');
      return;
    }
    if (!afterImgData && !afterImgPreview) {
      setError('Please upload an after-cleaning photograph before submitting for verification.');
      return;
    }
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/driver/tasks/${selectedTask.id}`, {
        method: 'PATCH',
        body: {
          status: 'Awaiting Verification',
          current_lat: selectedTask.lat,
          current_lng: selectedTask.lng,
          tracking_mode: trackingMode,
          actual_qty_kg: Number(actualQtyKg),
          driver_notes: driverNotes,
          after_image_data: afterImgData || afterImgPreview,
        },
      });
      setMessage(
        `After-cleaning proof and ${actualQtyKg} kg actual quantity submitted for Head verification.`
      );
      await loadTasks();
      onRefreshGlobal();
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setBusy(false);
    }
  };

  if (activeTab === 'notifications') {
    return <NotificationsView notifications={notifications} onMarkAllRead={onMarkAllRead} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-mono text-emerald-700">
          Restricted Cleaner / Driver Task Interface · {centre?.name || 'Assigned DWCC'}
        </p>
        <h1 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
          Assigned Pickup Tasks & Route Navigation
        </h1>
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Task Queue */}
        <div className="lg:col-span-4 bg-white border border-[#DDE7E1] rounded-xl divide-y divide-[#EDF3EF]">
          {tasks.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#54685E]">
              No pickup tasks currently assigned to you.
            </div>
          ) : (
            tasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => handleSelectTask(task)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  selectedTask?.id === task.id ? 'bg-emerald-50/70' : 'hover:bg-[#F6F9F7]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#0B261C]">{task.id}</span>
                  <span className={statusColorClass(task.status)}>{task.status}</span>
                </div>
                <p className="text-sm font-semibold text-[#141D19] mt-1">{task.primary_waste_type}</p>
                <p className="text-xs text-[#54685E] truncate">{task.address}</p>
                <p className="text-[11px] font-mono text-[#64786D] mt-1.5">
                  Est. {task.estimated_qty_kg} kg · {task.vehicle_reg || 'Assigned Vehicle'}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Active Task Workspace */}
        <div className="lg:col-span-8 space-y-5">
          {selectedTask ? (
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EDF3EF]">
                <div>
                  <p className="text-xs font-mono text-emerald-700">
                    {selectedTask.id} · Vehicle: {selectedTask.vehicle_reg} · Due {formatShortDate(selectedTask.suggested_deadline)}
                  </p>
                  <h2 className="font-display text-xl font-bold text-[#0B261C] mt-1">
                    {selectedTask.primary_waste_type}
                  </h2>
                  <p className="text-xs text-[#4A5B52] mt-1 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                    Pickup: {selectedTask.address}
                  </p>
                  {centre && (
                    <p className="text-xs text-[#4A5B52] mt-0.5 flex items-center gap-1.5">
                      <Truck className="w-3.5 h-3.5 text-[#0B261C]" />
                      Return Destination: {centre.name}
                    </p>
                  )}
                </div>
                <span className={`text-sm ${statusColorClass(selectedTask.status)}`}>{selectedTask.status}</span>
              </div>

              {/* Tracking & Route Visualization */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#0B261C] inline-flex items-center gap-1.5">
                    <Radio className={`w-3.5 h-3.5 ${liveSharing ? 'text-emerald-600 animate-pulse' : 'text-sky-700'}`} />
                    Tracking Status:{' '}
                    {liveSharing && trackingMode === 'gps'
                      ? 'LIVE GPS SHARING'
                      : trackingMode === 'gps'
                        ? 'Last Known GPS'
                        : 'Simulated Demo Mode'}
                    {lastGpsAt && (
                      <span className="font-mono font-normal text-[11px] text-[#54685E]">
                        ({formatExactTimestamp(lastGpsAt)})
                      </span>
                    )}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {liveSharing ? (
                      <button
                        type="button"
                        onClick={stopLiveGps}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-md text-xs font-semibold cursor-pointer"
                      >
                        <Square className="w-3 h-3" /> Stop Live GPS
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={startLiveGps}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-semibold cursor-pointer"
                      >
                        <Radio className="w-3 h-3" /> Enable Live GPS Sharing
                      </button>
                    )}
                    {selectedTask.status !== 'Cleared' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={simulateMoveCloser}
                        className="px-2.5 py-1 border border-[#CBD8D1] hover:border-[#0B261C] text-[#141D19] rounded-md text-xs font-medium cursor-pointer"
                      >
                        Simulate Demo Advance
                      </button>
                    )}
                  </div>
                </div>

                {routeSummary && (
                  <p className="text-xs font-mono text-[#37473F]">
                    <Navigation className="w-3.5 h-3.5 inline mr-1 text-emerald-700" />
                    Route Distance: {routeSummary.distanceKm} km · Est. {routeSummary.durationMin} mins (
                    {routeSummary.source === 'routes_api' ? 'Google Maps Routes API' : 'Direct Distance Estimate'})
                  </p>
                )}

                <GoogleMapPanel
                  center={{ lat: selectedTask.lat, lng: selectedTask.lng }}
                  zoom={14}
                  height="280px"
                  allowSatelliteToggle={true}
                  markers={[
                    {
                      id: 'pickup',
                      lat: selectedTask.lat,
                      lng: selectedTask.lng,
                      title: `Pickup: ${selectedTask.id}`,
                      subtitle: selectedTask.address,
                      kind: selectedTask.status === 'Cleared' ? 'cleared' : 'pending',
                      status: selectedTask.status,
                    },
                    ...(centre
                      ? [
                          {
                            id: 'dwcc',
                            lat: centre.lat,
                            lng: centre.lng,
                            title: centre.name,
                            subtitle: 'Return Collection Centre',
                            kind: 'centre' as const,
                          },
                        ]
                      : []),
                    ...(driverPos
                      ? [
                          {
                            id: 'driver-pin',
                            lat: driverPos.lat,
                            lng: driverPos.lng,
                            title: `Your Vehicle (${trackingMode === 'gps' ? 'Live GPS' : 'Simulated'})`,
                            kind: 'driver' as const,
                          },
                        ]
                      : []),
                  ]}
                  route={
                    driverPos
                      ? {
                          origin: driverPos,
                          destination: centre
                            ? { lat: centre.lat, lng: centre.lng }
                            : { lat: selectedTask.lat, lng: selectedTask.lng },
                          waypoints: centre ? [{ lat: selectedTask.lat, lng: selectedTask.lng }] : undefined,
                        }
                      : null
                  }
                  onRouteComputed={(s) => setRouteSummary(s)}
                />
              </div>

              {/* Waste Reference Photo & Quick Status Steps */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div>
                  <p className="text-xs font-semibold text-[#2E3C35] mb-1.5">Reported Waste Photo</p>
                  <div className="h-40 rounded-lg overflow-hidden border border-[#DDE7E1]">
                    <img
                      src={selectedTask.before_image_url}
                      alt="Reported waste reference"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
                <div className="flex flex-col justify-between gap-3 bg-[#F6F9F7] border border-[#DDE7E1] rounded-xl p-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#0B261C]">Pickup Brief</p>
                    <p className="text-[#4A5B52] mt-1">Category: {selectedTask.plastic_category || 'Mixed Dry Waste'}</p>
                    <p className="font-mono text-[#0B261C] mt-1">
                      Estimated Quantity: {selectedTask.estimated_qty_range || `${selectedTask.estimated_qty_kg} kg`}
                    </p>
                  </div>
                  {selectedTask.status !== 'Cleared' && selectedTask.status !== 'Awaiting Verification' && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => advanceStatus('Collector On The Way')}
                        className="px-3 py-1.5 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {selectedTask.status === 'Assigned' ? 'Accept Task & Start Route' : 'Mark On The Way'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => advanceStatus('Collection In Progress')}
                        className="px-3 py-1.5 bg-sky-700 hover:bg-sky-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Start Collection
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 10: Upload After-Cleaning Proof & Actual Collected Quantity */}
              {selectedTask.status !== 'Cleared' && (
                <form
                  onSubmit={handleSubmitEvidence}
                  className="border-t border-[#EDF3EF] pt-5 space-y-4"
                >
                  <h3 className="font-display text-base font-bold text-[#0B261C]">
                    Complete Pickup & Upload After-Cleaning Verification
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD8D1] hover:border-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-emerald-700" />
                      Upload After-Cleaning Photo
                      <input type="file" accept="image/*" onChange={handleAfterPhotoFile} className="hidden" />
                    </label>
                    <button
                      type="button"
                      onClick={loadSampleAfterPhoto}
                      className="px-3 py-2 bg-[#EDF3EF] hover:bg-[#DDE7E1] text-[#0B261C] text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      Use Sample Cleared Site Photo
                    </button>
                  </div>

                  {afterImgPreview && (
                    <div className="h-40 w-full sm:w-72 rounded-lg overflow-hidden border border-[#DDE7E1]">
                      <img
                        src={afterImgPreview}
                        alt="After cleaning preview"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#2E3C35] mb-1">
                        Actual Collected Quantity (kg)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0.5"
                        required
                        value={actualQtyKg}
                        onChange={(e) => setActualQtyKg(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#2E3C35] mb-1">
                        Collection Notes
                      </label>
                      <input
                        type="text"
                        value={driverNotes}
                        onChange={(e) => setDriverNotes(e.target.value)}
                        placeholder="e.g., Swept curb and bagged dry PET bottles"
                        className="w-full px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || (!afterImgData && !afterImgPreview)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Submit After-Cleaning Proof for Head Verification
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-10 text-center text-sm text-[#54685E]">
              Select a pickup assignment from your task queue.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
