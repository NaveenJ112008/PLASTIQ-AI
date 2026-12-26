import React, { useEffect, useState } from 'react';
import {
  Download,
  UserPlus,
  Plus,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Radio,
  Pencil,
  Save,
  X,
  MapPin,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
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
  CollectionCentre,
  DriverSummary,
  LiveDriverLocation,
  NotificationItem,
  RegionStat,
  VehicleItem,
  WasteReport,
} from '../types';
import { SatelliteMonitoringView } from './SatelliteMonitoringView';
import { CentreManagementView } from './CentreManagementView';
import { NotificationsView } from './NotificationsView';
import { GoogleMapPanel, MapMarkerItem } from './GoogleMapPanel';

interface CreatorDashboardProps {
  user: AuthUser;
  activeTab: string;
  regions: RegionStat[];
  notifications: NotificationItem[];
  onRefreshGlobal: () => void;
  onMarkAllRead: () => void;
  realtimeTick?: number;
}

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  phone: string | null;
  region_id: string | null;
  centre_id: string | null;
  region_name: string | null;
  centre_name: string | null;
  active: number;
  created_at: string;
}

const PIE_COLORS = ['#0B261C', '#059669', '#10B981', '#D97706', '#64748B'];

export function CreatorDashboard({
  user,
  activeTab,
  regions,
  notifications,
  onRefreshGlobal,
  onMarkAllRead,
  realtimeTick = 0,
}: CreatorDashboardProps) {
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [reports, setReports] = useState<WasteReport[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [drivers, setDrivers] = useState<DriverSummary[]>([]);
  const [vehicles, setVehicles] = useState<VehicleItem[]>([]);
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Live Location Monitoring state
  const [liveLocations, setLiveLocations] = useState<LiveDriverLocation[]>([]);
  const [liveRegionFilter, setLiveRegionFilter] = useState('all');
  const [liveCentreFilter, setLiveCentreFilter] = useState('all');
  const [liveDriverFilter, setLiveDriverFilter] = useState('all');
  const [liveStatusFilter, setLiveStatusFilter] = useState('all');
  const [selectedDriverLoc, setSelectedDriverLoc] = useState<LiveDriverLocation | null>(null);

  // Create Head form
  const [headName, setHeadName] = useState('');
  const [headEmail, setHeadEmail] = useState('');
  const [headPassword, setHeadPassword] = useState('Head@2026');
  const [headPhone, setHeadPhone] = useState('');
  const [headCentreId, setHeadCentreId] = useState('dwcc-hennur');

  // Edit Head inline state
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserPhone, setEditUserPhone] = useState('');
  const [editUserCentreId, setEditUserCentreId] = useState('');

  // Create Region form
  const [regName, setRegName] = useState('');
  const [regZone, setRegZone] = useState('Bengaluru East');
  const [regLat, setRegLat] = useState('13.0250');
  const [regLng, setRegLng] = useState('77.6700');
  const [regArea, setRegArea] = useState('5.5');

  // Create Driver & Vehicle forms
  const [drvName, setDrvName] = useState('');
  const [drvEmail, setDrvEmail] = useState('');
  const [drvPhone, setDrvPhone] = useState('');
  const [drvPassword, setDrvPassword] = useState('Driver@2026');
  const [drvCentreId, setDrvCentreId] = useState('dwcc-hennur');

  const [vehReg, setVehReg] = useState('');
  const [vehType, setVehType] = useState('Electric Dry Waste Auto-Tipper');
  const [vehCapacity, setVehCapacity] = useState('650');
  const [vehCentreId, setVehCentreId] = useState('dwcc-hennur');

  const loadLiveLocations = async () => {
    try {
      const qs = new URLSearchParams();
      if (liveRegionFilter !== 'all') qs.set('regionId', liveRegionFilter);
      if (liveCentreFilter !== 'all') qs.set('centreId', liveCentreFilter);
      if (liveDriverFilter !== 'all') qs.set('driverId', liveDriverFilter);
      if (liveStatusFilter !== 'all') qs.set('status', liveStatusFilter);
      const url = `/api/admin/live-locations${qs.toString() ? `?${qs.toString()}` : ''}`;
      const res = await apiRequest<{ locations: LiveDriverLocation[] }>(url);
      setLiveLocations(res.locations || []);
      if (selectedDriverLoc) {
        const refreshed = (res.locations || []).find((d) => d.driver_id === selectedDriverLoc.driver_id);
        setSelectedDriverLoc(refreshed || null);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load live driver locations.');
    }
  };

  const loadAll = async () => {
    try {
      const [an, rep, usr, flt, ctr] = await Promise.all([
        apiRequest<AnalyticsPayload>('/api/analytics'),
        apiRequest<{ reports: WasteReport[] }>('/api/reports'),
        apiRequest<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiRequest<{ drivers: DriverSummary[]; vehicles: VehicleItem[] }>('/api/fleet'),
        apiRequest<{ centres: CollectionCentre[] }>('/api/centres'),
      ]);
      setAnalytics(an);
      setReports(rep.reports);
      setUsers(usr.users);
      setDrivers(flt.drivers);
      setVehicles(flt.vehicles);
      setCentres(ctr.centres);
      if (ctr.centres.length > 0 && !headCentreId) {
        setHeadCentreId(ctr.centres[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load Super Admin data.');
    }
  };

  useEffect(() => {
    loadAll();
    if (activeTab === 'live-locations') {
      loadLiveLocations();
    }
  }, [activeTab, realtimeTick]);

  useEffect(() => {
    if (activeTab === 'live-locations') {
      loadLiveLocations();
    }
  }, [liveRegionFilter, liveCentreFilter, liveDriverFilter, liveStatusFilter]);

  const handleCreateHead = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const targetCentre = centres.find((c) => c.id === headCentreId);
      await apiRequest('/api/admin/heads', {
        method: 'POST',
        body: {
          name: headName,
          email: headEmail,
          password: headPassword,
          phone: headPhone,
          centre_id: headCentreId,
          region_id: targetCentre?.region_id || regions[0]?.id,
        },
      });
      setHeadName('');
      setHeadEmail('');
      setHeadPhone('');
      setMessage('Head account created and linked to collection centre.');
      loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to create Head account.');
    }
  };

  const handleToggleActive = async (target: AdminUserRow) => {
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/admin/users/${target.id}`, {
        method: 'PATCH',
        body: { active: target.active ? 0 : 1 },
      });
      setMessage(`Account ${target.email} is now ${target.active ? 'deactivated' : 'active'}.`);
      loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to update account.');
    }
  };

  const handleAddRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/admin/regions', {
        method: 'POST',
        body: {
          name: regName,
          zone: regZone,
          center_lat: Number(regLat),
          center_lng: Number(regLng),
          demo_affected_area_km2: Number(regArea),
        },
      });
      setRegName('');
      setMessage('New geographical region registered.');
      onRefreshGlobal();
      loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to add region.');
    }
  };

  const startEditUser = (u: AdminUserRow) => {
    setEditingUserId(u.id);
    setEditUserName(u.name);
    setEditUserPhone(u.phone || '');
    setEditUserCentreId(u.centre_id || centres[0]?.id || '');
    setMessage(null);
    setError(null);
  };

  const handleSaveUserEdit = async (u: AdminUserRow) => {
    setMessage(null);
    setError(null);
    try {
      const targetCentre = centres.find((c) => c.id === editUserCentreId);
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: {
          name: editUserName.trim(),
          phone: editUserPhone.trim() || null,
          ...(u.role === 'head' && editUserCentreId
            ? {
                centre_id: editUserCentreId,
                region_id: targetCentre?.region_id || u.region_id,
              }
            : {}),
        },
      });
      setEditingUserId(null);
      setMessage(`Updated account details for ${editUserName.trim()}.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to update account details.');
    }
  };

  const handleAddDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/admin/drivers', {
        method: 'POST',
        body: {
          name: drvName,
          email: drvEmail,
          phone: drvPhone,
          password: drvPassword,
          centre_id: drvCentreId,
        },
      });
      setDrvName('');
      setDrvEmail('');
      setDrvPhone('');
      setMessage('Driver account created and assigned to collection centre.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to add driver.');
    }
  };

  const handleAddVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/admin/vehicles', {
        method: 'POST',
        body: {
          registration_no: vehReg,
          vehicle_type: vehType,
          capacity_kg: Number(vehCapacity),
          centre_id: vehCentreId,
        },
      });
      setVehReg('');
      setMessage('Collection vehicle registered to fleet.');
      await loadAll();
    } catch (err: any) {
      setError(err?.message || 'Failed to add vehicle.');
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await apiRequest<string>('/api/admin/export-csv', { isCsv: true });
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const istDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      a.download = `plastiq-ai-super-admin-report-${istDate}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Export failed.');
    }
  };

  if (activeTab === 'satellite') {
    return <SatelliteMonitoringView user={user} />;
  }
  if (activeTab === 'centres') {
    return <CentreManagementView user={user} regions={regions} />;
  }
  if (activeTab === 'notifications') {
    return <NotificationsView notifications={notifications} onMarkAllRead={onMarkAllRead} />;
  }

  const totalDetected = analytics?.regionComparison.reduce((s, r) => s + r.detectedKg, 0) || 0;
  const totalCleared = analytics?.regionComparison.reduce((s, r) => s + r.clearedKg, 0) || 0;
  const totalPending = analytics?.regionComparison.reduce((s, r) => s + r.pendingKg, 0) || 0;
  const totalProcessed = centres.reduce((s, c) => s + c.waste_processed_kg, 0);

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

      {/* TAB: OVERVIEW & ANALYTICS */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">
                Welcome, {user.name} · Unrestricted Citywide Control
              </p>
              <h1 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
                Super Admin Command & Analytics Overview
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadAll}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD8D1] hover:bg-white text-xs font-semibold text-[#141D19] rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV Report
              </button>
            </div>
          </div>

          {/* 4 KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Total Waste Detected (Est. + Live)</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">
                {totalDetected.toLocaleString('en-IN')} kg
              </p>
              <p className="text-[11px] text-[#64786D] mt-1">{regions.length} monitored Bengaluru regions</p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Total Waste Cleared</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">
                {totalCleared.toLocaleString('en-IN')} kg
              </p>
              <p className="text-[11px] text-[#64786D] mt-1">
                {totalDetected > 0 ? `${Math.round((totalCleared / totalDetected) * 100)}%` : '0%'} citywide clearance rate
              </p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">DWCC Processed Volume</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">
                {totalProcessed.toLocaleString('en-IN')} kg
              </p>
              <p className="text-[11px] text-[#64786D] mt-1">{centres.length} active Dry Waste Collection Centres</p>
            </div>
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-5">
              <p className="text-xs text-[#54685E]">Pending Collection</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">
                {totalPending.toLocaleString('en-IN')} kg
              </p>
              <p className="text-[11px] text-[#64786D] mt-1">
                {reports.filter((r) => r.status !== 'Cleared' && r.status !== 'Rejected').length} open live tickets
              </p>
            </div>
          </div>

          {/* Primary Charts Grid */}
          {analytics && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Region Comparison */}
              <div className="lg:col-span-7 bg-white border border-[#DDE7E1] rounded-xl p-6">
                <p className="text-xs font-mono text-emerald-700">Regional Pollution Comparison · Demo Baseline + Live</p>
                <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5 mb-4">
                  Detected vs Cleared vs Pending Waste Across Regions (kg)
                </h3>
                <div className="h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.regionComparison} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                      <XAxis dataKey="region" tick={{ fontSize: 12, fill: '#37473F' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="detectedKg" name="Detected (Est.)" fill="#0B261C" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="clearedKg" name="Cleared (Verified)" fill="#059669" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pendingKg" name="Pending" fill="#D97706" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Plastic Category Distribution */}
              <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl p-6">
                <p className="text-xs font-mono text-emerald-700">AI Classification Breakdown</p>
                <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5 mb-4">
                  Dry Waste & Plastic Category Share (%)
                </h3>
                <div className="h-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.plasticDistribution}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="46%"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={2}
                      >
                        {analytics.plasticDistribution.map((_, idx) => (
                          <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Monthly Collection Trends */}
              <div className="lg:col-span-7 bg-white border border-[#DDE7E1] rounded-xl p-6">
                <p className="text-xs font-mono text-emerald-700">Historical Collection Trajectory</p>
                <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5 mb-4">
                  Monthly Detected, Collected & Recycled Quantities (kg)
                </h3>
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={analytics.monthlyTrends} margin={{ top: 8, right: 12, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                      <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#37473F' }} />
                      <YAxis tick={{ fontSize: 12, fill: '#37473F' }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Line type="monotone" dataKey="detectedKg" name="Estimated Detected" stroke="#0B261C" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="collectedKg" name="Recorded Collected" stroke="#059669" strokeWidth={2.5} dot={{ r: 3 }} />
                      <Line type="monotone" dataKey="recycledKg" name="Transferred for Recycling" stroke="#0284C7" strokeWidth={2} strokeDasharray="5 5" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Accumulation Prediction */}
              <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl p-6 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-mono text-amber-700">Statistical Estimate — Not Guaranteed</p>
                  <h3 className="font-display text-lg font-bold text-[#0B261C] mt-0.5 mb-3">
                    14-Day Accumulation Projection (kg)
                  </h3>
                  <div className="h-[210px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={analytics.accumulationPrediction} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5EEE9" />
                        <XAxis dataKey="window" tick={{ fontSize: 11, fill: '#37473F' }} />
                        <YAxis tick={{ fontSize: 11, fill: '#37473F' }} />
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Line type="monotone" dataKey="estimatedAccumulationKg" name="Uncollected Trend (Est.)" stroke="#DC2626" strokeWidth={2} />
                        <Line type="monotone" dataKey="projectedWithDispatchKg" name="With Priority Dispatch (Est.)" stroke="#059669" strokeWidth={2.5} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <p className="text-[11px] text-[#64786D] pt-2 border-t border-[#EDF3EF]">
                  {analytics.predictionDisclaimer}
                </p>
              </div>
            </div>
          )}

          {/* Centre-wise Performance Comparison Table */}
          <div className="bg-white border border-[#DDE7E1] rounded-xl p-6">
            <h3 className="font-display text-lg font-bold text-[#0B261C] mb-4">
              Collection Centre Performance Comparison
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDE7E1] text-[#54685E]">
                    <th className="py-2.5 pr-4 font-medium">Collection Centre</th>
                    <th className="py-2.5 pr-4 font-medium">Head Manager</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Received</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Plastic</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Processed</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Recycled</th>
                    <th className="py-2.5 font-medium text-right">Pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3EF]">
                  {centres.map((c) => (
                    <tr key={c.id} className="hover:bg-[#F6F9F7]">
                      <td className="py-3 pr-4 font-semibold text-[#0B261C]">{c.name}</td>
                      <td className="py-3 pr-4 text-[#4A5B52]">{c.head_name || 'Unassigned'}</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right">{c.waste_received_kg.toLocaleString('en-IN')} kg</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right">{c.plastic_received_kg.toLocaleString('en-IN')} kg</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right">{c.waste_processed_kg.toLocaleString('en-IN')} kg</td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-right text-emerald-700 font-semibold">{c.waste_recycled_kg.toLocaleString('en-IN')} kg</td>
                      <td className="py-3 font-mono tabular-nums text-right text-amber-700">{c.pending_waste_kg.toLocaleString('en-IN')} kg</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB: ALL WASTE REPORTS */}
      {activeTab === 'reports' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-emerald-700">Citywide Ticket Ledger</p>
              <h2 className="font-display text-2xl font-bold text-[#0B261C]">All Waste Reports ({filteredReports.length})</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="Submitted">Submitted</option>
                <option value="Pending Assignment">Pending Assignment</option>
                <option value="Assigned">Assigned</option>
                <option value="Collector On The Way">Collector On The Way</option>
                <option value="Collection In Progress">Collection In Progress</option>
                <option value="Awaiting Verification">Awaiting Verification</option>
                <option value="Cleared">Cleared</option>
                <option value="Rejected">Rejected</option>
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B261C] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>
          </div>

          <div className="bg-white border border-[#DDE7E1] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDE7E1] text-[#54685E] bg-[#F6F9F7]">
                  <th className="py-3 px-4 font-medium">Report ID & Date</th>
                  <th className="py-3 px-4 font-medium">Area & Address</th>
                  <th className="py-3 px-4 font-medium">Waste Type & Qty</th>
                  <th className="py-3 px-4 font-medium">Assigned Fleet</th>
                  <th className="py-3 px-4 font-medium">Priority</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF3EF]">
                {filteredReports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-[#F6F9F7]">
                    <td className="py-3 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <p className="font-mono font-semibold text-[#0B261C]">{rep.id}</p>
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
                      <p className="text-[11px] text-[#64786D]">{formatShortDate(rep.created_at)}</p>
                    </td>
                    <td className="py-3 px-4 max-w-[240px]">
                      <p className="font-semibold text-[#0B261C]">{rep.region_name}</p>
                      <p className="text-[#4A5B52] truncate">{rep.address}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#141D19]">{rep.primary_waste_type}</p>
                      <p className="font-mono text-[11px] text-[#54685E]">
                        Est. {rep.estimated_qty_kg} kg
                        {rep.actual_collected_kg ? ` · Actual ${rep.actual_collected_kg} kg` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-[#141D19]">{rep.driver_name || 'Unassigned'}</p>
                      <p className="font-mono text-[11px] text-[#64786D]">{rep.vehicle_reg || '—'}</p>
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${priorityColorClass(rep.priority)}`}>
                      {rep.priority} ({rep.priority_score})
                    </td>
                    <td className={`py-3 px-4 whitespace-nowrap ${statusColorClass(rep.status)}`}>
                      {rep.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: USERS & HEAD ACCOUNT MANAGEMENT */}
      {activeTab === 'users' && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700">Role-Based Access Governance</p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C]">Users & Head Accounts</h2>
          </div>

          <form onSubmit={handleCreateHead} className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#0B261C] flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              Create New Collection Centre Head Account
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                required
                value={headName}
                onChange={(e) => setHeadName(e.target.value)}
                placeholder="Manager Full Name"
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
              />
              <input
                type="email"
                required
                value={headEmail}
                onChange={(e) => setHeadEmail(e.target.value)}
                placeholder="manager@plastiq.ai"
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
              />
              <input
                type="password"
                required
                minLength={6}
                value={headPassword}
                onChange={(e) => setHeadPassword(e.target.value)}
                placeholder="Initial password"
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
              />
              <select
                value={headCentreId}
                onChange={(e) => setHeadCentreId(e.target.value)}
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
              >
                {centres.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Create Head
              </button>
            </div>
          </form>

          <div className="bg-white border border-[#DDE7E1] rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#DDE7E1] text-[#54685E] bg-[#F6F9F7]">
                  <th className="py-3 px-4 font-medium">Name & Email</th>
                  <th className="py-3 px-4 font-medium">Role</th>
                  <th className="py-3 px-4 font-medium">Assigned Area / Centre</th>
                  <th className="py-3 px-4 font-medium">Account State</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF3EF]">
                {users.map((u) => {
                  const isEditing = editingUserId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-[#F6F9F7]">
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <div className="space-y-1.5 max-w-[240px]">
                            <input
                              value={editUserName}
                              onChange={(e) => setEditUserName(e.target.value)}
                              placeholder="Full name"
                              className="w-full px-2 py-1 text-xs border border-[#CBD8D1] rounded bg-white"
                            />
                            <input
                              value={editUserPhone}
                              onChange={(e) => setEditUserPhone(e.target.value)}
                              placeholder="Phone number"
                              className="w-full px-2 py-1 text-xs border border-[#CBD8D1] rounded bg-white"
                            />
                          </div>
                        ) : (
                          <>
                            <p className="font-semibold text-[#0B261C]">{u.name}</p>
                            <p className="font-mono text-[11px] text-[#54685E]">
                              {u.email}
                              {u.phone ? ` · ${u.phone}` : ''}
                            </p>
                          </>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono uppercase text-[11px] text-[#2E3C35]">
                        {u.role === 'creator' ? 'Super Admin' : u.role}
                      </td>
                      <td className="py-3 px-4 text-[#4A5B52]">
                        {isEditing && u.role === 'head' ? (
                          <select
                            value={editUserCentreId}
                            onChange={(e) => setEditUserCentreId(e.target.value)}
                            className="px-2 py-1 text-xs border border-[#CBD8D1] rounded bg-white"
                          >
                            {centres.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          u.centre_name || u.region_name || 'Citywide'
                        )}
                      </td>
                      <td className="py-3 px-4">
                        {u.active ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <XCircle className="w-3.5 h-3.5" /> Deactivated
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveUserEdit(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md text-xs font-semibold cursor-pointer"
                            >
                              <Save className="w-3 h-3" /> Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingUserId(null)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#CBD8D1] hover:bg-white rounded-md text-xs font-medium cursor-pointer"
                            >
                              <X className="w-3 h-3" /> Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {u.role === 'head' && (
                              <button
                                type="button"
                                onClick={() => startEditUser(u)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#CBD8D1] hover:border-[#0B261C] rounded-md text-xs font-medium text-[#141D19] cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" /> Edit / Reassign
                              </button>
                            )}
                            {u.id !== user.id && (
                              <button
                                type="button"
                                onClick={() => handleToggleActive(u)}
                                className="px-2.5 py-1 border border-[#CBD8D1] hover:border-[#0B261C] rounded-md text-xs font-medium text-[#141D19] cursor-pointer"
                              >
                                {u.active ? 'Deactivate' : 'Reactivate'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: REGIONS & FLEET */}
      {activeTab === 'regions' && (
        <div className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700">Geographical Service Zones & Fleet Roster</p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C]">Bengaluru Regions, Drivers & Vehicles</h2>
          </div>

          <form onSubmit={handleAddRegion} className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
            <h3 className="font-display text-base font-bold text-[#0B261C] flex items-center gap-2">
              <Plus className="w-4 h-4 text-emerald-700" />
              Add Geographical Monitoring Region
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
              <input
                required
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Region Name (e.g., Whitefield)"
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
              />
              <input
                required
                value={regZone}
                onChange={(e) => setRegZone(e.target.value)}
                placeholder="Zone"
                className="px-3 py-2 text-xs border border-[#CBD8D1] rounded-lg"
              />
              <input
                type="number"
                step="0.0001"
                required
                value={regLat}
                onChange={(e) => setRegLat(e.target.value)}
                placeholder="Lat"
                className="px-3 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
              />
              <input
                type="number"
                step="0.0001"
                required
                value={regLng}
                onChange={(e) => setRegLng(e.target.value)}
                placeholder="Lng"
                className="px-3 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
              />
              <input
                type="number"
                step="0.1"
                required
                value={regArea}
                onChange={(e) => setRegArea(e.target.value)}
                placeholder="Area km²"
                className="px-3 py-2 text-xs font-mono border border-[#CBD8D1] rounded-lg"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Add Region
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-[#0B261C]">
                All Vehicles ({vehicles.length})
              </h3>
              <form onSubmit={handleAddVehicle} className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-4 border-b border-[#EDF3EF]">
                <input
                  required
                  value={vehReg}
                  onChange={(e) => setVehReg(e.target.value)}
                  placeholder="Reg No (e.g., KA-03-EV-9001)"
                  className="px-2.5 py-1.5 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                />
                <input
                  required
                  value={vehType}
                  onChange={(e) => setVehType(e.target.value)}
                  placeholder="Vehicle Type"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg"
                />
                <input
                  type="number"
                  min={100}
                  required
                  value={vehCapacity}
                  onChange={(e) => setVehCapacity(e.target.value)}
                  placeholder="Capacity (kg)"
                  className="px-2.5 py-1.5 text-xs font-mono border border-[#CBD8D1] rounded-lg"
                />
                <select
                  value={vehCentreId}
                  onChange={(e) => setVehCentreId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="sm:col-span-2 px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Add Vehicle
                </button>
              </form>
              <div className="divide-y divide-[#EDF3EF] text-xs">
                {vehicles.map((v) => (
                  <div key={v.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-mono font-semibold text-[#0B261C]">{v.registration_no}</p>
                      <p className="text-[#54685E]">{v.vehicle_type} · {v.centre_name}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium text-emerald-800 capitalize">{v.status.replace('_', ' ')}</p>
                      <p className="text-[11px] text-[#64786D]">{v.driver_name || 'Unassigned'}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-[#0B261C]">
                All Drivers & Cleaners ({drivers.length})
              </h3>
              <form onSubmit={handleAddDriver} className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-4 border-b border-[#EDF3EF]">
                <input
                  required
                  value={drvName}
                  onChange={(e) => setDrvName(e.target.value)}
                  placeholder="Driver / Cleaner Name"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg"
                />
                <input
                  type="email"
                  required
                  value={drvEmail}
                  onChange={(e) => setDrvEmail(e.target.value)}
                  placeholder="Email"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg"
                />
                <input
                  value={drvPhone}
                  onChange={(e) => setDrvPhone(e.target.value)}
                  placeholder="Phone"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg"
                />
                <input
                  type="password"
                  minLength={6}
                  required
                  value={drvPassword}
                  onChange={(e) => setDrvPassword(e.target.value)}
                  placeholder="Password (6+ chars)"
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg"
                />
                <select
                  value={drvCentreId}
                  onChange={(e) => setDrvCentreId(e.target.value)}
                  className="px-2.5 py-1.5 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Add Driver
                </button>
              </form>
              <div className="divide-y divide-[#EDF3EF] text-xs">
                {drivers.map((d) => (
                  <div key={d.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold text-[#0B261C]">{d.name}</p>
                      <p className="text-[#54685E]">{d.centre_name} · {d.phone || d.email}</p>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <p className="text-[#0B261C] font-semibold">{d.completed_tasks || 0} cleared</p>
                      <p className="text-[11px] text-amber-700">{d.active_tasks || 0} active</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* TAB: LIVE LOCATION MONITORING */}
      {activeTab === 'live-locations' && (() => {
        const liveGpsCount = liveLocations.filter(
          (d) => d.live_sharing_enabled === 1 && d.tracking_mode === 'gps' && d.lat !== null && d.lng !== null
        ).length;
        const lastKnownCount = liveLocations.filter(
          (d) => d.lat !== null && d.lng !== null && !(d.live_sharing_enabled === 1 && d.tracking_mode === 'gps')
        ).length;
        const activeTaskCount = liveLocations.filter((d) => Boolean(d.active_report_id)).length;
        const unavailableCount = liveLocations.filter((d) => d.lat === null || d.lng === null).length;

        const mapMarkers: MapMarkerItem[] = [];
        const visibleCentres =
          liveCentreFilter === 'all' ? centres : centres.filter((c) => c.id === liveCentreFilter);
        visibleCentres.forEach((c) => {
          mapMarkers.push({
            id: `centre-${c.id}`,
            lat: c.lat,
            lng: c.lng,
            title: c.name,
            subtitle: c.address,
            kind: 'centre',
          });
        });

        liveLocations.forEach((d) => {
          if (d.lat !== null && d.lng !== null) {
            const label =
              d.live_sharing_enabled === 1 && d.tracking_mode === 'gps'
                ? 'LIVE GPS'
                : d.tracking_mode === 'simulated'
                  ? 'SIMULATED (DEMO)'
                  : 'LAST KNOWN';
            mapMarkers.push({
              id: `drv-${d.driver_id}`,
              lat: d.lat,
              lng: d.lng,
              title: `${d.driver_name} (${label})`,
              subtitle: `${d.vehicle_reg || 'No vehicle'} · ${d.centre_name || 'DWCC'}${
                d.active_report_id ? ` · Task ${d.active_report_id}` : ''
              }`,
              kind: 'driver',
              status: formatExactTimestamp(d.last_location_at),
            });
          }
          if (d.active_report_id && d.pickup_lat !== null && d.pickup_lng !== null) {
            mapMarkers.push({
              id: `pk-${d.active_report_id}`,
              lat: d.pickup_lat,
              lng: d.pickup_lng,
              title: `Pickup: ${d.active_report_id}`,
              subtitle: d.active_report_address || '',
              kind: 'assigned',
              status: d.active_report_status || 'Assigned',
            });
          }
        });

        const mapCenter =
          selectedDriverLoc && selectedDriverLoc.lat !== null && selectedDriverLoc.lng !== null
            ? { lat: selectedDriverLoc.lat, lng: selectedDriverLoc.lng }
            : (() => {
                const firstWithPos = liveLocations.find((d) => d.lat !== null && d.lng !== null);
                if (firstWithPos && firstWithPos.lat !== null && firstWithPos.lng !== null) {
                  return { lat: firstWithPos.lat, lng: firstWithPos.lng };
                }
                const firstCentre = visibleCentres[0];
                return firstCentre
                  ? { lat: firstCentre.lat, lng: firstCentre.lng }
                  : { lat: 13.025, lng: 77.64 };
              })();

        return (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs font-mono text-emerald-700 inline-flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5" /> Real-Time Fleet Visibility · Explicit GPS Consent Only
                </p>
                <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
                  Live Location Monitoring
                </h2>
              </div>
              <button
                type="button"
                onClick={loadLiveLocations}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#CBD8D1] hover:bg-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Locations
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
                <p className="text-xs text-[#54685E]">Active Live GPS Sharing</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-emerald-700 mt-1">{liveGpsCount}</p>
                <p className="text-[11px] text-[#64786D] mt-0.5">Real-time device GPS opt-in</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
                <p className="text-xs text-[#54685E]">Last Known / Simulated</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-amber-700 mt-1">{lastKnownCount}</p>
                <p className="text-[11px] text-[#64786D] mt-0.5">Stored timestamp or demo marker</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
                <p className="text-xs text-[#54685E]">Drivers on Active Tasks</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#0B261C] mt-1">{activeTaskCount}</p>
                <p className="text-[11px] text-[#64786D] mt-0.5">Assigned to open pickup tickets</p>
              </div>
              <div className="bg-white border border-[#DDE7E1] rounded-xl p-4">
                <p className="text-xs text-[#54685E]">Location Unavailable</p>
                <p className="font-mono tabular-nums text-2xl font-bold text-[#54685E] mt-1">{unavailableCount}</p>
                <p className="text-[11px] text-[#64786D] mt-0.5">No GPS shared yet</p>
              </div>
            </div>

            {/* Filters */}
            <div className="bg-white border border-[#DDE7E1] rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Region</label>
                <select
                  value={liveRegionFilter}
                  onChange={(e) => setLiveRegionFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  <option value="all">All Regions</option>
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Collection Centre</label>
                <select
                  value={liveCentreFilter}
                  onChange={(e) => setLiveCentreFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  <option value="all">All DWCC Centres</option>
                  {centres.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Driver</label>
                <select
                  value={liveDriverFilter}
                  onChange={(e) => setLiveDriverFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  <option value="all">All Drivers</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Task Status</label>
                <select
                  value={liveStatusFilter}
                  onChange={(e) => setLiveStatusFilter(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs border border-[#CBD8D1] rounded-lg bg-white"
                >
                  <option value="all">All Statuses</option>
                  <option value="Assigned">Assigned</option>
                  <option value="Collector On The Way">Collector On The Way</option>
                  <option value="Collection In Progress">Collection In Progress</option>
                  <option value="Awaiting Verification">Awaiting Verification</option>
                  <option value="idle">Idle (No Active Task)</option>
                </select>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5 text-[11px] text-amber-900">
              Coordinates are never fabricated. Drivers show <strong>LIVE GPS</strong> only while actively sharing device geolocation; otherwise positions are clearly labeled as <strong>LAST KNOWN</strong> with exact timestamp, <strong>SIMULATED (DEMO)</strong>, or <strong>UNAVAILABLE</strong>.
            </div>

            <GoogleMapPanel
              center={mapCenter}
              zoom={selectedDriverLoc ? 14 : 12}
              height="380px"
              allowSatelliteToggle={true}
              markers={mapMarkers}
            />

            <div className="bg-white border border-[#DDE7E1] rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DDE7E1] text-[#54685E] bg-[#F6F9F7]">
                    <th className="py-3 px-4 font-medium">Driver & Contact</th>
                    <th className="py-3 px-4 font-medium">Centre & Vehicle</th>
                    <th className="py-3 px-4 font-medium">Assigned Task</th>
                    <th className="py-3 px-4 font-medium">Location Status</th>
                    <th className="py-3 px-4 font-medium">Coordinates & Last Update</th>
                    <th className="py-3 px-4 font-medium text-right">Focus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF3EF]">
                  {liveLocations.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 px-4 text-center text-[#54685E]">
                        No drivers match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    liveLocations.map((d) => {
                      const hasCoords = d.lat !== null && d.lng !== null;
                      const isLiveGps = d.live_sharing_enabled === 1 && d.tracking_mode === 'gps' && hasCoords;
                      const isSimulated = hasCoords && d.tracking_mode === 'simulated';
                      return (
                        <tr key={d.driver_id} className="hover:bg-[#F6F9F7]">
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#0B261C]">{d.driver_name}</p>
                            <p className="text-[11px] font-mono text-[#54685E]">{d.driver_phone || d.driver_email}</p>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#141D19]">{d.centre_name || 'Unassigned'}</p>
                            <p className="font-mono text-[11px] text-[#64786D]">
                              {d.vehicle_reg ? `${d.vehicle_reg} (${d.vehicle_type || 'Vehicle'})` : 'No vehicle'}
                            </p>
                          </td>
                          <td className="py-3 px-4">
                            {d.active_report_id ? (
                              <>
                                <p className="font-mono font-semibold text-[#0B261C]">{d.active_report_id}</p>
                                <p className={`text-[11px] ${statusColorClass(d.active_report_status || '')}`}>
                                  {d.active_report_status}
                                </p>
                              </>
                            ) : (
                              <span className="text-[#64786D]">Idle / No active task</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isLiveGps ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px] font-semibold">
                                <Radio className="w-3 h-3" /> LIVE GPS
                              </span>
                            ) : isSimulated ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 font-mono text-[10px] font-semibold">
                                SIMULATED (DEMO)
                              </span>
                            ) : hasCoords ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-mono text-[10px] font-semibold">
                                LAST KNOWN
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[10px] font-semibold">
                                UNAVAILABLE
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {hasCoords ? (
                              <>
                                <p className="font-mono text-[11px] text-[#0B261C]">
                                  {d.lat!.toFixed(5)}, {d.lng!.toFixed(5)}
                                  {d.accuracy_m ? ` (±${Math.round(d.accuracy_m)}m)` : ''}
                                </p>
                                <p className="text-[11px] text-[#64786D]">{formatExactTimestamp(d.last_location_at)}</p>
                              </>
                            ) : (
                              <p className="text-[11px] text-[#64786D]">No location recorded yet</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <button
                              type="button"
                              disabled={!hasCoords}
                              onClick={() => setSelectedDriverLoc(d)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 border border-[#CBD8D1] hover:border-[#0B261C] disabled:opacity-40 rounded-md text-xs font-medium cursor-pointer"
                            >
                              <MapPin className="w-3 h-3" /> Map
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
