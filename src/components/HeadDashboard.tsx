import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Truck,
  MapPin,
  Clock,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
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
} from '../lib/api';
import {
  AnalyticsPayload,
  AuthUser,
  DriverSummary,
  NotificationItem,
  RegionStat,
  VehicleItem,
  WasteReport,
} from '../types';
import { SatelliteMonitoringView } from './SatelliteMonitoringView';
import { CentreManagementView } from './CentreManagementView';
import { NotificationsView } from './NotificationsView';
import { GoogleMapPanel } from './GoogleMapPanel';

interface HeadDashboardProps {
  user: AuthUser;
  activeTab: string;
  regions: RegionStat[];
  notifications: NotificationItem[];
  onRefreshGlobal: () => void;
  onMarkAllRead: () => void;
  realtimeTick?: number;
}

export function HeadDashboard({
  user,
  activeTab,
  regions,
  notifications,
  onRefreshGlobal,
  onMarkAllRead,
  realtimeTick = 0,
}: HeadDashboardProps) {
  const [reports, setReports] = useState<WasteReport[]>([]);
  const [drivers, setDrivers] = useState<DriverSummary[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [selectedReport, setSelectedReport] = useState<WasteReport | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [chartRange, setChartRange] = useState<'weekly' | 'monthly'>('weekly');

  // Assignment & verification controls
  const [assignDriverId, setAssignDriverId] = useState('');
  const [assignVehicleId, setAssignVehicleId] = useState('');
  const [editPriority, setEditPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [verifyQty, setVerifyQty] = useState('');
  const [verifyNotes, setVerifyNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [repRes, fltRes, anRes] = await Promise.all([
        apiRequest<{ reports: WasteReport[] }>('/api/reports'),
        apiRequest<{ drivers: DriverSummary[]; vehicles: VehicleItem[] }>('/api/fleet'),
        apiRequest<AnalyticsPayload>('/api/analytics'),
      ]);
      setReports(repRes.reports);
      setDrivers(fltRes.drivers);
      setVehicles(fltRes.vehicles);
      setAnalytics(anRes);

      if (fltRes.drivers.length > 0 && !assignDriverId) setAssignDriverId(fltRes.drivers[0].id);
      if (fltRes.vehicles.length > 0 && !assignVehicleId) setAssignVehicleId(fltRes.vehicles[0].id);

      if (selectedReport) {
        const updated = repRes.reports.find((r) => r.id === selectedReport.id);
        if (updated) {
          setSelectedReport(updated);
          setEditPriority(updated.priority);
          setVerifyQty(String(updated.actual_collected_kg ?? updated.estimated_qty_kg));
        }
      } else if (repRes.reports.length > 0) {
        const first = repRes.reports[0];
        setSelectedReport(first);
        setEditPriority(first.priority);
        setVerifyQty(String(first.actual_collected_kg ?? first.estimated_qty_kg));
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Head dashboard data.');
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, realtimeTick]);

  const handleSelectReport = (rep: WasteReport) => {
    setSelectedReport(rep);
    setEditPriority(rep.priority);
    setVerifyQty(String(rep.actual_collected_kg ?? rep.estimated_qty_kg));
    setVerifyNotes('');
    setMessage(null);
    setError(null);
  };

  const handleAssign = async () => {
    if (!selectedReport || !assignDriverId || !assignVehicleId) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/reports/${selectedReport.id}/assign`, {
        method: 'POST',
        body: {
          driver_id: assignDriverId,
          vehicle_id: assignVehicleId,
          priority: editPriority,
        },
      });
      setMessage(`Assigned driver and vehicle to ${selectedReport.id}. Notification sent.`);
      await loadData();
      onRefreshGlobal();
    } catch (err: any) {
      setError(err?.message || 'Failed to assign pickup.');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePriority = async () => {
    if (!selectedReport) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/reports/${selectedReport.id}/manage`, {
        method: 'PATCH',
        body: { priority: editPriority },
      });
      setMessage(`Updated priority for ${selectedReport.id} to ${editPriority}.`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to update priority.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (decision: 'approve' | 'reject') => {
    if (!selectedReport) return;
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/reports/${selectedReport.id}/verify`, {
        method: 'POST',
        body: {
          decision,
          verified_qty_kg: Number(verifyQty || selectedReport.actual_collected_kg || selectedReport.estimated_qty_kg),
          notes: verifyNotes,
        },
      });
      setMessage(
        decision === 'approve'
          ? `Report ${selectedReport.id} verified as Cleared. Dashboards and centre intake updated.`
          : `Report ${selectedReport.id} sent back to cleaner for re-verification.`
      );
      await loadData();
      onRefreshGlobal();
    } catch (err: any) {
      setError(err?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  if (activeTab === 'satellite') {
    return <SatelliteMonitoringView user={user} />;
  }
  if (activeTab === 'centre') {
    return <CentreManagementView user={user} regions={regions} />;
  }
  if (activeTab === 'notifications') {
    return <NotificationsView notifications={notifications} onMarkAllRead={onMarkAllRead} />;
  }

  const authorizedRegions = regions.filter((r) => user.authorized_region_ids.includes(r.id));
  const pendingCount = reports.filter((r) => r.status !== 'Cleared' && r.status !== 'Rejected').length;
  const awaitingVerifyCount = reports.filter((r) => r.status === 'Awaiting Verification').length;
  const clearedCount = reports.filter((r) => r.status === 'Cleared').length;
  const totalClearedKg = reports
    .filter((r) => r.status === 'Cleared')
    .reduce((sum, r) => sum + Number(r.actual_collected_kg || r.estimated_qty_kg || 0), 0);

  const filteredReports =
    statusFilter === 'all' ? reports : reports.filter((r) => r.status === statusFilter);

  return (
    <div className="space-y-6">
      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
          {message}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      {/* TAB: OVERVIEW & GRAPHS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">
                Collection Centre Head · {user.centre_name || 'Assigned DWCC'} · Areas:{' '}
                {authorizedRegions.map((r) => r.name).join(', ') || 'Assigned Zone'}
              </p>
              <h1 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
                {user.centre_name || 'DWCC'} Operations & Area Statistics
              </h1>
            </div>
            <button
              type="button"
              onClick={loadData}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD8D1] hover:bg-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Queue
            </button>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Pending Reports in Scope</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">{pendingCount}</p>
              <p className="text-[11px] text-[#64786D] mt-1">Assigned areas only</p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Awaiting Your Verification</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">{awaitingVerifyCount}</p>
              <p className="text-[11px] text-[#64786D] mt-1">After-cleaning proofs ready</p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Live Verified Cleared</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
                {clearedCount} sites
              </p>
              <p className="text-[11px] font-mono text-[#64786D] mt-1">{totalClearedKg.toFixed(1)} kg recorded</p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Available Centre Fleet</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">
                {vehicles.length} vehicles
              </p>
              <p className="text-[11px] text-[#64786D] mt-1">{drivers.length} active cleaners/drivers</p>
            </div>
          </div>

          {analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <div className="lg:col-span-7 bg-white border border-[#DDE7E1] rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <p className="text-xs font-mono text-emerald-700">Assigned Area Throughput</p>
                    <h3 className="font-display text-lg font-bold text-[#0B261C]">
                      {chartRange === 'weekly' ? 'Daily / Weekly Collection Progress (kg)' : 'Monthly Collection Trend (kg)'}
                    </h3>
                  </div>
                  <div className="inline-flex items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg">
                    <button
                      type="button"
                      onClick={() => setChartRange('weekly')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        chartRange === 'weekly' ? 'bg-[#0B261C] text-white' : 'text-[#37473F]'
                      }`}
                    >
                      Daily / Weekly
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartRange('monthly')}
                      className={`px-2.5 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        chartRange === 'monthly' ? 'bg-[#0B261C] text-white' : 'text-[#37473F]'
                      }`}
                    >
                      Monthly
                    </button>
                  </div>
                </div>

                <div className="h-[270px]">
                  <ResponsiveContainer width="100%" height="100%">
                    {chartRange === 'weekly' ? (
                      <BarChart data={analytics.weeklyProgress} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                        <XAxis dataKey="day" tick={{ fontSize: 12, fill: '#37473F' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Bar dataKey="reportedKg" name="Reported (Est. kg)" fill="#0B261C" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="clearedKg" name="Cleared (kg)" fill="#059669" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    ) : (
                      <LineChart data={analytics.monthlyTrends} margin={{ top: 8, right: 10, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                        <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#37473F' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 12 }} />
                        <Line type="monotone" dataKey="detectedKg" name="Detected (Est.)" stroke="#0B261C" strokeWidth={2.5} />
                        <Line type="monotone" dataKey="collectedKg" name="Collected" stroke="#059669" strokeWidth={2.5} />
                        <Line type="monotone" dataKey="recycledKg" name="Recycled" stroke="#0284C7" strokeWidth={2} />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl p-6">
                <p className="text-xs font-mono text-emerald-700">Assigned Fleet Accountability</p>
                <h3 className="font-display text-lg font-bold text-[#0B261C] mb-4">Driver Performance</h3>
                <div className="divide-y divide-[#EDF3EF] text-xs">
                  {analytics.driverPerformance.map((dp) => (
                    <div key={dp.id} className="py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#0B261C]">{dp.name}</p>
                        <p className="text-[#54685E]">{dp.total_assignments} total assignments</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="text-emerald-700 font-semibold">{dp.completed} verified</p>
                        <p className="text-[#4A5B52]">{dp.collected_kg} kg logged</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: REPORTS, DISPATCH & VERIFICATION */}
      {(activeTab === 'reports' || activeTab === 'fleet') && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">Dispatch & Evidence Verification</p>
              <h2 className="font-display text-2xl font-bold text-[#0B261C]">
                Incoming Waste Reports & Collection Queue
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg">
              {['all', 'Pending Assignment', 'Assigned', 'Awaiting Verification', 'Cleared'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap ${
                    statusFilter === st ? 'bg-[#0B261C] text-white' : 'text-[#37473F]'
                  }`}
                >
                  {st === 'all' ? 'All' : st}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Report List */}
            <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl divide-y divide-[#EDF3EF] max-h-[720px] overflow-y-auto">
              {filteredReports.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#54685E]">
                  No reports match this status filter in your assigned areas.
                </div>
              ) : (
                filteredReports.map((rep) => {
                  const isSel = selectedReport?.id === rep.id;
                  return (
                    <button
                      key={rep.id}
                      type="button"
                      onClick={() => handleSelectReport(rep)}
                      className={`w-full text-left p-4 transition-colors cursor-pointer ${
                        isSel ? 'bg-emerald-50/70' : 'hover:bg-[#F6F9F7]'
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
                      <p className="text-xs text-[#54685E] truncate mt-0.5">{rep.address}</p>
                      <div className="flex items-center gap-2 text-[11px] font-mono text-[#54685E] mt-2">
                        <span className={priorityColorClass(rep.priority)}>{rep.priority} Priority</span>
                        <span>·</span>
                        <span>Est. {rep.estimated_qty_kg} kg</span>
                        <span>·</span>
                        <span>{rep.region_name}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Selected Report Inspector + Assign + Verify */}
            <div className="lg:col-span-7 space-y-5">
              {selectedReport ? (
                <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#EDF3EF]">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-emerald-700">
                        <span>
                          {selectedReport.id} · {selectedReport.region_name} · Reported {formatShortDate(selectedReport.created_at)}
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
                      {selectedReport.driver_name && (
                        <p className="text-[11px] font-mono text-sky-800 mt-1">
                          Assigned: {selectedReport.driver_name} ({selectedReport.vehicle_reg || 'Vehicle'}) ·
                          {selectedReport.driver_live_sharing === 1 && selectedReport.tracking_mode === 'gps'
                            ? ' LIVE GPS'
                            : selectedReport.driver_last_location_at
                              ? ` Last updated ${formatExactTimestamp(selectedReport.driver_last_location_at)}`
                              : ' Awaiting driver GPS'}
                        </p>
                      )}
                      <p className="text-xs text-[#4A5B52] mt-1 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        {selectedReport.address} ({selectedReport.lat.toFixed(4)}, {selectedReport.lng.toFixed(4)})
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={`text-sm ${statusColorClass(selectedReport.status)}`}>{selectedReport.status}</p>
                      <p className="text-xs font-mono text-[#54685E] mt-1 flex items-center justify-end gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        Due: {formatShortDate(selectedReport.suggested_deadline)}
                      </p>
                    </div>
                  </div>

                  {/* Before & After Photos */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs font-semibold text-[#2E3C35] mb-1.5">Before-Cleaning Photograph</p>
                      <div className="rounded-lg overflow-hidden border border-[#DDE7E1] bg-[#0B261C] h-44">
                        <img
                          src={selectedReport.before_image_url}
                          alt={`Reported waste site ${selectedReport.id}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#2E3C35] mb-1.5">After-Cleaning Proof</p>
                      <div className="rounded-lg overflow-hidden border border-[#DDE7E1] bg-[#F6F9F7] h-44 flex items-center justify-center">
                        {selectedReport.after_image_url ? (
                          <img
                            src={selectedReport.after_image_url}
                            alt={`Cleared site ${selectedReport.id}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs text-[#64786D] px-4 text-center">
                            Awaiting cleaner after-cleaning photograph upload
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* AI Analysis Summary */}
                  <div className="bg-[#F6F9F7] border border-[#DDE7E1] rounded-xl p-4 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B261C]">
                        AI Waste Analysis {selectedReport.ai_is_demo ? '(Demo Mode)' : '(Gemini Vision)'}
                      </span>
                      <span className="font-mono text-emerald-800">
                        Confidence: {Math.round(selectedReport.ai_confidence * 100)}% · {selectedReport.visible_object_count} visible items
                      </span>
                    </div>
                    <p className="text-[#37473F]">{selectedReport.ai_summary}</p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-[#4A5B52] pt-1">
                      <span>Plastic: {selectedReport.plastic_category || 'Mixed'}</span>
                      <span>·</span>
                      <span>Quantity Est: {selectedReport.estimated_qty_range || `${selectedReport.estimated_qty_kg} kg`}</span>
                      {selectedReport.actual_collected_kg && (
                        <>
                          <span>·</span>
                          <span className="text-emerald-800 font-semibold">
                            Actual Weighed: {selectedReport.actual_collected_kg} kg
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Priority & Driver/Vehicle Assignment Box */}
                  {selectedReport.status !== 'Cleared' && selectedReport.status !== 'Rejected' && (
                    <div className="border-t border-[#EDF3EF] pt-4 space-y-4">
                      <h4 className="font-display text-sm font-bold text-[#0B261C] flex items-center gap-2">
                        <Truck className="w-4 h-4 text-emerald-700" />
                        Assign Priority, Vehicle & Cleaner
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#54685E] mb-1">Priority</label>
                          <select
                            value={editPriority}
                            onChange={(e) => setEditPriority(e.target.value as 'Low' | 'Medium' | 'High')}
                            className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                          >
                            <option value="High">High Priority</option>
                            <option value="Medium">Medium Priority</option>
                            <option value="Low">Low Priority</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#54685E] mb-1">Cleaner / Driver</label>
                          <select
                            value={assignDriverId}
                            onChange={(e) => setAssignDriverId(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                          >
                            {drivers.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name} ({d.active_tasks || 0} active)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#54685E] mb-1">Vehicle</label>
                          <select
                            value={assignVehicleId}
                            onChange={(e) => setAssignVehicleId(e.target.value)}
                            className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                          >
                            {vehicles.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.registration_no} — {v.status}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleAssign}
                          className="px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] disabled:opacity-50 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          {selectedReport.driver_id ? 'Reassign Driver & Vehicle' : 'Assign Driver & Vehicle'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleUpdatePriority}
                          className="px-3.5 py-2 border border-[#CBD8D1] hover:bg-[#F6F9F7] text-xs font-semibold text-[#141D19] rounded-lg cursor-pointer"
                        >
                          Save Priority Only
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Verification Controls when Awaiting Verification */}
                  {selectedReport.status === 'Awaiting Verification' && (
                    <div className="border-t border-amber-200 bg-amber-50/60 rounded-xl p-4 space-y-3">
                      <p className="text-xs font-semibold text-amber-950">
                        Collection Verification Required — Review Before & After Evidence
                      </p>
                      {selectedReport.driver_notes && (
                        <p className="text-xs text-[#37473F]">
                          <strong>Cleaner Note:</strong> {selectedReport.driver_notes}
                        </p>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#2E3C35] mb-1">
                            Verified Collected Weight (kg)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={verifyQty}
                            onChange={(e) => setVerifyQty(e.target.value)}
                            className="w-full px-3 py-2 text-xs font-mono border border-[#CBD8D1] bg-white rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#2E3C35] mb-1">
                            Verification Notes
                          </label>
                          <input
                            type="text"
                            value={verifyNotes}
                            onChange={(e) => setVerifyNotes(e.target.value)}
                            placeholder="Optional remarks for record"
                            className="w-full px-3 py-2 text-xs border border-[#CBD8D1] bg-white rounded-lg"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerify('approve')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Verify & Mark Location Cleared
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleVerify('reject')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 border border-red-300 bg-white hover:bg-red-50 text-red-700 text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          <XCircle className="w-4 h-4" />
                          Request Re-Cleaning
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Geotagged Location Map */}
                  <GoogleMapPanel
                    center={{ lat: selectedReport.lat, lng: selectedReport.lng }}
                    zoom={15}
                    height="240px"
                    allowSatelliteToggle={true}
                    markers={[
                      {
                        id: selectedReport.id,
                        lat: selectedReport.lat,
                        lng: selectedReport.lng,
                        title: selectedReport.id,
                        subtitle: selectedReport.address,
                        kind: selectedReport.status === 'Cleared' ? 'cleared' : 'pending',
                        status: selectedReport.status,
                      },
                    ]}
                  />
                </div>
              ) : (
                <div className="bg-white border border-[#DDE7E1] rounded-xl p-10 text-center text-sm text-[#54685E]">
                  Select a waste report on the left to inspect AI analysis, assign a vehicle, or verify clearance.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
