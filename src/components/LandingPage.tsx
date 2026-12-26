import { useState } from 'react';
import { ArrowRight, Camera, CheckCircle2, MapPin, ShieldCheck, Truck, BarChart3, Layers } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ASSETS, RegionStat } from '../types';

interface LandingPageProps {
  regions: RegionStat[];
  activeCentres: number;
  onOpenAuth: (presetEmail?: string) => void;
  onOpenFieldVisit: () => void;
}

const WORKFLOW_STEPS = [
  {
    num: '01',
    title: 'Capture & Geotag',
    desc: 'Citizens upload a photograph with camera or file upload and attach verified GPS or map-pinned coordinates.',
  },
  {
    num: '02',
    title: 'AI Dry-Waste Estimation',
    desc: 'Gemini Vision identifies visible PET bottles, packaging, bags, and cardboard with explicit estimation uncertainty ranges.',
  },
  {
    num: '03',
    title: 'DWCC Dispatch & Routing',
    desc: 'Assigned collection centre Heads review AI evidence, prioritize hotspots, and dispatch a cleaner and vehicle.',
  },
  {
    num: '04',
    title: 'Verified Clearance',
    desc: 'Drivers upload after-cleaning photos and actual weighed quantities; Heads verify clearance and update regional analytics.',
  },
];

const ROLE_PORTALS = [
  {
    title: 'Super Admin Dashboard',
    role: 'Super Admin · Naveen J',
    email: 'creator@plastiq.ai',
    summary: 'City-wide oversight of all regions, Head accounts, collection centres, vehicles, live location monitoring, satellite monitoring, and report exports.',
  },
  {
    title: 'Head Dashboard',
    role: 'DWCC Manager (Hennur Gardens)',
    email: 'head.hennur@plastiq.ai',
    summary: 'Scoped strictly to assigned Dry Waste Collection Centre, service areas, dispatch assignment, and before/after verification.',
  },
  {
    title: 'Public User Dashboard',
    role: 'Citizen Reporter',
    email: 'citizen@plastiq.ai',
    summary: 'Submit AI-analyzed waste reports, track 10-stage clearance progress, view after-cleaning proof, and inspect local area metrics.',
  },
  {
    title: 'Driver Task Interface',
    role: 'Restricted Field Cleaner View',
    email: 'driver.ravi@plastiq.ai',
    summary: 'Focused pickup queue with route navigation, simulated or live GPS updates, and after-cleaning evidence submission.',
  },
];

export function LandingPage({ regions, activeCentres, onOpenAuth, onOpenFieldVisit }: LandingPageProps) {
  const [selectedRegionId, setSelectedRegionId] = useState<string>(regions[0]?.id || 'reg-krpuram');
  const activeRegion = regions.find((r) => r.id === selectedRegionId) || regions[0];

  const totalDetected = regions.reduce((sum, r) => sum + r.detected_kg, 0);
  const totalCleared = regions.reduce((sum, r) => sum + r.cleared_kg, 0);
  const totalPending = regions.reduce((sum, r) => sum + r.pending_kg, 0);
  const totalLocations = regions.reduce((sum, r) => sum + r.reported_locations, 0);

  return (
    <div className="min-h-screen bg-[#F6F9F7] text-[#141D19]">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#DDE7E1]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo variant="dark" />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#37473F]">
            <a href="#workflow" className="hover:text-[#0B261C] transition-colors whitespace-nowrap shrink-0">
              Workflow
            </a>
            <a href="#regions" className="hover:text-[#0B261C] transition-colors whitespace-nowrap shrink-0">
              Bengaluru Data
            </a>
            <a href="#portals" className="hover:text-[#0B261C] transition-colors whitespace-nowrap shrink-0">
              Portals
            </a>
            <button
              type="button"
              onClick={onOpenFieldVisit}
              className="hover:text-[#0B261C] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Field Visit
            </button>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth()}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#0B261C] hover:bg-[#11382A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="bg-[#0B261C] text-white">
        <div className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between gap-8">
              <div>
                <p className="text-xs font-mono text-emerald-300 tracking-wide mb-4">
                  Bengaluru Dry Waste Collection Intelligence · Detect. Report. Collect. Restore.
                </p>
                <h1
                  className="font-display font-bold tracking-tight text-white leading-[1.08] mb-5"
                  style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
                >
                  Intelligent dry waste detection, dispatch, and regional restoration.
                </h1>
                <p className="text-[#C6D8CF] text-base leading-relaxed max-w-xl">
                  PLASTIQ AI connects Bengaluru citizens, Dry Waste Collection Centre managers, field drivers, and city administrators in a single verified workflow — from Gemini Vision estimation to after-cleaning proof and regional pollution analytics.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => onOpenAuth('citizen@plastiq.ai')}
                  className="inline-flex items-center gap-2 px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Live Workspace
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenFieldVisit}
                  className="inline-flex items-center gap-2 px-5 py-3 border border-white/25 hover:border-white/50 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Read Hennur DWCC Field Visit
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] rounded-xl overflow-hidden border border-white/15 bg-[#11382A]">
                <img
                  src={ASSETS.heroDwcc}
                  alt="Modern Bengaluru Dry Waste Collection Centre sorting facility"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5">
                  <p className="text-xs font-mono text-emerald-300">
                    IDT Engineering Design Project · Bengaluru, Karnataka
                  </p>
                  <p className="text-sm text-white/95 mt-1">
                    Grounded in field observations at Janaki Rama Layout, Geddaalahalli, Vadarapalya, Hennur Gardens DWCC.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4-column full-width KPI strip below the hero split */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 mt-12 pt-8 border-t border-white/15">
            <div>
              <p className="text-xs text-[#9BB7A9]">Monitored Dry Waste (Demo + Live)</p>
              <p className="font-mono tabular-nums text-2xl lg:text-3xl font-semibold text-white mt-1">
                {totalDetected.toLocaleString('en-IN')} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9BB7A9]">Verified Cleared</p>
              <p className="font-mono tabular-nums text-2xl lg:text-3xl font-semibold text-emerald-400 mt-1">
                {totalCleared.toLocaleString('en-IN')} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9BB7A9]">Pending Collection</p>
              <p className="font-mono tabular-nums text-2xl lg:text-3xl font-semibold text-amber-300 mt-1">
                {totalPending.toLocaleString('en-IN')} kg
              </p>
            </div>
            <div>
              <p className="text-xs text-[#9BB7A9]">Active Hubs & Tracked Sites</p>
              <p className="font-mono tabular-nums text-2xl lg:text-3xl font-semibold text-white mt-1">
                {activeCentres} DWCCs · {totalLocations} sites
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow" className="max-w-7xl mx-auto px-6 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-mono text-emerald-700 mb-2">End-to-End Accountability</p>
            <h2 className="font-display text-3xl font-bold text-[#0B261C] tracking-tight">
              From citizen report to verified restoration in 10 tracked statuses.
            </h2>
          </div>
          <p className="text-sm text-[#4A5B52] max-w-md">
            Every photograph is analyzed transparently with visual estimate ranges, dispatched to the responsible collection centre, and verified with after-cleaning proof.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {WORKFLOW_STEPS.map((step) => (
            <div
              key={step.num}
              className="bg-white border border-[#DDE7E1] rounded-xl p-6 flex flex-col justify-between gap-4"
            >
              <div>
                <p className="font-mono text-xs text-emerald-700 font-semibold mb-3">{step.num}</p>
                <h3 className="font-display text-lg font-semibold text-[#0B261C] mb-2">{step.title}</h3>
                <p className="text-sm text-[#4A5B52] leading-relaxed">{step.desc}</p>
              </div>
              <div className="pt-3 border-t border-[#EDF3EF] text-xs text-[#64786D] font-mono">
                {step.num === '01' && 'Camera / GPS / Pin'}
                {step.num === '02' && 'Gemini Vision Estimate'}
                {step.num === '03' && 'Head & Driver Dispatch'}
                {step.num === '04' && 'Before/After Verification'}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Bengaluru Regional Pollution Preview */}
      <section id="regions" className="bg-white border-y border-[#DDE7E1]">
        <div className="max-w-7xl mx-auto px-6 py-16">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-8">
            <div>
              <p className="text-xs font-mono text-emerald-700 mb-2">Regional Pollution Snapshot · Demo Baseline + Live Records</p>
              <h2 className="font-display text-3xl font-bold text-[#0B261C] tracking-tight">
                Bengaluru Area-Wise Waste Statistics
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EDF3EF] rounded-lg">
              {regions.map((reg) => (
                <button
                  key={reg.id}
                  type="button"
                  onClick={() => setSelectedRegionId(reg.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selectedRegionId === reg.id
                      ? 'bg-[#0B261C] text-white'
                      : 'text-[#37473F] hover:text-[#0B261C]'
                  }`}
                >
                  {reg.name}
                </button>
              ))}
            </div>
          </div>

          {activeRegion && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-7 bg-[#F6F9F7] border border-[#DDE7E1] rounded-xl p-6 lg:p-8 flex flex-col justify-between gap-6">
                <div>
                  <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#DDE7E1]">
                    <div>
                      <h3 className="font-display text-2xl font-bold text-[#0B261C]">{activeRegion.name}</h3>
                      <p className="text-xs text-[#54685E] mt-0.5">
                        {activeRegion.zone} · Est. Affected Area: {activeRegion.affected_area_km2} km² · Demo Baseline + Live DB
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-sm font-semibold text-emerald-700">
                      {activeRegion.detected_kg > 0
                        ? `${Math.round((activeRegion.cleared_kg / activeRegion.detected_kg) * 100)}% Cleared`
                        : '0%'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 mt-6">
                    <div>
                      <p className="text-xs text-[#54685E]">Waste Detected</p>
                      <p className="font-mono tabular-nums text-2xl font-semibold text-[#0B261C] mt-1">
                        {activeRegion.detected_kg.toLocaleString('en-IN')} kg
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#54685E]">Waste Cleared</p>
                      <p className="font-mono tabular-nums text-2xl font-semibold text-emerald-700 mt-1">
                        {activeRegion.cleared_kg.toLocaleString('en-IN')} kg
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#54685E]">Waste Pending</p>
                      <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
                        {activeRegion.pending_kg.toLocaleString('en-IN')} kg
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#54685E]">Reported Locations</p>
                      <p className="font-mono tabular-nums text-xl font-semibold text-[#0B261C] mt-1">
                        {activeRegion.reported_locations}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#54685E]">Cleared Locations</p>
                      <p className="font-mono tabular-nums text-xl font-semibold text-emerald-700 mt-1">
                        {activeRegion.cleared_locations}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#54685E]">Pending Locations</p>
                      <p className="font-mono tabular-nums text-xl font-semibold text-amber-700 mt-1">
                        {activeRegion.pending_locations}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#DDE7E1] text-xs text-[#54685E] flex flex-wrap items-center justify-between gap-3">
                  <span>
                    Note: Baseline figures represent labeled demonstration data combined with live database reports.
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAuth('creator@plastiq.ai')}
                    className="text-[#0B261C] font-semibold hover:text-emerald-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    Open Full Satellite Analytics <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="lg:col-span-5 flex flex-col gap-4">
                <div className="bg-[#0B261C] text-white rounded-xl p-6 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <p className="text-xs font-mono text-emerald-300 mb-2">Role-Isolated Platform Capabilities</p>
                    <h3 className="font-display text-xl font-bold mb-3">Built for real DWCC operations</h3>
                    <ul className="space-y-3 text-sm text-[#CBE0D6]">
                      <li className="flex items-start gap-2.5">
                        <Camera className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>Camera capture & Gemini AI dry waste categorization with honest mass estimates.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Layers className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>Satellite & aerial hotspot monitoring strictly restricted to Super Admin and Head accounts.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <Truck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>Driver route guidance, vehicle tracking, and verified before/after cleaning evidence.</span>
                      </li>
                      <li className="flex items-start gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <span>Backend-enforced role-based access control backed by persistent SQLite storage.</span>
                      </li>
                    </ul>
                  </div>
                  <div className="pt-3 border-t border-white/15 flex items-center justify-between text-xs text-[#9BB7A9]">
                    <span>Dry Waste Collection Hubs · Bengaluru</span>
                    <BarChart3 className="w-4 h-4 text-emerald-400" />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Role Portals Section */}
      <section id="portals" className="max-w-7xl mx-auto px-6 py-16">
        <div className="mb-10">
          <p className="text-xs font-mono text-emerald-700 mb-2">Instant Demonstration Access</p>
          <h2 className="font-display text-3xl font-bold text-[#0B261C] tracking-tight">
            Three main dashboards and one restricted driver task view.
          </h2>
          <p className="text-sm text-[#4A5B52] mt-2 max-w-2xl">
            Sign in with any pre-seeded demo account below to test full end-to-end workflows — submit a report as a Public User, assign a vehicle as the Hennur Head, complete pickup as Driver Ravi, and verify analytics as the Super Admin.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {ROLE_PORTALS.map((portal) => (
            <div
              key={portal.email}
              className="bg-white border border-[#DDE7E1] rounded-xl p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <p className="text-xs font-mono text-emerald-700 mb-1.5">{portal.role}</p>
                <h3 className="font-display text-lg font-bold text-[#0B261C] mb-2">{portal.title}</h3>
                <p className="text-sm text-[#4A5B52] leading-relaxed">{portal.summary}</p>
              </div>
              <div className="pt-4 border-t border-[#EDF3EF]">
                <p className="text-xs font-mono text-[#54685E] truncate mb-3">{portal.email}</p>
                <button
                  type="button"
                  onClick={() => onOpenAuth(portal.email)}
                  className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#0B261C] hover:bg-[#11382A] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                >
                  {portal.title.startsWith('Super Admin')
                    ? 'Super Admin Login'
                    : `Sign In as ${portal.title.split(' ')[0]}`}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Field Visit Teaser */}
      <section className="max-w-7xl mx-auto px-6 pb-16">
        <div className="bg-white border border-[#DDE7E1] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-5 min-h-[240px]">
            <img
              src={ASSETS.fieldVisitSorting}
              alt="Dry Waste Collection Centre sorting area in Bengaluru"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="lg:col-span-7 p-8 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-mono text-emerald-700 mb-2">Engineering Design & Technology (IDT) Field Study</p>
              <h2 className="font-display text-2xl font-bold text-[#0B261C] mb-3">
                Field Visit Insights: Dry Waste Collection Centre, Hennur Gardens
              </h2>
              <p className="text-sm text-[#4A5B52] leading-relaxed">
                Designed around direct observations from the Dry Waste Collection Centre at Janaki Rama Layout, Geddaalahalli, Vadarapalya, Hennur Gardens, Bengaluru — addressing manual segregation pressure, stored plastic and packaging volume, collection logistics, and structured reporting gaps.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenFieldVisit}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                Explore Field Visit Insights
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#54685E] inline-flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-700" />
                Hennur Gardens, Bengaluru 560043
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#DDE7E1] bg-white">
        <div className="max-w-7xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#54685E]">
          <div className="flex items-center gap-3">
            <BrandLogo variant="dark" size="sm" />
            <span>·</span>
            <span>Detect. Report. Collect. Restore.</span>
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={onOpenFieldVisit} className="hover:text-[#0B261C] cursor-pointer">
              Field Visit Insights
            </button>
            <button type="button" onClick={() => onOpenAuth()} className="hover:text-[#0B261C] cursor-pointer">
              Platform Login
            </button>
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
              Bengaluru DWCC Network
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
