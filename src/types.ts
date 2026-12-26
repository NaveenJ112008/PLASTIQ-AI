export type UserRole = 'creator' | 'head' | 'user' | 'driver';

export type ReportStatus =
  | 'Submitted'
  | 'Under Analysis'
  | 'Verified'
  | 'Pending Assignment'
  | 'Assigned'
  | 'Collector On The Way'
  | 'Collection In Progress'
  | 'Awaiting Verification'
  | 'Cleared'
  | 'Rejected';

export const REPORT_STATUS_FLOW: ReportStatus[] = [
  'Submitted',
  'Under Analysis',
  'Verified',
  'Pending Assignment',
  'Assigned',
  'Collector On The Way',
  'Collection In Progress',
  'Awaiting Verification',
  'Cleared',
];

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  region_id: string | null;
  centre_id: string | null;
  centre_name?: string | null;
  authorized_region_ids: string[];
}

export interface PublicCentre {
  id: string;
  name: string;
  address: string;
  region_id: string;
  region_name?: string;
  service_region_ids: string[];
  lat: number;
  lng: number;
  status: string;
}

export interface LiveDriverLocation {
  driver_id: string;
  driver_name: string;
  driver_phone: string | null;
  driver_email: string;
  centre_id: string | null;
  centre_name: string | null;
  region_id: string | null;
  region_name: string | null;
  vehicle_id: string | null;
  vehicle_reg: string | null;
  vehicle_type: string | null;
  vehicle_status: string | null;
  active_report_id: string | null;
  active_report_status: string | null;
  active_report_address: string | null;
  pickup_lat: number | null;
  pickup_lng: number | null;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  tracking_mode: 'gps' | 'simulated' | 'unavailable';
  live_sharing_enabled: number;
  last_location_at: string | null;
}

export interface RegionStat {
  id: string;
  name: string;
  zone: string;
  center_lat: number;
  center_lng: number;
  detected_kg: number;
  cleared_kg: number;
  pending_kg: number;
  reported_locations: number;
  cleared_locations: number;
  pending_locations: number;
  affected_area_km2: number;
  active_centres?: number;
  performance_pct?: number;
  live_reports_count?: number;
  demo_baseline?: {
    detected_kg: number;
    cleared_kg: number;
    pending_kg: number;
    reported_locations: number;
    cleared_locations: number;
  };
  live_recorded?: {
    reports: number;
    cleared: number;
    pending: number;
    detected_kg: number;
    cleared_kg: number;
  };
}

export interface WasteBreakdownItem {
  category: string;
  count: number;
  sharePct: number;
}

export interface WasteAnalysisResult {
  primaryWasteType: string;
  plasticCategory: string;
  visibleObjectCount: number;
  estimatedQtyKg: number;
  estimatedQtyRange: string;
  volumeEstLiters: number | null;
  confidenceScore: number;
  suggestedPriority: 'Low' | 'Medium' | 'High';
  summary: string;
  uncertaintyNote: string;
  breakdown: WasteBreakdownItem[];
  isDemoMode: boolean;
}

export interface AerialHotspotZone {
  label: string;
  severity: 'Low' | 'Medium' | 'High';
  estimatedCoverageSqm: number;
  suspectedMaterials: string;
  confidence: number;
  recommendation: string;
}

export interface AerialAnalysisResult {
  id?: string;
  imageUrl?: string;
  summary: string;
  overallRisk: 'Low' | 'Medium' | 'High';
  suspectedZones: AerialHotspotZone[];
  disclaimer: string;
  isDemoMode: boolean;
}

export interface WasteReport {
  id: string;
  reporter_id: string;
  reporter_name?: string;
  reporter_email?: string;
  region_id: string;
  region_name?: string;
  centre_id: string | null;
  centre_name?: string;
  address: string;
  lat: number;
  lng: number;
  description: string | null;
  pile_dimensions_cm: string | null;
  before_image_url: string;
  after_image_url: string | null;
  status: ReportStatus;
  priority: 'Low' | 'Medium' | 'High';
  priority_score: number;
  suggested_deadline: string | null;
  estimated_qty_kg: number;
  estimated_qty_range: string | null;
  actual_collected_kg: number | null;
  volume_est_liters: number | null;
  primary_waste_type: string;
  plastic_category: string | null;
  visible_object_count: number;
  ai_confidence: number;
  ai_summary: string | null;
  ai_is_demo: number;
  ai_breakdown: WasteBreakdownItem[];
  location_sensitivity: string;
  assignment_id?: string | null;
  assigned_at?: string | null;
  expected_collection_at?: string | null;
  driver_id?: string | null;
  driver_name?: string | null;
  driver_phone?: string | null;
  vehicle_id?: string | null;
  vehicle_reg?: string | null;
  vehicle_type?: string | null;
  tracking_mode?: 'simulated' | 'gps' | null;
  driver_lat?: number | null;
  driver_lng?: number | null;
  driver_last_location_at?: string | null;
  driver_live_sharing?: number | null;
  driver_notes?: string | null;
  location_source?: string | null;
  location_accuracy_m?: number | null;
  location_captured_at?: string | null;
  is_demo_record?: number;
  centre_lat?: number | null;
  centre_lng?: number | null;
  centre_address?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
  verified_at: string | null;
}

export interface CollectionCentre {
  id: string;
  name: string;
  address: string;
  region_id: string;
  region_name?: string;
  service_region_ids: string[];
  lat: number;
  lng: number;
  head_user_id: string | null;
  head_name?: string | null;
  head_email?: string | null;
  capacity_kg: number;
  waste_received_kg: number;
  plastic_received_kg: number;
  waste_segregated_kg: number;
  waste_processed_kg: number;
  waste_recycled_kg: number;
  pending_waste_kg: number;
  status: string;
  vehicles: VehicleItem[];
  drivers: DriverSummary[];
  history: CollectionHistoryItem[];
}

export interface VehicleItem {
  id: string;
  registration_no: string;
  vehicle_type: string;
  capacity_kg: number;
  centre_id: string;
  centre_name?: string;
  driver_id: string | null;
  driver_name?: string | null;
  status: 'available' | 'assigned' | 'on_route' | 'maintenance';
  current_lat: number;
  current_lng: number;
}

export interface DriverSummary {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  centre_id?: string | null;
  centre_name?: string | null;
  active: number;
  active_tasks?: number;
  completed_tasks?: number;
}

export interface CollectionHistoryItem {
  id: string;
  report_id: string | null;
  centre_id: string;
  region_id: string;
  region_name?: string;
  driver_name?: string;
  collected_kg: number;
  plastic_kg: number;
  recycled_kg: number;
  verified_at: string;
  notes: string | null;
}

export interface HotspotItem {
  id: string;
  region_id: string;
  region_name?: string;
  title: string;
  lat: number;
  lng: number;
  radius_meters: number;
  severity: 'Low' | 'Medium' | 'High';
  source_type: 'user_cluster' | 'ai_suspected_aerial' | 'demo_baseline';
  estimated_kg: number;
  notes: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string | null;
  target_role: string | null;
  region_id: string | null;
  report_id: string | null;
  title: string;
  message: string;
  event_type: string;
  is_read: number;
  created_at: string;
}

export interface AnalyticsPayload {
  regionComparison: Array<{
    regionId: string;
    region: string;
    detectedKg: number;
    clearedKg: number;
    pendingKg: number;
    reportedLocations: number;
    clearedLocations: number;
    affectedAreaKm2: number;
  }>;
  monthlyTrends: Array<{
    month: string;
    detectedKg: number;
    collectedKg: number;
    recycledKg: number;
  }>;
  weeklyProgress: Array<{
    day: string;
    reportedKg: number;
    clearedKg: number;
  }>;
  plasticDistribution: Array<{ name: string; value: number }>;
  accumulationPrediction: Array<{
    window: string;
    estimatedAccumulationKg: number;
    projectedWithDispatchKg: number;
  }>;
  centreComparison: Array<{
    id: string;
    name: string;
    waste_received_kg: number;
    plastic_received_kg: number;
    waste_segregated_kg: number;
    waste_processed_kg: number;
    waste_recycled_kg: number;
    pending_waste_kg: number;
    capacity_kg: number;
  }>;
  driverPerformance: Array<{
    id: string;
    name: string;
    total_assignments: number;
    completed: number;
    collected_kg: number;
  }>;
  predictionDisclaimer: string;
}

export const ASSETS = {
  heroDwcc: '/src/assets/images/hero_bengaluru_dwcc_1797058839088.jpg',
  fieldVisitSorting: '/src/assets/images/field_visit_dwcc_sorting_1797058840631.jpg',
  sampleWaste: '/src/assets/images/sample_waste_plastic_bottles_1797058840543.jpg',
  sampleCleared: '/src/assets/images/sample_waste_cleared_site_1797058842245.jpg',
  aerialHotspot: '/src/assets/images/aerial_hotspot_bengaluru_1797058841937.jpg',
} as const;
