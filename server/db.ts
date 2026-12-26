import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';

const DB_PATH = path.resolve(process.cwd(), 'plastiq.db');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const keyBuf = Buffer.from(key, 'hex');
  const derivedBuf = Buffer.from(derived, 'hex');
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS regions (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      zone TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      demo_waste_detected_kg REAL NOT NULL DEFAULT 0,
      demo_waste_cleared_kg REAL NOT NULL DEFAULT 0,
      demo_waste_pending_kg REAL NOT NULL DEFAULT 0,
      demo_reported_locations INTEGER NOT NULL DEFAULT 0,
      demo_cleared_locations INTEGER NOT NULL DEFAULT 0,
      demo_affected_area_km2 REAL NOT NULL DEFAULT 0,
      is_demo_baseline INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collection_centres (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      region_id TEXT NOT NULL REFERENCES regions(id),
      service_region_ids TEXT NOT NULL DEFAULT '[]',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      head_user_id TEXT,
      capacity_kg REAL NOT NULL DEFAULT 5000,
      waste_received_kg REAL NOT NULL DEFAULT 0,
      plastic_received_kg REAL NOT NULL DEFAULT 0,
      waste_segregated_kg REAL NOT NULL DEFAULT 0,
      waste_processed_kg REAL NOT NULL DEFAULT 0,
      waste_recycled_kg REAL NOT NULL DEFAULT 0,
      pending_waste_kg REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('creator', 'head', 'user', 'driver')),
      phone TEXT,
      region_id TEXT REFERENCES regions(id),
      centre_id TEXT REFERENCES collection_centres(id),
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id TEXT PRIMARY KEY,
      registration_no TEXT NOT NULL UNIQUE,
      vehicle_type TEXT NOT NULL,
      capacity_kg REAL NOT NULL,
      centre_id TEXT NOT NULL REFERENCES collection_centres(id),
      driver_id TEXT REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available', 'assigned', 'on_route', 'maintenance')),
      current_lat REAL NOT NULL,
      current_lng REAL NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS waste_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id),
      region_id TEXT NOT NULL REFERENCES regions(id),
      centre_id TEXT REFERENCES collection_centres(id),
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      description TEXT,
      pile_dimensions_cm TEXT,
      before_image_url TEXT NOT NULL,
      after_image_url TEXT,
      status TEXT NOT NULL DEFAULT 'Submitted' CHECK(status IN (
        'Submitted', 'Under Analysis', 'Verified', 'Pending Assignment',
        'Assigned', 'Collector On The Way', 'Collection In Progress',
        'Awaiting Verification', 'Cleared', 'Rejected'
      )),
      priority TEXT NOT NULL DEFAULT 'Medium' CHECK(priority IN ('Low', 'Medium', 'High')),
      priority_score REAL NOT NULL DEFAULT 50,
      suggested_deadline TEXT,
      estimated_qty_kg REAL NOT NULL DEFAULT 0,
      estimated_qty_range TEXT,
      actual_collected_kg REAL,
      volume_est_liters REAL,
      primary_waste_type TEXT NOT NULL DEFAULT 'Mixed Dry Waste',
      plastic_category TEXT,
      visible_object_count INTEGER NOT NULL DEFAULT 0,
      ai_confidence REAL NOT NULL DEFAULT 0,
      ai_summary TEXT,
      ai_is_demo INTEGER NOT NULL DEFAULT 0,
      ai_breakdown_json TEXT DEFAULT '[]',
      location_sensitivity TEXT NOT NULL DEFAULT 'Residential',
      verified_by TEXT REFERENCES users(id),
      verified_at TEXT,
      rejection_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_analyses (
      id TEXT PRIMARY KEY,
      report_id TEXT REFERENCES waste_reports(id) ON DELETE SET NULL,
      analysis_type TEXT NOT NULL CHECK(analysis_type IN ('ground_waste', 'aerial_hotspot')),
      region_id TEXT REFERENCES regions(id),
      image_url TEXT,
      waste_types_json TEXT NOT NULL DEFAULT '[]',
      plastic_category TEXT,
      visible_object_count INTEGER DEFAULT 0,
      estimated_qty_kg REAL DEFAULT 0,
      uncertainty_note TEXT,
      confidence_score REAL DEFAULT 0,
      priority TEXT DEFAULT 'Medium',
      raw_summary TEXT,
      is_demo_mode INTEGER NOT NULL DEFAULT 0,
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assignments (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL REFERENCES waste_reports(id) ON DELETE CASCADE,
      centre_id TEXT NOT NULL REFERENCES collection_centres(id),
      driver_id TEXT NOT NULL REFERENCES users(id),
      vehicle_id TEXT NOT NULL REFERENCES vehicles(id),
      assigned_by TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL DEFAULT 'Assigned',
      pickup_lat REAL NOT NULL,
      pickup_lng REAL NOT NULL,
      current_lat REAL NOT NULL,
      current_lng REAL NOT NULL,
      tracking_mode TEXT NOT NULL DEFAULT 'simulated' CHECK(tracking_mode IN ('simulated', 'gps')),
      actual_qty_kg REAL,
      driver_notes TEXT,
      after_image_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hotspots (
      id TEXT PRIMARY KEY,
      region_id TEXT NOT NULL REFERENCES regions(id),
      title TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_meters INTEGER NOT NULL DEFAULT 320,
      severity TEXT NOT NULL CHECK(severity IN ('Low', 'Medium', 'High')),
      source_type TEXT NOT NULL CHECK(source_type IN ('user_cluster', 'ai_suspected_aerial', 'demo_baseline')),
      estimated_kg REAL NOT NULL DEFAULT 0,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      target_role TEXT,
      region_id TEXT,
      report_id TEXT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      event_type TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS collection_history (
      id TEXT PRIMARY KEY,
      report_id TEXT REFERENCES waste_reports(id) ON DELETE SET NULL,
      centre_id TEXT NOT NULL REFERENCES collection_centres(id),
      region_id TEXT NOT NULL REFERENCES regions(id),
      driver_id TEXT REFERENCES users(id),
      vehicle_id TEXT REFERENCES vehicles(id),
      collected_kg REAL NOT NULL,
      plastic_kg REAL NOT NULL,
      recycled_kg REAL NOT NULL,
      verified_by TEXT REFERENCES users(id),
      verified_at TEXT NOT NULL DEFAULT (datetime('now')),
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS user_live_locations (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy_m REAL,
      sharing_enabled INTEGER NOT NULL DEFAULT 0,
      report_id TEXT,
      source TEXT NOT NULL DEFAULT 'gps',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  seedInitialData();
  runSafeMigrations();
}

function addColumnIfMissing(table: string, column: string, definition: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function runSafeMigrations() {
  // Add new columns safely without dropping or modifying existing records
  addColumnIfMissing('waste_reports', 'location_source', `TEXT NOT NULL DEFAULT 'manual'`);
  addColumnIfMissing('waste_reports', 'location_accuracy_m', 'REAL');
  addColumnIfMissing('waste_reports', 'location_captured_at', 'TEXT');
  addColumnIfMissing('waste_reports', 'is_demo_record', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing('waste_reports', 'idempotency_key', 'TEXT');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_waste_reports_idempotency
    ON waste_reports(idempotency_key)
    WHERE idempotency_key IS NOT NULL
  `);

  addColumnIfMissing('assignments', 'assigned_at', 'TEXT');
  addColumnIfMissing('assignments', 'expected_collection_at', 'TEXT');
  addColumnIfMissing('assignments', 'last_location_at', 'TEXT');
  addColumnIfMissing('assignments', 'live_sharing_enabled', 'INTEGER NOT NULL DEFAULT 0');

  addColumnIfMissing('vehicles', 'last_location_at', 'TEXT');

  // Backfill timestamps/flags safely on existing rows
  db.prepare(`UPDATE assignments SET assigned_at = created_at WHERE assigned_at IS NULL`).run();
  db.prepare(`UPDATE assignments SET last_location_at = updated_at WHERE last_location_at IS NULL`).run();
  db.prepare(`UPDATE assignments SET expected_collection_at = datetime(created_at, '+6 hours') WHERE expected_collection_at IS NULL`).run();
  db.prepare(`UPDATE vehicles SET last_location_at = updated_at WHERE last_location_at IS NULL`).run();

  // Clearly flag original seeded demo waste reports as DEMO DATA (preserving any user-submitted live reports)
  db.prepare(
    `UPDATE waste_reports SET is_demo_record = 1 WHERE id IN ('PLQ-BLR-2026-1001','PLQ-BLR-2026-1002','PLQ-BLR-2026-1003','PLQ-BLR-2026-1004','PLQ-BLR-2026-1005','PLQ-BLR-2026-1006')`
  ).run();

  // Update existing Super Admin demo profile name from Arjun Deshmukh (Creator) -> Naveen J (Super Admin)
  db.prepare(
    `UPDATE users SET name = 'Naveen J (Super Admin)' WHERE id = 'usr-creator' OR name LIKE '%Arjun Deshmukh%'`
  ).run();

  // Ensure notification strings refer to Super Admin rather than Creator
  db.prepare(
    `UPDATE notifications SET title = REPLACE(title, 'Creator', 'Super Admin'), message = REPLACE(message, 'Creator', 'Super Admin') WHERE title LIKE '%Creator%' OR message LIKE '%Creator%'`
  ).run();

  // Ensure Yelahanka DWCC and its Head account exist (idempotent; preserves existing centres/heads)
  const yelahankaReg = db.prepare(`SELECT id FROM regions WHERE id = 'reg-yelahanka'`).get();
  if (yelahankaReg) {
    const existingYelCentre = db.prepare(`SELECT id FROM collection_centres WHERE id = 'dwcc-yelahanka'`).get();
    if (!existingYelCentre) {
      db.prepare(`
        INSERT INTO collection_centres (
          id, name, address, region_id, service_region_ids, lat, lng,
          capacity_kg, waste_received_kg, plastic_received_kg,
          waste_segregated_kg, waste_processed_kg, waste_recycled_kg, pending_waste_kg, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
      `).run(
        'dwcc-yelahanka',
        'DWCC Yelahanka New Town',
        'Sector A Civic Utility Plot, Near Yelahanka Old Town Bus Stand, Bengaluru 560064',
        'reg-yelahanka',
        JSON.stringify(['reg-yelahanka']),
        13.1007,
        77.5963,
        5500,
        2840,
        1690,
        2590,
        2350,
        2040,
        490
      );
    }

    const existingYelHead = db.prepare(`SELECT id FROM users WHERE id = 'usr-head-yelahanka'`).get();
    if (!existingYelHead) {
      db.prepare(`
        INSERT INTO users (id, name, email, password_hash, role, phone, region_id, centre_id, active)
        VALUES (?, ?, ?, ?, 'head', ?, ?, ?, 1)
      `).run(
        'usr-head-yelahanka',
        'Srinivas Murthy (Head - Yelahanka)',
        'head.yelahanka@plastiq.ai',
        hashPassword('Head@2026'),
        '+91 98450 22004',
        'reg-yelahanka',
        'dwcc-yelahanka'
      );
      db.prepare(`UPDATE collection_centres SET head_user_id = 'usr-head-yelahanka' WHERE id = 'dwcc-yelahanka'`).run();
    }
  }

  seedTestDataset();
}

/**
 * Separate, clearly fictional QA test dataset.
 * Never overwrites or removes existing demonstration or user-submitted records.
 */
function seedTestDataset() {
  const createdAt = nowUtcIso();
  const upsertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, name, email, password_hash, role, phone, region_id, centre_id, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  upsertUser.run('usr-test-head-hennur', 'Test Head Hennur', 'test.head.hennur@plastiq.test', hashPassword('Test@2026'), 'head', '+91 00000 00101', 'reg-hennur', 'dwcc-hennur', createdAt);
  upsertUser.run('usr-test-head-krpuram', 'Test Head KR Puram', 'test.head.krpuram@plastiq.test', hashPassword('Test@2026'), 'head', '+91 00000 00102', 'reg-krpuram', 'dwcc-krpuram', createdAt);
  upsertUser.run('usr-test-citizen-01', 'Test Citizen 01', 'test.citizen01@plastiq.test', hashPassword('Test@2026'), 'user', '+91 00000 00103', 'reg-hennur', null, createdAt);
  upsertUser.run('usr-test-driver-ravi', 'Test Driver Ravi', 'test.driver.ravi@plastiq.test', hashPassword('Test@2026'), 'driver', '+91 00000 00104', 'reg-hennur', 'dwcc-hennur', createdAt);
  upsertUser.run('usr-test-driver-arun', 'Test Driver Arun', 'test.driver.arun@plastiq.test', hashPassword('Test@2026'), 'driver', '+91 00000 00105', 'reg-krpuram', 'dwcc-krpuram', createdAt);

  const upsertVehicle = db.prepare(`
    INSERT OR IGNORE INTO vehicles (id, registration_no, vehicle_type, capacity_kg, centre_id, driver_id, status, current_lat, current_lng, last_location_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?)
  `);

  upsertVehicle.run('veh-test-01', 'TEST-KA-01', 'Test Electric Auto-Tipper', 650, 'dwcc-hennur', 'usr-test-driver-ravi', 13.0504, 77.6431, createdAt, createdAt);
  upsertVehicle.run('veh-test-02', 'TEST-KA-02', 'Test Dry Waste Mini-Truck', 1500, 'dwcc-krpuram', 'usr-test-driver-arun', 13.0072, 77.6915, createdAt, createdAt);
}

function seedInitialData() {
  const existingRegions = db.prepare('SELECT COUNT(*) as count FROM regions').get() as { count: number };
  if (existingRegions.count > 0) return;

  // 1. Seed Bengaluru Regions (explicitly labeled demo baseline statistics)
  const insertRegion = db.prepare(`
    INSERT INTO regions (
      id, name, zone, center_lat, center_lng,
      demo_waste_detected_kg, demo_waste_cleared_kg, demo_waste_pending_kg,
      demo_reported_locations, demo_cleared_locations, demo_affected_area_km2, is_demo_baseline
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertRegion.run('reg-krpuram', 'KR Puram', 'Bengaluru East', 13.0098, 77.6951, 1250, 850, 400, 42, 29, 8.5);
  insertRegion.run('reg-hennur', 'Hennur', 'Bengaluru North-East', 13.0448, 77.6382, 980, 720, 260, 34, 25, 6.2);
  insertRegion.run('reg-hebbal', 'Hebbal', 'Bengaluru North', 13.0358, 77.5970, 1120, 890, 230, 38, 31, 7.1);
  insertRegion.run('reg-yelahanka', 'Yelahanka', 'Bengaluru North', 13.1007, 77.5963, 840, 610, 230, 27, 19, 9.4);
  insertRegion.run('reg-banaswadi', 'Banaswadi', 'Bengaluru East', 13.0124, 77.6518, 760, 580, 180, 25, 20, 4.8);

  // 2. Seed Collection Centres (including real field visit site at Hennur Gardens!)
  const insertCentre = db.prepare(`
    INSERT INTO collection_centres (
      id, name, address, region_id, service_region_ids, lat, lng,
      capacity_kg, waste_received_kg, plastic_received_kg,
      waste_segregated_kg, waste_processed_kg, waste_recycled_kg, pending_waste_kg, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
  `);

  insertCentre.run(
    'dwcc-hennur',
    'DWCC Hennur Gardens (Field Visit Hub)',
    'Janaki Rama Layout, Geddaalahalli, Vadarapalya, Hennur Gardens, Bengaluru 560043',
    'reg-hennur',
    JSON.stringify(['reg-hennur', 'reg-banaswadi']),
    13.0504,
    77.6431,
    6000,
    4120,
    2480,
    3790,
    3410,
    2950,
    710
  );

  insertCentre.run(
    'dwcc-krpuram',
    'DWCC KR Puram East',
    'Old Madras Road Service Lane, Near ITI Gate, KR Puram, Bengaluru 560036',
    'reg-krpuram',
    JSON.stringify(['reg-krpuram']),
    13.0072,
    77.6915,
    7500,
    5240,
    3150,
    4680,
    4290,
    3640,
    950
  );

  insertCentre.run(
    'dwcc-hebbal',
    'DWCC Hebbal & Yelahanka North',
    'Bellary Road Civic Utility Plot, Sahakarnagar Cross, Hebbal, Bengaluru 560092',
    'reg-hebbal',
    JSON.stringify(['reg-hebbal', 'reg-yelahanka']),
    13.0585,
    77.5934,
    6500,
    3890,
    2190,
    3560,
    3300,
    2890,
    590
  );

  // 3. Seed Users for all roles (Super Admin, Heads, Public Users, Drivers)
  const insertUser = db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, phone, region_id, centre_id, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertUser.run('usr-creator', 'Naveen J (Super Admin)', 'creator@plastiq.ai', hashPassword('Creator@2026'), 'creator', '+91 98450 11001', 'reg-hennur', null);
  insertUser.run('usr-head-hennur', 'Meenakshi Rao (Head - Hennur)', 'head.hennur@plastiq.ai', hashPassword('Head@2026'), 'head', '+91 98450 22001', 'reg-hennur', 'dwcc-hennur');
  insertUser.run('usr-head-krpuram', 'Prakash Gowda (Head - KR Puram)', 'head.krpuram@plastiq.ai', hashPassword('Head@2026'), 'head', '+91 98450 22002', 'reg-krpuram', 'dwcc-krpuram');
  insertUser.run('usr-head-hebbal', 'Kavitha Nair (Head - Hebbal)', 'head.hebbal@plastiq.ai', hashPassword('Head@2026'), 'head', '+91 98450 22003', 'reg-hebbal', 'dwcc-hebbal');

  insertUser.run('usr-citizen-1', 'Rohan Kulkarni', 'citizen@plastiq.ai', hashPassword('Citizen@2026'), 'user', '+91 98801 33001', 'reg-hennur', null);
  insertUser.run('usr-citizen-2', 'Ananya Shetty', 'ananya.krp@plastiq.ai', hashPassword('Citizen@2026'), 'user', '+91 98801 33002', 'reg-krpuram', null);

  insertUser.run('usr-driver-1', 'Ravi Kumar (Driver)', 'driver.ravi@plastiq.ai', hashPassword('Driver@2026'), 'driver', '+91 97402 44001', 'reg-hennur', 'dwcc-hennur');
  insertUser.run('usr-driver-2', 'Suresh Babu (Cleaner)', 'driver.suresh@plastiq.ai', hashPassword('Driver@2026'), 'driver', '+91 97402 44002', 'reg-hennur', 'dwcc-hennur');
  insertUser.run('usr-driver-3', 'Manjunath K (Driver)', 'driver.manju@plastiq.ai', hashPassword('Driver@2026'), 'driver', '+91 97402 44003', 'reg-krpuram', 'dwcc-krpuram');
  insertUser.run('usr-driver-4', 'Deepak Verma (Driver)', 'driver.deepak@plastiq.ai', hashPassword('Driver@2026'), 'driver', '+91 97402 44004', 'reg-hebbal', 'dwcc-hebbal');

  // Link heads to collection centres
  db.prepare('UPDATE collection_centres SET head_user_id = ? WHERE id = ?').run('usr-head-hennur', 'dwcc-hennur');
  db.prepare('UPDATE collection_centres SET head_user_id = ? WHERE id = ?').run('usr-head-krpuram', 'dwcc-krpuram');
  db.prepare('UPDATE collection_centres SET head_user_id = ? WHERE id = ?').run('usr-head-hebbal', 'dwcc-hebbal');

  // 4. Seed Vehicles
  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (id, registration_no, vehicle_type, capacity_kg, centre_id, driver_id, status, current_lat, current_lng)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertVehicle.run('veh-01', 'KA-03-AG-4182', 'Electric Dry Waste Auto-Tipper', 650, 'dwcc-hennur', 'usr-driver-1', 'assigned', 13.0472, 77.6409);
  insertVehicle.run('veh-02', 'KA-03-AG-5920', 'Compact Recyclables Mini-Truck', 1500, 'dwcc-hennur', 'usr-driver-2', 'available', 13.0504, 77.6431);
  insertVehicle.run('veh-03', 'KA-53-B-7714', 'Dry Waste Compactor Van', 2200, 'dwcc-krpuram', 'usr-driver-3', 'on_route', 13.0114, 77.6968);
  insertVehicle.run('veh-04', 'KA-04-D-3309', 'Electric Dry Waste Auto-Tipper', 650, 'dwcc-hebbal', 'usr-driver-4', 'available', 13.0585, 77.5934);

  // 5. Seed Realistic Waste Reports across statuses
  const insertReport = db.prepare(`
    INSERT INTO waste_reports (
      id, reporter_id, region_id, centre_id, address, lat, lng, description, pile_dimensions_cm,
      before_image_url, after_image_url, status, priority, priority_score, suggested_deadline,
      estimated_qty_kg, estimated_qty_range, actual_collected_kg, volume_est_liters,
      primary_waste_type, plastic_category, visible_object_count, ai_confidence, ai_summary,
      ai_is_demo, ai_breakdown_json, location_sensitivity, verified_by, verified_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const sampleWasteImg = '/src/assets/images/sample_waste_plastic_bottles_1797058840543.jpg';
  const sampleClearedImg = '/src/assets/images/sample_waste_cleared_site_1797058842245.jpg';

  insertReport.run(
    'PLQ-BLR-2026-1001',
    'usr-citizen-1',
    'reg-hennur',
    'dwcc-hennur',
    'Hennur Main Road, Near Geddaalahalli Bus Stop, Bengaluru',
    13.0462,
    77.6415,
    'Accumulated PET water bottles, multi-layer snack wrappers, and blue carry bags along compound wall.',
    '140x80x45',
    sampleWasteImg,
    null,
    'Pending Assignment',
    'High',
    86,
    new Date(Date.now() + 8 * 3600 * 1000).toISOString(),
    18.5,
    '14 - 23 kg (Estimate)',
    null,
    185,
    'Plastic Bottles & Packaging',
    'PET (#1) & LDPE Film (#4)',
    46,
    0.91,
    'Estimated 46 visible dry waste items dominated by clear PET bottles, snack pouches, and polyethylene bags. Estimate carries ±25% weight uncertainty without direct weighing.',
    1,
    JSON.stringify([
      { category: 'Plastic Bottles (PET)', count: 18, sharePct: 42 },
      { category: 'Food Packaging & Wrappers', count: 15, sharePct: 30 },
      { category: 'Plastic Bags (LDPE)', count: 9, sharePct: 18 },
      { category: 'Plastic Food Containers', count: 4, sharePct: 10 },
    ]),
    'Commercial Transit Corridor',
    null,
    null,
    new Date(Date.now() - 4 * 3600 * 1000).toISOString()
  );

  insertReport.run(
    'PLQ-BLR-2026-1002',
    'usr-citizen-1',
    'reg-hennur',
    'dwcc-hennur',
    '3rd Cross, Janaki Rama Layout, Vadarapalya, Hennur Gardens',
    13.0518,
    77.6455,
    'Dry cardboard cartons and plastic containers stacked near vacant corner plot.',
    '160x100x60',
    sampleWasteImg,
    null,
    'Assigned',
    'Medium',
    68,
    new Date(Date.now() + 18 * 3600 * 1000).toISOString(),
    24.0,
    '18 - 30 kg (Estimate)',
    null,
    290,
    'Mixed Dry Waste',
    'PET (#1) & Rigid PP (#5)',
    38,
    0.88,
    'Mixed recyclable dry waste with corrugated cardboard, rigid plastic tubs, and beverage bottles. Suitable for dry collection auto-tipper.',
    1,
    JSON.stringify([
      { category: 'Cardboard & Paper', count: 14, sharePct: 38 },
      { category: 'Plastic Containers', count: 12, sharePct: 32 },
      { category: 'Plastic Bottles (PET)', count: 12, sharePct: 30 },
    ]),
    'Residential',
    null,
    null,
    new Date(Date.now() - 10 * 3600 * 1000).toISOString()
  );

  insertReport.run(
    'PLQ-BLR-2026-1003',
    'usr-citizen-1',
    'reg-hennur',
    'dwcc-hennur',
    'Hennur Gardens 1st Main, Near School Gate',
    13.0429,
    77.6368,
    'Roadside plastic litter cleared by DWCC morning shift; submitted for Head verification.',
    '120x70x35',
    sampleWasteImg,
    sampleClearedImg,
    'Awaiting Verification',
    'High',
    82,
    new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
    15.0,
    '11 - 19 kg (Estimate)',
    16.4,
    150,
    'Plastic Bottles & Film',
    'PET (#1) & LDPE (#4)',
    32,
    0.9,
    'Roadside dry plastic accumulation near school frontage. Cleaner has uploaded after-cleaning photo and recorded 16.4 kg actual weighed collection.',
    1,
    JSON.stringify([
      { category: 'Plastic Bottles (PET)', count: 16, sharePct: 50 },
      { category: 'Food Packaging', count: 10, sharePct: 30 },
      { category: 'Plastic Bags', count: 6, sharePct: 20 },
    ]),
    'School / Institutional Zone',
    null,
    null,
    new Date(Date.now() - 18 * 3600 * 1000).toISOString()
  );

  insertReport.run(
    'PLQ-BLR-2026-1004',
    'usr-citizen-1',
    'reg-hennur',
    'dwcc-hennur',
    'Kothanur Cross Service Road, Hennur',
    13.0559,
    77.6481,
    'Cleared plastic bottles and packaging pile verified by Head.',
    '130x90x40',
    sampleWasteImg,
    sampleClearedImg,
    'Cleared',
    'Medium',
    64,
    new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    21.0,
    '16 - 26 kg (Estimate)',
    22.8,
    210,
    'Plastic Bottles',
    'PET (#1)',
    52,
    0.93,
    'High-purity PET bottle accumulation verified and transferred to DWCC Hennur Gardens baling unit.',
    1,
    JSON.stringify([
      { category: 'Plastic Bottles (PET)', count: 38, sharePct: 72 },
      { category: 'Plastic Containers', count: 8, sharePct: 16 },
      { category: 'Other Dry Waste', count: 6, sharePct: 12 },
    ]),
    'Commercial',
    'usr-head-hennur',
    new Date(Date.now() - 6 * 3600 * 1000).toISOString(),
    new Date(Date.now() - 32 * 3600 * 1000).toISOString()
  );

  insertReport.run(
    'PLQ-BLR-2026-1005',
    'usr-citizen-2',
    'reg-krpuram',
    'dwcc-krpuram',
    'KR Puram Hanging Bridge Service Road, East Sector',
    13.0086,
    77.6942,
    'Heavy plastic packaging and PET bottle buildup near market entrance.',
    '210x120x70',
    sampleWasteImg,
    null,
    'Collector On The Way',
    'High',
    92,
    new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
    34.5,
    '26 - 43 kg (Estimate)',
    null,
    420,
    'Plastic Packaging & Bottles',
    'PET (#1), HDPE (#2), MLP',
    74,
    0.89,
    'Dense commercial dry waste pile containing beverage bottles, HDPE jugs, and multi-layer food packaging.',
    1,
    JSON.stringify([
      { category: 'Food Packaging & Wrappers', count: 32, sharePct: 40 },
      { category: 'Plastic Bottles (PET)', count: 24, sharePct: 35 },
      { category: 'Plastic Containers (HDPE)', count: 10, sharePct: 15 },
      { category: 'Cardboard', count: 8, sharePct: 10 },
    ]),
    'Market / High-Footfall Zone',
    null,
    null,
    new Date(Date.now() - 7 * 3600 * 1000).toISOString()
  );

  insertReport.run(
    'PLQ-BLR-2026-1006',
    'usr-citizen-2',
    'reg-hebbal',
    'dwcc-hebbal',
    'Hebbal Lake Perimeter Walkway East, Bengaluru',
    13.0442,
    77.5908,
    'Discarded plastic bottles and snack bags near storm-drain inlet.',
    '110x70x35',
    sampleWasteImg,
    sampleClearedImg,
    'Cleared',
    'High',
    88,
    new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    14.0,
    '10 - 18 kg (Estimate)',
    15.2,
    145,
    'Plastic Bottles & Bags',
    'PET (#1) & LDPE (#4)',
    29,
    0.92,
    'Lake-adjacent dry plastic debris cleared prior to rainfall to prevent waterway inflow.',
    1,
    JSON.stringify([
      { category: 'Plastic Bottles (PET)', count: 16, sharePct: 55 },
      { category: 'Plastic Bags', count: 13, sharePct: 45 },
    ]),
    'Waterbody Buffer Zone',
    'usr-head-hebbal',
    new Date(Date.now() - 20 * 3600 * 1000).toISOString(),
    new Date(Date.now() - 48 * 3600 * 1000).toISOString()
  );

  // 6. Seed Active Assignments
  const insertAssignment = db.prepare(`
    INSERT INTO assignments (
      id, report_id, centre_id, driver_id, vehicle_id, assigned_by, status,
      pickup_lat, pickup_lng, current_lat, current_lng, tracking_mode, actual_qty_kg, driver_notes, after_image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'simulated', ?, ?, ?)
  `);

  insertAssignment.run(
    'asg-1002',
    'PLQ-BLR-2026-1002',
    'dwcc-hennur',
    'usr-driver-1',
    'veh-01',
    'usr-head-hennur',
    'Assigned',
    13.0518,
    77.6455,
    13.0504,
    77.6431,
    null,
    'Ready for dispatch from DWCC Hennur Gardens.',
    null
  );

  insertAssignment.run(
    'asg-1003',
    'PLQ-BLR-2026-1003',
    'dwcc-hennur',
    'usr-driver-1',
    'veh-01',
    'usr-head-hennur',
    'Awaiting Verification',
    13.0429,
    77.6368,
    13.0429,
    77.6368,
    16.4,
    'Swept and bagged 16.4 kg of dry PET and LDPE waste; weighed on centre digital scale.',
    sampleClearedImg
  );

  insertAssignment.run(
    'asg-1005',
    'PLQ-BLR-2026-1005',
    'dwcc-krpuram',
    'usr-driver-3',
    'veh-03',
    'usr-head-krpuram',
    'Collector On The Way',
    13.0086,
    77.6942,
    13.0079,
    77.6929,
    null,
    'En route via Old Madras Road service lane.',
    null
  );

  // 7. Seed Suspected Hotspots (clearly distinguishing source_type)
  const insertHotspot = db.prepare(`
    INSERT INTO hotspots (id, region_id, title, lat, lng, radius_meters, severity, source_type, estimated_kg, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertHotspot.run('hs-01', 'reg-krpuram', 'KR Puram Market Perimeter (Demo Cluster)', 13.0122, 77.6989, 420, 'High', 'user_cluster', 185, 'Recurring dry packaging buildup from repeated citizen reports (demo dataset).');
  insertHotspot.run('hs-02', 'reg-krpuram', 'Tin Factory Service Drain Edge (AI Suspected)', 12.9985, 77.6745, 360, 'High', 'ai_suspected_aerial', 140, 'AI-suspected open-lot plastic anomaly from demonstration aerial survey — requires ground check.');
  insertHotspot.run('hs-03', 'reg-hennur', 'Geddaalahalli Vacant Corner Lot (AI Suspected)', 13.0531, 77.6462, 280, 'Medium', 'ai_suspected_aerial', 95, 'Identified during aerial survey demonstration near Vadarapalya boundary.');
  insertHotspot.run('hs-04', 'reg-hebbal', 'Hebbal Flyover Service Pocket (User Cluster)', 13.0389, 77.5931, 310, 'Medium', 'user_cluster', 110, 'Multiple commuter bottle & wrapper reports along outer ring road.');
  insertHotspot.run('hs-05', 'reg-yelahanka', 'Yelahanka Old Town Freight Yard (Demo Baseline)', 13.1032, 77.5988, 390, 'Medium', 'demo_baseline', 125, 'Demo baseline monitoring zone for periodic dry waste sweeps.');

  // 8. Seed Collection History for Graphs
  const insertHistory = db.prepare(`
    INSERT INTO collection_history (id, report_id, centre_id, region_id, driver_id, vehicle_id, collected_kg, plastic_kg, recycled_kg, verified_by, verified_at, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const daysAgo = (d: number) => new Date(Date.now() - d * 86400 * 1000).toISOString();
  insertHistory.run('hist-01', 'PLQ-BLR-2026-1004', 'dwcc-hennur', 'reg-hennur', 'usr-driver-1', 'veh-01', 22.8, 17.5, 16.1, 'usr-head-hennur', daysAgo(1), 'Verified PET & rigid containers batch');
  insertHistory.run('hist-02', null, 'dwcc-hennur', 'reg-hennur', 'usr-driver-2', 'veh-02', 64.0, 41.0, 36.5, 'usr-head-hennur', daysAgo(2), 'Scheduled dry waste route - Janaki Rama Layout');
  insertHistory.run('hist-03', null, 'dwcc-hennur', 'reg-banaswadi', 'usr-driver-1', 'veh-01', 48.5, 29.0, 25.8, 'usr-head-hennur', daysAgo(3), 'Banaswadi commercial dry waste collection');
  insertHistory.run('hist-04', null, 'dwcc-krpuram', 'reg-krpuram', 'usr-driver-3', 'veh-03', 112.0, 74.0, 64.0, 'usr-head-krpuram', daysAgo(1), 'KR Puram market dry recyclables sweep');
  insertHistory.run('hist-05', null, 'dwcc-krpuram', 'reg-krpuram', 'usr-driver-3', 'veh-03', 88.5, 52.0, 46.2, 'usr-head-krpuram', daysAgo(4), 'ITI colony packaging & cardboard recovery');
  insertHistory.run('hist-06', 'PLQ-BLR-2026-1006', 'dwcc-hebbal', 'reg-hebbal', 'usr-driver-4', 'veh-04', 15.2, 12.1, 11.4, 'usr-head-hebbal', daysAgo(1), 'Hebbal lake perimeter plastic clearance');
  insertHistory.run('hist-07', null, 'dwcc-hebbal', 'reg-yelahanka', 'usr-driver-4', 'veh-04', 59.0, 34.0, 31.0, 'usr-head-hebbal', daysAgo(5), 'Yelahanka New Town dry recyclables transfer');

  // 9. Seed Notifications
  const insertNotif = db.prepare(`
    INSERT INTO notifications (id, user_id, target_role, region_id, report_id, title, message, event_type, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);

  insertNotif.run('ntf-01', 'usr-head-hennur', 'head', 'reg-hennur', 'PLQ-BLR-2026-1001', 'New High-Priority Report Received', 'Report PLQ-BLR-2026-1001 at Hennur Main Road requires vehicle and cleaner assignment.', 'new_report', new Date(Date.now() - 4 * 3600 * 1000).toISOString());
  insertNotif.run('ntf-02', 'usr-head-hennur', 'head', 'reg-hennur', 'PLQ-BLR-2026-1003', 'After-Cleaning Proof Uploaded', 'Driver Ravi Kumar uploaded after-cleaning verification for PLQ-BLR-2026-1003 (16.4 kg collected).', 'after_cleaning_uploaded', new Date(Date.now() - 2 * 3600 * 1000).toISOString());
  insertNotif.run('ntf-03', 'usr-driver-1', 'driver', 'reg-hennur', 'PLQ-BLR-2026-1002', 'New Pickup Task Assigned', 'Assigned pickup PLQ-BLR-2026-1002 at 3rd Cross, Janaki Rama Layout with vehicle KA-03-AG-4182.', 'driver_assigned', new Date(Date.now() - 5 * 3600 * 1000).toISOString());
  insertNotif.run('ntf-04', 'usr-citizen-1', 'user', 'reg-hennur', 'PLQ-BLR-2026-1004', 'Waste Collection Verified & Cleared', 'Your report PLQ-BLR-2026-1004 at Kothanur Cross has been cleared (22.8 kg verified).', 'report_completed', new Date(Date.now() - 6 * 3600 * 1000).toISOString());
  insertNotif.run('ntf-05', 'usr-creator', 'creator', 'reg-krpuram', 'PLQ-BLR-2026-1005', 'High-Priority Dispatch Active in KR Puram', 'Vehicle KA-53-B-7714 is on route to KR Puram Hanging Bridge Service Road.', 'vehicle_on_way', new Date(Date.now() - 3 * 3600 * 1000).toISOString());
}
