import { ArrowLeft, MapPin, ArrowRight } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ASSETS } from '../types';

interface FieldVisitPageProps {
  onBack: () => void;
  onOpenAuth: () => void;
}

const OBSERVATIONS = [
  {
    index: '01',
    problem: 'Manual Waste Segregation Bottlenecks',
    observation:
      'Mixed dry waste arriving at the centre requires intensive manual sorting across PET bottles, LDPE bags, multi-layer food packaging, paper, and cardboard before baling or transfer.',
    solution:
      'PLASTIQ AI performs pre-collection visual categorization via Gemini Vision when citizens report piles, flagging dominant plastic fractions (PET, LDPE, rigid containers, cardboard) so DWCC teams can plan sorting capacity before trucks arrive.',
  },
  {
    index: '02',
    problem: 'Large Quantities of Stored Dry Waste',
    observation:
      'High daily inflow of bulky dry recyclables rapidly consumes floor space inside covered sorting bays, creating storage pressure whenever transfer schedules fall behind intake.',
    solution:
      'Smart Collection Centre Management tracks received, segregated, processed, recycled, and pending tonnage against each facility’s storage capacity in real time, giving Heads and the Super Admin early capacity visibility.',
  },
  {
    index: '03',
    problem: 'High Volume of Plastic & Packaging Waste',
    observation:
      'Single-use beverage bottles, carry bags, and lightweight food wrappers represent a disproportionately visible share of roadside accumulation and take up large loose volume during transit.',
    solution:
      'AI image analysis estimates visible object counts, approximate loose volume (using optional pile dimensions), and plastic sub-categories, prioritizing high-plastic sites near drains, markets, and schools.',
  },
  {
    index: '04',
    problem: 'Collection & Transportation Coordination',
    observation:
      'Dispatching collection auto-tippers and mini-trucks across scattered layouts without centralized coordinates or route order leads to missed corners, delayed pickups, and uneven driver workloads.',
    solution:
      'Heads assign specific vehicles and cleaners directly from geotagged reports; drivers receive a focused task interface with Google Maps route navigation from pickup site back to the DWCC.',
  },
  {
    index: '05',
    problem: 'Waste Handling & Storage Accountability',
    observation:
      'Without digital handoff records connecting street pickup to facility intake, it is difficult to compare estimated street accumulations with actual weighed recovery at the centre.',
    solution:
      'Drivers enter actual weighed quantities and upload after-cleaning photographs; Heads must inspect before-and-after evidence before marking a site Cleared and crediting centre intake records.',
  },
  {
    index: '06',
    problem: 'Need for Structured Monitoring & Reporting',
    observation:
      'Neighborhood-level waste hotspots and clearance rates are hard to evaluate across areas without unified historical records, geospatial mapping, and transparent public feedback.',
    solution:
      'PLASTIQ AI unites citizen reporting, role-restricted satellite/aerial hotspot monitoring, area-wise pollution graphs, and downloadable CSV operational reports across Bengaluru wards.',
  },
];

export function FieldVisitPage({ onBack, onOpenAuth }: FieldVisitPageProps) {
  return (
    <div className="min-h-screen bg-[#F6F9F7] text-[#141D19]">
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#DDE7E1]">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button type="button" onClick={onBack} className="cursor-pointer whitespace-nowrap shrink-0">
            <BrandLogo variant="dark" />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#37473F]">
            <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 hover:text-[#0B261C] cursor-pointer whitespace-nowrap shrink-0">
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </button>
            <a href="#site-context" className="hover:text-[#0B261C] whitespace-nowrap shrink-0">Site Context</a>
            <a href="#observations" className="hover:text-[#0B261C] whitespace-nowrap shrink-0">Observed Challenges</a>
            <a href="#transparency" className="hover:text-[#0B261C] whitespace-nowrap shrink-0">Scope Note</a>
          </nav>

          <button
            type="button"
            onClick={onOpenAuth}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#0B261C] hover:bg-[#11382A] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Platform
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-12 space-y-12">
        {/* Hero Card */}
        <section id="site-context" className="bg-white border border-[#DDE7E1] rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-between gap-6">
            <div>
              <p className="text-xs font-mono text-emerald-700 mb-3">
                Engineering Design & Technology (IDT) College Field Visit Documentation
              </p>
              <h1
                className="font-display font-bold text-[#0B261C] leading-tight mb-4"
                style={{ fontSize: 'clamp(1.85rem, 3vw, 2.65rem)', textWrap: 'balance' }}
              >
                Dry Waste Collection Centre, Hennur Gardens, Bengaluru
              </h1>
              <p className="text-sm text-[#4A5B52] leading-relaxed mb-4">
                The architecture of PLASTIQ AI was designed directly around operational challenges observed during a real-world engineering field visit to a municipal Dry Waste Collection Centre (DWCC) in North-East Bengaluru.
              </p>
              <div className="pt-4 border-t border-[#EDF3EF] flex items-start gap-2.5 text-sm text-[#141D19]">
                <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong>Visited Location:</strong> Dry Waste Collection Centre, Janaki Rama Layout, Geddaalahalli, Vadarapalya, Hennur Gardens, Bengaluru, Karnataka.
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onOpenAuth}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#0B261C] hover:bg-[#11382A] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Inspect DWCC Hennur Gardens in App
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 min-h-[280px] bg-[#0B261C]">
            <img
              src={ASSETS.fieldVisitSorting}
              alt="Segregated PET plastic bottles and cardboard bales inside a Bengaluru Dry Waste Collection Centre"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </section>

        {/* Six Observed Challenges & System Responses */}
        <section id="observations" className="space-y-6">
          <div>
            <p className="text-xs font-mono text-emerald-700 mb-1.5">Problem-to-System Mapping</p>
            <h2 className="font-display text-2xl font-bold text-[#0B261C]">
              Six Field Challenges & How PLASTIQ AI Addresses Each
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {OBSERVATIONS.map((item) => (
              <article
                key={item.index}
                className="bg-white border border-[#DDE7E1] rounded-xl p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <p className="font-mono text-xs font-semibold text-emerald-700 mb-2">
                    {item.index}. {item.problem}
                  </p>
                  <p className="text-sm text-[#4A5B52] leading-relaxed mb-4">
                    <span className="font-semibold text-[#141D19]">Field Challenge: </span>
                    {item.observation}
                  </p>
                </div>
                <div className="pt-4 border-t border-[#EDF3EF]">
                  <p className="text-sm text-[#141D19] leading-relaxed">
                    <span className="font-semibold text-emerald-800">PLASTIQ AI Response: </span>
                    {item.solution}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Academic & Data Integrity Note */}
        <section id="transparency" className="bg-[#0B261C] text-white rounded-xl p-8">
          <p className="text-xs font-mono text-emerald-300 mb-2">Methodological Transparency Note</p>
          <h3 className="font-display text-xl font-bold mb-2">
            No Fabricated Field Measurements or Interview Findings
          </h3>
          <p className="text-sm text-[#CBE0D6] leading-relaxed max-w-4xl">
            In keeping with engineering ethics and academic accuracy, this page summarizes qualitative operational themes observed at the Hennur Gardens DWCC without fabricating unrecorded tonnage measurements, worker interview transcripts, or survey quotes. All numerical charts and regional totals shown in the live dashboards are explicitly marked as demonstration baseline datasets combined with live user submissions recorded inside the application database.
          </p>
        </section>
      </main>
    </div>
  );
}
