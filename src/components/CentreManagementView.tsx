import React, { useEffect, useState } from 'react';
import { Building2, Plus, Save, Truck, UserCheck } from 'lucide-react';
import { apiRequest, formatShortDate } from '../lib/api';
import { AuthUser, CollectionCentre, RegionStat } from '../types';

interface CentreManagementViewProps {
  user: AuthUser;
  regions: RegionStat[];
}

export function CentreManagementView({ user, regions }: CentreManagementViewProps) {
  const [centres, setCentres] = useState<CollectionCentre[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Edit centre throughput state
  const [editSegregated, setEditSegregated] = useState('');
  const [editProcessed, setEditProcessed] = useState('');
  const [editRecycled, setEditRecycled] = useState('');
  const [editPending, setEditPending] = useState('');

  // Super Admin create new centre state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAddress, setNewAddress] = useState('');
  const [newRegionId, setNewRegionId] = useState(regions[0]?.id || 'reg-hennur');
  const [newLat, setNewLat] = useState('13.045');
  const [newLng, setNewLng] = useState('77.640');
  const [newCapacity, setNewCapacity] = useState('6000');

  const loadCentres = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ centres: CollectionCentre[] }>('/api/centres');
      setCentres(res.centres);
      if (res.centres.length > 0 && !selectedId) {
        selectCentre(res.centres[0]);
      } else if (selectedId) {
        const refreshed = res.centres.find((c) => c.id === selectedId);
        if (refreshed) selectCentre(refreshed);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load collection centres.');
    } finally {
      setLoading(false);
    }
  };

  const selectCentre = (c: CollectionCentre) => {
    setSelectedId(c.id);
    setEditSegregated(String(c.waste_segregated_kg));
    setEditProcessed(String(c.waste_processed_kg));
    setEditRecycled(String(c.waste_recycled_kg));
    setEditPending(String(c.pending_waste_kg));
  };

  useEffect(() => {
    loadCentres();
  }, []);

  const activeCentre = centres.find((c) => c.id === selectedId) || centres[0];

  const handleSaveMetrics = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCentre) return;
    setMessage(null);
    setError(null);
    try {
      await apiRequest(`/api/centres/${activeCentre.id}`, {
        method: 'PATCH',
        body: {
          waste_segregated_kg: Number(editSegregated),
          waste_processed_kg: Number(editProcessed),
          waste_recycled_kg: Number(editRecycled),
          pending_waste_kg: Number(editPending),
        },
      });
      setMessage('Collection centre processing metrics updated.');
      loadCentres();
    } catch (err: any) {
      setError(err?.message || 'Failed to update metrics.');
    }
  };

  const handleCreateCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await apiRequest('/api/centres', {
        method: 'POST',
        body: {
          name: newName,
          address: newAddress,
          region_id: newRegionId,
          service_region_ids: [newRegionId],
          lat: Number(newLat),
          lng: Number(newLng),
          capacity_kg: Number(newCapacity),
        },
      });
      setNewName('');
      setNewAddress('');
      setShowCreateForm(false);
      setMessage('New Dry Waste Collection Centre registered.');
      loadCentres();
    } catch (err: any) {
      setError(err?.message || 'Failed to create collection centre.');
    }
  };

  if (loading) return <div className="p-6 text-sm text-[#4A5B52]">Loading collection centre records...</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono text-emerald-700">
            {user.role === 'creator' ? 'All Registered Bengaluru DWCC Hubs' : 'Your Assigned Dry Waste Collection Centre'}
          </p>
          <h2 className="font-display text-2xl font-bold text-[#0B261C] mt-0.5">
            Smart Collection Centre Management
          </h2>
        </div>

        {user.role === 'creator' && (
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {showCreateForm ? 'Close Form' : 'Add Collection Centre'}
          </button>
        )}
      </div>

      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">{message}</div>
      )}
      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>
      )}

      {showCreateForm && user.role === 'creator' && (
        <form onSubmit={handleCreateCentre} className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-4">
          <h3 className="font-display text-base font-bold text-[#0B261C]">Register New DWCC Facility</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#2E3C35] mb-1">Centre Name</label>
              <input
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., DWCC Yelahanka New Town"
                className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2E3C35] mb-1">Primary Region</label>
              <select
                value={newRegionId}
                onChange={(e) => setNewRegionId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg bg-white"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2E3C35] mb-1">Storage Capacity (kg)</label>
              <input
                type="number"
                required
                value={newCapacity}
                onChange={(e) => setNewCapacity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#2E3C35] mb-1">Street Address</label>
              <input
                required
                value={newAddress}
                onChange={(e) => setNewAddress(e.target.value)}
                placeholder="Full Bengaluru civic facility address"
                className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-[#2E3C35] mb-1">Latitude</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={newLat}
                  onChange={(e) => setNewLat(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2E3C35] mb-1">Longitude</label>
                <input
                  type="number"
                  step="0.0001"
                  required
                  value={newLng}
                  onChange={(e) => setNewLng(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#CBD8D1] rounded-lg font-mono"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Create Centre
          </button>
        </form>
      )}

      {/* Centre selector tabs when multiple centres */}
      {centres.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg w-fit">
          {centres.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => selectCentre(c)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeCentre?.id === c.id ? 'bg-[#0B261C] text-white' : 'text-[#37473F] hover:text-[#0B261C]'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {activeCentre && (
        <div className="space-y-6">
          {/* Facility Overview & Capacity */}
          <div className="bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 pb-4 border-b border-[#EDF3EF]">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono text-emerald-700">
                  <Building2 className="w-4 h-4" />
                  <span>{activeCentre.region_name} · Coordinates: {activeCentre.lat.toFixed(4)}, {activeCentre.lng.toFixed(4)}</span>
                </div>
                <h3 className="font-display text-xl font-bold text-[#0B261C] mt-1">{activeCentre.name}</h3>
                <p className="text-sm text-[#4A5B52] mt-0.5">{activeCentre.address}</p>
              </div>
              <div className="text-sm text-left md:text-right">
                <p className="text-xs text-[#54685E]">Centre Manager (Head)</p>
                <p className="font-semibold text-[#0B261C]">{activeCentre.head_name || 'Unassigned'}</p>
                <p className="text-xs font-mono text-[#64786D]">{activeCentre.head_email || '—'}</p>
              </div>
            </div>

            {/* Throughput Metrics Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              <div>
                <p className="text-xs text-[#54685E]">Total Received</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#0B261C] mt-0.5">
                  {activeCentre.waste_received_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div>
                <p className="text-xs text-[#54685E]">Plastic Received</p>
                <p className="font-mono tabular-nums text-lg font-bold text-emerald-800 mt-0.5">
                  {activeCentre.plastic_received_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div>
                <p className="text-xs text-[#54685E]">Segregated</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#0B261C] mt-0.5">
                  {activeCentre.waste_segregated_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div>
                <p className="text-xs text-[#54685E]">Processed</p>
                <p className="font-mono tabular-nums text-lg font-bold text-[#0B261C] mt-0.5">
                  {activeCentre.waste_processed_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div>
                <p className="text-xs text-[#54685E]">Transferred for Recycling</p>
                <p className="font-mono tabular-nums text-lg font-bold text-emerald-700 mt-0.5">
                  {activeCentre.waste_recycled_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
              <div>
                <p className="text-xs text-[#54685E]">Pending on Floor</p>
                <p className="font-mono tabular-nums text-lg font-bold text-amber-700 mt-0.5">
                  {activeCentre.pending_waste_kg.toLocaleString('en-IN')} kg
                </p>
              </div>
            </div>

            {/* Storage Capacity Bar */}
            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-medium text-[#2E3C35]">Available Storage Capacity</span>
                <span className="font-mono tabular-nums text-[#0B261C] font-semibold">
                  {Math.max(0, activeCentre.capacity_kg - activeCentre.pending_waste_kg).toLocaleString('en-IN')} kg free of {activeCentre.capacity_kg.toLocaleString('en-IN')} kg
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#EDF3EF] rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((activeCentre.pending_waste_kg / Math.max(1, activeCentre.capacity_kg)) * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* Update Processing Quantities Form */}
            <form onSubmit={handleSaveMetrics} className="pt-4 border-t border-[#EDF3EF] grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Segregated (kg)</label>
                <input
                  type="number"
                  value={editSegregated}
                  onChange={(e) => setEditSegregated(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-[#CBD8D1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Processed (kg)</label>
                <input
                  type="number"
                  value={editProcessed}
                  onChange={(e) => setEditProcessed(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-[#CBD8D1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Recycled (kg)</label>
                <input
                  type="number"
                  value={editRecycled}
                  onChange={(e) => setEditRecycled(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-[#CBD8D1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#54685E] mb-1">Pending Stored (kg)</label>
                <input
                  type="number"
                  value={editPending}
                  onChange={(e) => setEditPending(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-[#CBD8D1] rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0B261C] hover:bg-[#11382A] text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Save Log
              </button>
            </form>
          </div>

          {/* Assigned Drivers, Vehicles & Collection History */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 bg-white border border-[#DDE7E1] rounded-xl p-6 space-y-5">
              <div>
                <h4 className="font-display text-base font-bold text-[#0B261C] flex items-center gap-2 mb-3">
                  <Truck className="w-4 h-4 text-emerald-700" />
                  Assigned Vehicles ({activeCentre.vehicles.length})
                </h4>
                <div className="divide-y divide-[#EDF3EF]">
                  {activeCentre.vehicles.map((v) => (
                    <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-[#0B261C]">{v.registration_no}</p>
                        <p className="text-[#54685E]">{v.vehicle_type} · {v.capacity_kg} kg cap.</p>
                      </div>
                      <span className="font-mono capitalize text-emerald-800">{v.status.replace('_', ' ')}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-[#EDF3EF]">
                <h4 className="font-display text-base font-bold text-[#0B261C] flex items-center gap-2 mb-3">
                  <UserCheck className="w-4 h-4 text-emerald-700" />
                  Cleaners & Drivers ({activeCentre.drivers.length})
                </h4>
                <div className="divide-y divide-[#EDF3EF]">
                  {activeCentre.drivers.map((d) => (
                    <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-semibold text-[#0B261C]">{d.name}</p>
                        <p className="text-[#54685E]">{d.email}</p>
                      </div>
                      <span className="font-mono text-[#4A5B52]">{d.phone || '—'}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-white border border-[#DDE7E1] rounded-xl p-6">
              <h4 className="font-display text-base font-bold text-[#0B261C] mb-3">
                Verified Collection History
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#DDE7E1] text-[#54685E]">
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 pr-3 font-medium">Area / Driver</th>
                      <th className="py-2 pr-3 font-medium text-right">Collected</th>
                      <th className="py-2 pr-3 font-medium text-right">Plastic</th>
                      <th className="py-2 font-medium text-right">Recycled</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EDF3EF]">
                    {activeCentre.history.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 pr-3 font-mono text-[#4A5B52] whitespace-nowrap">
                          {formatShortDate(h.verified_at)}
                        </td>
                        <td className="py-2.5 pr-3">
                          <p className="font-medium text-[#0B261C]">{h.region_name || '—'}</p>
                          <p className="text-[11px] text-[#64786D]">{h.driver_name || h.notes || 'DWCC Intake'}</p>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right font-semibold text-[#0B261C]">
                          {h.collected_kg} kg
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums text-right text-[#37473F]">
                          {h.plastic_kg} kg
                        </td>
                        <td className="py-2.5 font-mono tabular-nums text-right text-emerald-700 font-semibold">
                          {h.recycled_kg} kg
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
