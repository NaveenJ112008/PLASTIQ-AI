import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { db, initDatabase, hashPassword, verifyPassword, hashToken, nowUtcIso } from './server/db.ts';
import { analyzeWasteImageWithGemini, analyzeAerialImageWithGemini } from './server/gemini.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '15mb' }));

// Ensure uploads directory exists for user/driver photos
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
app.use('/uploads', express.static(UPLOADS_DIR));

interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'creator' | 'head' | 'user' | 'driver';
  phone: string | null;
  region_id: string | null;
  centre_id: string | null;
  active: number;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

function isValidLatLng(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

function formatIstTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const trimmed = String(iso).trim();
  const normalized = trimmed.includes('T')
    ? /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)
      ? trimmed
      : `${trimmed}Z`
    : `${trimmed.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return String(iso);
  const datePart = d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart.replace(/\bam\b/i, 'AM').replace(/\bpm\b/i, 'PM')} IST`;
}

function verifyImageMagicBytes(buf: Buffer, mimeSubType: string): boolean {
  if (buf.length < 12) return false;
  if (mimeSubType === 'png') {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mimeSubType === 'jpeg' || mimeSubType === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeSubType === 'webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

class BadRequestError extends Error {
  statusCode = 400;
}

function validateImageDataUrl(dataUrl: unknown, options?: { allowAssetPath?: boolean }): { kind: 'asset'; url: string } | { kind: 'base64'; ext: string; buffer: Buffer } {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw new BadRequestError('A valid image file (PNG, JPEG, or WebP) is required.');
  }
  const trimmed = dataUrl.trim();
  if (options?.allowAssetPath && (trimmed.startsWith('/src/assets/images/') || trimmed.startsWith('/uploads/'))) {
    if (trimmed.includes('..')) {
      throw new BadRequestError('Invalid image asset path.');
    }
    return { kind: 'asset', url: trimmed };
  }
  const match = trimmed.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new BadRequestError('Unsupported or invalid image format. Only PNG, JPEG, and WebP images are allowed.');
  }
  const subType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0) {
    throw new BadRequestError('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new BadRequestError('Image file exceeds the 8 MB maximum size limit.');
  }
  if (!verifyImageMagicBytes(buffer, subType)) {
    throw new BadRequestError('Image file contents do not match a valid PNG, JPEG, or WebP image.');
  }
  return { kind: 'base64', ext: subType === 'jpeg' ? 'jpg' : subType, buffer };
}

function saveBase64Image(dataUrl: string, prefix: string, options?: { allowAssetPath?: boolean }): string {
  const validated = validateImageDataUrl(dataUrl, options);
  if (validated.kind === 'asset') {
    return validated.url;
  }
  const filename = `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}.${validated.ext}`;
  const targetPath = path.resolve(UPLOADS_DIR, filename);
  if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
    throw new BadRequestError('Invalid file path.');
  }
  fs.writeFileSync(targetPath, validated.buffer);
  return `/uploads/${filename}`;
}

function getHeadAuthorizedRegions(user: AuthUser): string[] {
  if (user.role === 'creator') {
    const rows = db.prepare('SELECT id FROM regions').all() as { id: string }[];
    return rows.map((r) => r.id);
  }
  if (user.role === 'head' && user.centre_id) {
    const centre = db
      .prepare('SELECT region_id, service_region_ids FROM collection_centres WHERE id = ?')
      .get(user.centre_id) as { region_id: string; service_region_ids: string } | undefined;
    if (centre) {
      try {
        const parsed = JSON.parse(centre.service_region_ids || '[]');
        const set = new Set<string>([centre.region_id, ...(Array.isArray(parsed) ? parsed : [])]);
        return Array.from(set);
      } catch {
        return [centre.region_id];
      }
    }
  }
  return user.region_id ? [user.region_id] : [];
}

interface SseClient {
  id: string;
  user: AuthUser;
  res: Response;
}

const sseClients = new Set<SseClient>();

function broadcastEvent(
  eventName: string,
  payload: Record<string, unknown>,
  filter?: { roles?: Array<AuthUser['role']>; userIds?: string[]; regionId?: string | null; centreId?: string | null }
) {
  const frame = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      if (filter) {
        const u = client.user;
        if (u.role === 'creator') {
          // Super Admin receives all platform operational events
        } else {
          const matchUser = filter.userIds?.includes(u.id);
          const matchRole = filter.roles?.includes(u.role);
          const matchCentre = filter.centreId && u.centre_id === filter.centreId;
          const matchRegion =
            filter.regionId &&
            (u.role === 'head' ? getHeadAuthorizedRegions(u).includes(filter.regionId) : u.region_id === filter.regionId);
          if (!matchUser && !(matchRole && (matchCentre || matchRegion || (!filter.centreId && !filter.regionId)))) {
            continue;
          }
        }
      }
      client.res.write(frame);
    } catch {
      sseClients.delete(client);
    }
  }
}

function createNotification(params: {
  userId?: string | null;
  targetRole?: string | null;
  regionId?: string | null;
  reportId?: string | null;
  title: string;
  message: string;
  eventType: string;
}) {
  const id = `ntf-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  db.prepare(`
    INSERT INTO notifications (id, user_id, target_role, region_id, report_id, title, message, event_type, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    params.userId ?? null,
    params.targetRole ?? null,
    params.regionId ?? null,
    params.reportId ?? null,
    params.title,
    params.message,
    params.eventType,
    nowUtcIso()
  );
  broadcastEvent(
    'notification:created',
    { id, reportId: params.reportId ?? null, eventType: params.eventType },
    {
      userIds: params.userId ? [params.userId] : undefined,
      roles: params.targetRole ? [params.targetRole as AuthUser['role']] : undefined,
      regionId: params.regionId ?? null,
    }
  );
}

function computePriorityScore(params: {
  estimatedQtyKg: number;
  wasteCategory: string;
  locationSensitivity: string;
  regionId: string;
  hoursSinceReport?: number;
}): { priority: 'Low' | 'Medium' | 'High'; score: number; suggestedDeadline: string } {
  let score = 20;
  // Quantity weight
  score += Math.min(30, params.estimatedQtyKg * 1.1);
  // Waste category weight (non-biodegradable PET/MLP higher)
  const cat = (params.wasteCategory || '').toLowerCase();
  if (cat.includes('pet') || cat.includes('plastic') || cat.includes('packaging') || cat.includes('mlp')) {
    score += 18;
  } else {
    score += 8;
  }
  // Location sensitivity
  const sens = (params.locationSensitivity || '').toLowerCase();
  if (sens.includes('school') || sens.includes('water') || sens.includes('lake') || sens.includes('hospital') || sens.includes('market')) {
    score += 18;
  } else if (sens.includes('commercial') || sens.includes('transit')) {
    score += 12;
  } else {
    score += 6;
  }
  // Report frequency & historical accumulation in region
  const recentCount = db
    .prepare(`SELECT COUNT(*) as c FROM waste_reports WHERE region_id = ? AND status != 'Cleared' AND status != 'Rejected'`)
    .get(params.regionId) as { c: number };
  score += Math.min(14, recentCount.c * 3);
  if (params.hoursSinceReport) {
    score += Math.min(10, params.hoursSinceReport * 0.5);
  }

  const finalScore = Math.min(99, Math.round(score));
  const priority: 'Low' | 'Medium' | 'High' = finalScore >= 72 ? 'High' : finalScore >= 45 ? 'Medium' : 'Low';
  const deadlineHours = priority === 'High' ? 8 : priority === 'Medium' ? 24 : 48;
  const suggestedDeadline = new Date(Date.now() + deadlineHours * 3600 * 1000).toISOString();

  return { priority, score: finalScore, suggestedDeadline };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const tokenHash = hashToken(token);
  const session = db
    .prepare(
      `SELECT s.user_id, s.expires_at, u.id, u.name, u.email, u.role, u.phone, u.region_id, u.centre_id, u.active
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as (AuthUser & { expires_at: string }) | undefined;

  if (!session || new Date(session.expires_at).getTime() < Date.now() || !session.active) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  req.user = {
    id: session.id,
    name: session.name,
    email: session.email,
    role: session.role,
    phone: session.phone,
    region_id: session.region_id,
    centre_id: session.centre_id,
    active: session.active,
  };
  next();
}

function requireRole(...roles: Array<'creator' | 'head' | 'user' | 'driver'>) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Access denied for your account role.' });
      return;
    }
    next();
  };
}

// ---------- HEALTH & PUBLIC ENDPOINTS ----------

app.get('/api/health', (_req, res) => {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
  const mapsConfigured = Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY && process.env.VITE_GOOGLE_MAPS_API_KEY !== 'MY_GOOGLE_MAPS_API_KEY');
  res.json({
    ok: true,
    database: 'sqlite',
    geminiConfigured,
    mapsConfigured,
    serverTimeUtc: nowUtcIso(),
    timezone: 'Asia/Kolkata',
  });
});

app.get('/api/public/overview', (_req, res) => {
  const regions = db.prepare('SELECT * FROM regions ORDER BY name ASC').all() as any[];
  const liveStats = db
    .prepare(
      `SELECT
         region_id,
         COUNT(*) as live_reports,
         SUM(CASE WHEN status = 'Cleared' THEN 1 ELSE 0 END) as live_cleared,
         SUM(CASE WHEN status NOT IN ('Cleared', 'Rejected') THEN 1 ELSE 0 END) as live_pending,
         SUM(COALESCE(actual_collected_kg, estimated_qty_kg)) as live_detected_kg,
         SUM(CASE WHEN status = 'Cleared' THEN COALESCE(actual_collected_kg, estimated_qty_kg) ELSE 0 END) as live_cleared_kg,
         SUM(CASE WHEN status NOT IN ('Cleared', 'Rejected') THEN estimated_qty_kg ELSE 0 END) as live_pending_kg
       FROM waste_reports
       GROUP BY region_id`
    )
    .all() as any[];

  const liveMap: Record<string, any> = {};
  for (const row of liveStats) liveMap[row.region_id] = row;

  const centresCount = (db.prepare(`SELECT COUNT(*) as c FROM collection_centres WHERE status = 'active'`).get() as { c: number }).c;

  const enrichedRegions = regions.map((r) => {
    const live = liveMap[r.id] || {};
    const detectedKg = Math.round(r.demo_waste_detected_kg + (live.live_detected_kg || 0));
    const clearedKg = Math.round(r.demo_waste_cleared_kg + (live.live_cleared_kg || 0));
    const pendingKg = Math.max(0, Math.round(r.demo_waste_pending_kg + (live.live_pending_kg || 0)));
    const reportedLocations = r.demo_reported_locations + (live.live_reports || 0);
    const clearedLocations = r.demo_cleared_locations + (live.live_cleared || 0);
    const pendingLocations = Math.max(0, reportedLocations - clearedLocations);

    return {
      id: r.id,
      name: r.name,
      zone: r.zone,
      center_lat: r.center_lat,
      center_lng: r.center_lng,
      detected_kg: detectedKg,
      cleared_kg: clearedKg,
      pending_kg: pendingKg,
      reported_locations: reportedLocations,
      cleared_locations: clearedLocations,
      pending_locations: pendingLocations,
      affected_area_km2: r.demo_affected_area_km2,
      demo_baseline: {
        detected_kg: r.demo_waste_detected_kg,
        cleared_kg: r.demo_waste_cleared_kg,
        pending_kg: r.demo_waste_pending_kg,
        reported_locations: r.demo_reported_locations,
        cleared_locations: r.demo_cleared_locations,
      },
      live_recorded: {
        reports: live.live_reports || 0,
        cleared: live.live_cleared || 0,
        pending: live.live_pending || 0,
        detected_kg: Number((live.live_detected_kg || 0).toFixed(1)),
        cleared_kg: Number((live.live_cleared_kg || 0).toFixed(1)),
      },
    };
  });

  res.json({
    regions: enrichedRegions,
    activeCentres: centresCount,
    notice: 'Regional totals combine clearly labeled demonstration baseline data with live recorded reports in the SQLite database.',
  });
});

app.get('/api/public/centres', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT c.id, c.name, c.address, c.region_id, c.service_region_ids, c.lat, c.lng, c.status,
              r.name as region_name
       FROM collection_centres c
       LEFT JOIN regions r ON r.id = c.region_id
       WHERE c.status = 'active'
       ORDER BY c.name ASC`
    )
    .all() as any[];

  res.json({
    centres: rows.map((c) => ({
      id: c.id,
      name: c.name,
      address: c.address,
      region_id: c.region_id,
      region_name: c.region_name,
      service_region_ids: (() => {
        try {
          const parsed = JSON.parse(c.service_region_ids || '[]');
          return Array.isArray(parsed) ? parsed : [c.region_id];
        } catch {
          return [c.region_id];
        }
      })(),
      lat: c.lat,
      lng: c.lng,
      status: c.status,
    })),
  });
});

// Real-time Server-Sent Events stream (authenticated via Bearer header)
app.get('/api/events', requireAuth, (req: AuthedRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const clientId = `${req.user!.id}-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const client: SseClient = { id: clientId, user: req.user!, res };
  sseClients.add(client);

  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(client);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(client);
  });
});

// ---------- AUTHENTICATION ROUTES ----------

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const expectedRole = req.body?.expected_role ? String(req.body.expected_role).trim() : null;
  const requestedCentreId = req.body?.centre_id ? String(req.body.centre_id).trim() : null;

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db.prepare('SELECT * FROM users WHERE LOWER(email) = ?').get(email) as
    | (AuthUser & { password_hash: string })
    | undefined;
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!user.active) {
    res.status(403).json({ error: 'This account has been deactivated by the Super Admin.' });
    return;
  }

  // Optional role check from login portal selection
  if (expectedRole) {
    const normalizedExpected = expectedRole === 'super_admin' ? 'creator' : expectedRole;
    if (user.role !== normalizedExpected) {
      const labelMap: Record<string, string> = {
        creator: 'Super Admin',
        head: 'Collection Centre Head',
        user: 'Public User',
        driver: 'Driver / Cleaner',
      };
      res.status(403).json({
        error: `This account belongs to the ${labelMap[user.role] || user.role} role. Please use the matching login option.`,
      });
      return;
    }
  }

  // Strict backend validation: Collection Centre Head must log in to their assigned centre only
  if (user.role === 'head') {
    if (!user.centre_id) {
      res.status(403).json({ error: 'No collection centre is assigned to this Head account. Contact the Super Admin.' });
      return;
    }
    if (expectedRole === 'head' && !requestedCentreId) {
      res.status(400).json({ error: 'Please select your assigned collection centre before signing in.' });
      return;
    }
    if (requestedCentreId && requestedCentreId !== user.centre_id) {
      const assignedCentre = db
        .prepare('SELECT name FROM collection_centres WHERE id = ?')
        .get(user.centre_id) as { name: string } | undefined;
      res.status(403).json({
        error: `Access denied: your Head account is assigned to ${assignedCentre?.name || user.centre_id}. You cannot sign in to a different collection centre.`,
      });
      return;
    }
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashToken(rawToken),
    user.id,
    expiresAt
  );

  const centreRow = user.centre_id
    ? (db.prepare('SELECT name FROM collection_centres WHERE id = ?').get(user.centre_id) as { name: string } | undefined)
    : undefined;
  const authorizedRegions = getHeadAuthorizedRegions(user);
  res.json({
    token: rawToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      region_id: user.region_id,
      centre_id: user.centre_id,
      centre_name: centreRow?.name || null,
      authorized_region_ids: authorizedRegions,
    },
  });
});

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const phone = String(req.body?.phone || '').trim();
  const regionId = String(req.body?.region_id || 'reg-hennur');

  if (!name || !email || password.length < 6) {
    res.status(400).json({ error: 'Name, valid email, and a password of at least 6 characters are required.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }
  const regionExists = db.prepare('SELECT id FROM regions WHERE id = ?').get(regionId);
  const safeRegionId = regionExists ? regionId : 'reg-hennur';

  const id = `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, phone, region_id, active)
    VALUES (?, ?, ?, ?, 'user', ?, ?, 1)
  `).run(id, name, email, hashPassword(password), phone || null, safeRegionId);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
    hashToken(rawToken),
    id,
    expiresAt
  );

  res.status(201).json({
    token: rawToken,
    user: {
      id,
      name,
      email,
      role: 'user',
      phone: phone || null,
      region_id: safeRegionId,
      centre_id: null,
      authorized_region_ids: [safeRegionId],
    },
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  const token = (req.headers.authorization || '').slice(7).trim();
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
  }
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const centreRow = user.centre_id
    ? (db.prepare('SELECT name FROM collection_centres WHERE id = ?').get(user.centre_id) as { name: string } | undefined)
    : undefined;
  res.json({
    user: {
      ...user,
      centre_name: centreRow?.name || null,
      authorized_region_ids: getHeadAuthorizedRegions(user),
    },
  });
});

// ---------- GEMINI AI ANALYSIS ROUTES ----------

app.post('/api/ai/analyze-waste', requireAuth, async (req: AuthedRequest, res) => {
  try {
    const { imageData, pileDimensionsCm, locationSensitivity, forceDemo } = req.body || {};
    if (!imageData || typeof imageData !== 'string') {
      res.status(400).json({ error: 'An image is required for AI waste analysis.' });
      return;
    }
    // Validate MIME, size, and magic bytes before calling Gemini (even in demo mode)
    validateImageDataUrl(imageData);
    const result = await analyzeWasteImageWithGemini(imageData, {
      pileDimensionsCm: typeof pileDimensionsCm === 'string' ? pileDimensionsCm : undefined,
      locationSensitivity: typeof locationSensitivity === 'string' ? locationSensitivity : undefined,
      forceDemo: Boolean(forceDemo),
    });
    res.json(result);
  } catch (err: any) {
    if (err instanceof BadRequestError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Gemini waste analysis error:', err?.message || err);
    res.status(502).json({
      error: err?.message || 'Gemini AI analysis failed. You can retry or switch to labeled Demo Analysis Mode.',
    });
  }
});

app.post('/api/ai/analyze-aerial', requireAuth, requireRole('creator', 'head'), async (req: AuthedRequest, res) => {
  try {
    const { imageData, regionId, forceDemo } = req.body || {};
    if (!imageData || typeof imageData !== 'string') {
      res.status(400).json({ error: 'An aerial or satellite image is required.' });
      return;
    }
    validateImageDataUrl(imageData);
    const authRegions = getHeadAuthorizedRegions(req.user!);
    const targetRegionId = regionId && authRegions.includes(regionId) ? regionId : authRegions[0];
    const region = db.prepare('SELECT name FROM regions WHERE id = ?').get(targetRegionId) as { name: string } | undefined;

    const result = await analyzeAerialImageWithGemini(imageData, region?.name, Boolean(forceDemo));
    const savedImageUrl = saveBase64Image(imageData, 'aerial');
    const analysisId = `aia-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

    db.prepare(`
      INSERT INTO ai_analyses (
        id, analysis_type, region_id, image_url, waste_types_json,
        uncertainty_note, confidence_score, priority, raw_summary, is_demo_mode, created_by, created_at
      ) VALUES (?, 'aerial_hotspot', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      analysisId,
      targetRegionId || null,
      savedImageUrl,
      JSON.stringify(result.suspectedZones),
      result.disclaimer,
      result.suspectedZones[0]?.confidence ?? 0.75,
      result.overallRisk,
      result.summary,
      result.isDemoMode ? 1 : 0,
      req.user!.id,
      nowUtcIso()
    );

    res.json({ id: analysisId, imageUrl: savedImageUrl, ...result });
  } catch (err: any) {
    if (err instanceof BadRequestError) {
      res.status(400).json({ error: err.message });
      return;
    }
    console.error('Gemini aerial analysis error:', err?.message || err);
    res.status(502).json({
      error: err?.message || 'Gemini aerial analysis failed. You can retry or run labeled Demo Analysis Mode.',
    });
  }
});

// ---------- WASTE REPORTS WORKFLOW ROUTES ----------

app.get('/api/reports', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const statusFilter = req.query.status ? String(req.query.status) : null;
  const regionFilter = req.query.regionId ? String(req.query.regionId) : null;
  const centreFilter = req.query.centreId ? String(req.query.centreId) : null;

  // Strict backend validation: Head cannot request a different collection centre via URL/query param
  if (user.role === 'head' && centreFilter && centreFilter !== 'all' && centreFilter !== user.centre_id) {
    res.status(403).json({ error: 'Access denied: you can only view reports for your assigned collection centre.' });
    return;
  }

  let sql = `
    SELECT wr.*,
      u.name as reporter_name, u.email as reporter_email,
      r.name as region_name,
      c.name as centre_name, c.address as centre_address, c.lat as centre_lat, c.lng as centre_lng,
      a.id as assignment_id, a.driver_id, a.vehicle_id, a.tracking_mode,
      COALESCE(a.assigned_at, a.created_at) as assigned_at,
      a.expected_collection_at,
      a.current_lat as driver_lat, a.current_lng as driver_lng,
      COALESCE(a.last_location_at, a.updated_at) as driver_last_location_at,
      COALESCE(a.live_sharing_enabled, 0) as driver_live_sharing,
      a.driver_notes,
      du.name as driver_name, du.phone as driver_phone,
      v.registration_no as vehicle_reg, v.vehicle_type as vehicle_type
    FROM waste_reports wr
    LEFT JOIN users u ON u.id = wr.reporter_id
    LEFT JOIN regions r ON r.id = wr.region_id
    LEFT JOIN collection_centres c ON c.id = wr.centre_id
    LEFT JOIN assignments a ON a.report_id = wr.id
    LEFT JOIN users du ON du.id = a.driver_id
    LEFT JOIN vehicles v ON v.id = a.vehicle_id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (user.role === 'user') {
    sql += ' AND wr.reporter_id = ?';
    params.push(user.id);
  } else if (user.role === 'head') {
    if (!user.centre_id) {
      res.json({ reports: [] });
      return;
    }
    sql += ' AND wr.centre_id = ?';
    params.push(user.centre_id);
  } else if (user.role === 'driver') {
    sql += ' AND a.driver_id = ?';
    params.push(user.id);
  }

  if (statusFilter && statusFilter !== 'all') {
    sql += ' AND wr.status = ?';
    params.push(statusFilter);
  }
  if (regionFilter && regionFilter !== 'all') {
    sql += ' AND wr.region_id = ?';
    params.push(regionFilter);
  }
  if (user.role === 'creator' && centreFilter && centreFilter !== 'all') {
    sql += ' AND wr.centre_id = ?';
    params.push(centreFilter);
  }

  sql += ' ORDER BY wr.created_at DESC LIMIT 120';
  const rows = db.prepare(sql).all(...params) as any[];
  const reports = rows.map((row) => {
    const hasAssignment = Boolean(row.assignment_id && row.driver_id);
    return {
      ...row,
      // Guarantee no driver details leak before an actual assignment exists
      driver_id: hasAssignment ? row.driver_id : null,
      driver_name: hasAssignment ? row.driver_name : null,
      driver_phone: hasAssignment ? row.driver_phone : null,
      vehicle_id: hasAssignment ? row.vehicle_id : null,
      vehicle_reg: hasAssignment ? row.vehicle_reg : null,
      vehicle_type: hasAssignment ? row.vehicle_type : null,
      driver_lat: hasAssignment ? row.driver_lat : null,
      driver_lng: hasAssignment ? row.driver_lng : null,
      driver_last_location_at: hasAssignment ? row.driver_last_location_at : null,
      driver_live_sharing: hasAssignment ? row.driver_live_sharing : 0,
      assigned_at: hasAssignment ? row.assigned_at : null,
      expected_collection_at: hasAssignment ? row.expected_collection_at : null,
      ai_breakdown: (() => {
        try {
          return JSON.parse(row.ai_breakdown_json || '[]');
        } catch {
          return [];
        }
      })(),
    };
  });

  res.json({ reports });
});

app.post('/api/reports', requireAuth, requireRole('user', 'head', 'creator'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const {
    region_id,
    address,
    lat,
    lng,
    description,
    pile_dimensions_cm,
    before_image_data,
    location_sensitivity,
    ai_analysis,
    location_source,
    location_accuracy_m,
    location_captured_at,
    idempotency_key,
  } = req.body || {};

  if (!address || typeof address !== 'string' || !address.trim() || !before_image_data) {
    res.status(400).json({ error: 'Photograph, address, and valid GPS coordinates are required.' });
    return;
  }
  if (!isValidLatLng(lat, lng)) {
    res.status(400).json({ error: 'Valid geographic coordinates (latitude -90 to 90, longitude -180 to 180) are required.' });
    return;
  }

  const safeIdempotencyKey =
    typeof idempotency_key === 'string' && idempotency_key.trim().length >= 8
      ? idempotency_key.trim().slice(0, 100)
      : null;

  // Idempotency guard: if the exact same client request retries, return existing report without duplicating
  if (safeIdempotencyKey) {
    const existingKeyRow = db
      .prepare('SELECT id, status, priority, suggested_deadline, before_image_url, centre_id FROM waste_reports WHERE idempotency_key = ? AND reporter_id = ?')
      .get(safeIdempotencyKey, user.id) as any;
    if (existingKeyRow) {
      res.status(200).json({ ...existingKeyRow, duplicate: true });
      return;
    }
  }

  const cleanAddress = address.trim().slice(0, 240);
  const safeRegionId = region_id || user.region_id || 'reg-hennur';
  const regionRow = db.prepare('SELECT id, name FROM regions WHERE id = ?').get(safeRegionId) as
    | { id: string; name: string }
    | undefined;
  if (!regionRow) {
    res.status(400).json({ error: 'Invalid region selected.' });
    return;
  }

  // Rapid duplicate submission guard (30-second window for same reporter + address + rounded coordinates)
  const recentDup = db
    .prepare(
      `SELECT id, created_at FROM waste_reports
       WHERE reporter_id = ?
         AND LOWER(TRIM(address)) = LOWER(?)
         AND ABS(lat - ?) < 0.0002
         AND ABS(lng - ?) < 0.0002
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(user.id, cleanAddress, lat, lng) as { id: string; created_at: string } | undefined;

  if (recentDup) {
    const createdMs = new Date(recentDup.created_at.includes('T') ? recentDup.created_at : `${recentDup.created_at.replace(' ', 'T')}Z`).getTime();
    if (Number.isFinite(createdMs) && Date.now() - createdMs < 30_000) {
      res.status(409).json({
        error: `Duplicate report prevented: report ${recentDup.id} was just submitted for this exact location.`,
        existingReportId: recentDup.id,
      });
      return;
    }
  }

  let savedImageUrl: string;
  try {
    savedImageUrl = saveBase64Image(before_image_data, 'report', { allowAssetPath: true });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Invalid waste photograph.' });
    return;
  }

  // Locate responsible collection centre for this region
  const centres = db.prepare(`SELECT id, head_user_id, region_id, service_region_ids FROM collection_centres WHERE status = 'active'`).all() as any[];
  let assignedCentre = centres.find((c) => {
    try {
      const list = JSON.parse(c.service_region_ids || '[]');
      return c.region_id === safeRegionId || (Array.isArray(list) && list.includes(safeRegionId));
    } catch {
      return c.region_id === safeRegionId;
    }
  });
  if (!assignedCentre) assignedCentre = centres[0];

  const estQtyRaw = Number(ai_analysis?.estimatedQtyKg ?? 10);
  const estQty = Number.isFinite(estQtyRaw) && estQtyRaw > 0 ? Math.min(50000, Number(estQtyRaw.toFixed(1))) : 10;
  const primaryType = String(ai_analysis?.primaryWasteType || 'Mixed Dry Waste').slice(0, 120);
  const plasticCategory = String(ai_analysis?.plasticCategory || 'Mixed Plastics').slice(0, 120);
  const sensitivity = String(location_sensitivity || 'Residential').slice(0, 80);
  const safeLocSource = ['gps', 'gps_live', 'manual_map', 'manual'].includes(String(location_source || ''))
    ? String(location_source)
    : 'manual';
  const safeAccuracy =
    typeof location_accuracy_m === 'number' && Number.isFinite(location_accuracy_m) && location_accuracy_m >= 0
      ? location_accuracy_m
      : null;

  const priorityCalc = computePriorityScore({
    estimatedQtyKg: estQty,
    wasteCategory: `${primaryType} ${plasticCategory}`,
    locationSensitivity: sensitivity,
    regionId: safeRegionId,
  });

  const initialStatus = ai_analysis ? 'Pending Assignment' : 'Submitted';
  const nowIso = nowUtcIso();

  const createReportTx = db.transaction(() => {
    const maxRow = db
      .prepare(`SELECT COALESCE(MAX(CAST(SUBSTR(id, 14) AS INTEGER)), 1000) as max_num FROM waste_reports WHERE id LIKE 'PLQ-BLR-2026-%'`)
      .get() as { max_num: number };
    const reportId = `PLQ-BLR-2026-${String((maxRow.max_num || 1000) + 1).padStart(4, '0')}`;

    db.prepare(`
      INSERT INTO waste_reports (
        id, reporter_id, region_id, centre_id, address, lat, lng, description, pile_dimensions_cm,
        before_image_url, status, priority, priority_score, suggested_deadline,
        estimated_qty_kg, estimated_qty_range, volume_est_liters,
        primary_waste_type, plastic_category, visible_object_count, ai_confidence,
        ai_summary, ai_is_demo, ai_breakdown_json, location_sensitivity,
        location_source, location_accuracy_m, location_captured_at, is_demo_record,
        idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      reportId,
      user.id,
      safeRegionId,
      assignedCentre?.id || null,
      cleanAddress,
      lat,
      lng,
      String(description || '').slice(0, 500),
      pile_dimensions_cm ? String(pile_dimensions_cm).slice(0, 60) : null,
      savedImageUrl,
      initialStatus,
      priorityCalc.priority,
      priorityCalc.score,
      priorityCalc.suggestedDeadline,
      estQty,
      String(ai_analysis?.estimatedQtyRange || `${Math.max(1, Math.round(estQty * 0.75))} - ${Math.round(estQty * 1.25)} kg (Estimate)`),
      ai_analysis?.volumeEstLiters != null && Number.isFinite(Number(ai_analysis.volumeEstLiters)) ? Number(ai_analysis.volumeEstLiters) : null,
      primaryType,
      plasticCategory,
      Math.max(0, Math.round(Number(ai_analysis?.visibleObjectCount || 0))),
      Math.max(0, Math.min(1, Number(ai_analysis?.confidenceScore ?? 0.75))),
      String(ai_analysis?.summary || 'Submitted for collection centre review.'),
      ai_analysis?.isDemoMode ? 1 : 0,
      JSON.stringify(Array.isArray(ai_analysis?.breakdown) ? ai_analysis.breakdown : []),
      sensitivity,
      safeLocSource,
      safeAccuracy,
      location_captured_at ? String(location_captured_at) : nowIso,
      safeIdempotencyKey,
      nowIso,
      nowIso
    );

    if (ai_analysis) {
      db.prepare(`
        INSERT INTO ai_analyses (
          id, report_id, analysis_type, region_id, image_url, waste_types_json,
          plastic_category, visible_object_count, estimated_qty_kg, uncertainty_note,
          confidence_score, priority, raw_summary, is_demo_mode, created_by, created_at
        ) VALUES (?, ?, 'ground_waste', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `aia-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        reportId,
        safeRegionId,
        savedImageUrl,
        JSON.stringify(Array.isArray(ai_analysis.breakdown) ? ai_analysis.breakdown : []),
        plasticCategory,
        Math.max(0, Math.round(Number(ai_analysis.visibleObjectCount || 0))),
        estQty,
        String(ai_analysis.uncertaintyNote || ''),
        Math.max(0, Math.min(1, Number(ai_analysis.confidenceScore ?? 0.75))),
        priorityCalc.priority,
        String(ai_analysis.summary || ''),
        ai_analysis.isDemoMode ? 1 : 0,
        user.id,
        nowIso
      );
    }

    return reportId;
  });

  const reportId = createReportTx();

  // Notifications: Reporter confirmation, assigned Head alert, Super Admin log
  createNotification({
    userId: user.id,
    targetRole: 'user',
    regionId: safeRegionId,
    reportId,
    title: `Report ${reportId} Submitted`,
    message: `Your waste report for ${regionRow.name} has been logged with ${priorityCalc.priority} priority.`,
    eventType: 'new_report',
  });
  if (assignedCentre?.head_user_id) {
    createNotification({
      userId: assignedCentre.head_user_id,
      targetRole: 'head',
      regionId: safeRegionId,
      reportId,
      title: `New Waste Report in ${regionRow.name}`,
      message: `${reportId}: Est. ${estQty} kg (${primaryType}) at ${cleanAddress}. Ready for vehicle assignment.`,
      eventType: 'head_report_received',
    });
  }
  createNotification({
    targetRole: 'creator',
    regionId: safeRegionId,
    reportId,
    title: `New Report Logged (${regionRow.name})`,
    message: `${reportId} reported by ${user.name} — Est. ${estQty} kg (${priorityCalc.priority} priority).`,
    eventType: 'new_report',
  });

  broadcastEvent(
    'report:created',
    { reportId, regionId: safeRegionId, centreId: assignedCentre?.id || null, status: initialStatus },
    {
      roles: ['head', 'creator'],
      userIds: [user.id, ...(assignedCentre?.head_user_id ? [assignedCentre.head_user_id] : [])],
      regionId: safeRegionId,
      centreId: assignedCentre?.id || null,
    }
  );

  res.status(201).json({
    id: reportId,
    status: initialStatus,
    priority: priorityCalc.priority,
    suggested_deadline: priorityCalc.suggestedDeadline,
    before_image_url: savedImageUrl,
    centre_id: assignedCentre?.id || null,
    created_at: nowIso,
  });
});

// Head / Creator: Update priority, deadline, or status (e.g. Under Analysis / Verified / Pending Assignment / Rejected)
app.patch('/api/reports/:id/manage', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const reportId = req.params.id;
  const report = db.prepare('SELECT * FROM waste_reports WHERE id = ?').get(reportId) as any;
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (user.role === 'head') {
    const allowed = getHeadAuthorizedRegions(user);
    if (report.centre_id !== user.centre_id && !allowed.includes(report.region_id)) {
      res.status(403).json({ error: 'You can only manage reports within your assigned collection centre areas.' });
      return;
    }
  }

  if (report.status === 'Cleared') {
    res.status(409).json({ error: 'Cleared reports cannot be modified.' });
    return;
  }

  const { priority, suggested_deadline, status, rejection_reason } = req.body || {};
  const validStatuses = ['Submitted', 'Under Analysis', 'Verified', 'Pending Assignment', 'Rejected'];
  const nextStatus = status && validStatuses.includes(status) ? status : report.status;
  const nextPriority = ['Low', 'Medium', 'High'].includes(priority) ? priority : report.priority;
  const nextDeadline = suggested_deadline || report.suggested_deadline;
  const nowIso = nowUtcIso();

  db.prepare(`
    UPDATE waste_reports
    SET priority = ?, suggested_deadline = ?, status = ?, rejection_reason = ?, updated_at = ?
    WHERE id = ?
  `).run(nextPriority, nextDeadline, nextStatus, rejection_reason ?? report.rejection_reason, nowIso, reportId);

  if (nextStatus === 'Rejected') {
    createNotification({
      userId: report.reporter_id,
      targetRole: 'user',
      regionId: report.region_id,
      reportId,
      title: `Report ${reportId} Rejected`,
      message: rejection_reason || 'The collection centre could not verify waste at this location.',
      eventType: 'report_rejected',
    });
  }

  broadcastEvent(
    'report:updated',
    { reportId, status: nextStatus, priority: nextPriority, centreId: report.centre_id },
    {
      roles: ['head', 'creator'],
      userIds: [report.reporter_id],
      regionId: report.region_id,
      centreId: report.centre_id,
    }
  );

  res.json({ ok: true, id: reportId, status: nextStatus, priority: nextPriority, suggested_deadline: nextDeadline });
});

// Head / Creator: Assign driver and vehicle
app.post('/api/reports/:id/assign', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const reportId = req.params.id;
  const { driver_id, vehicle_id, priority, suggested_deadline } = req.body || {};

  const report = db.prepare('SELECT * FROM waste_reports WHERE id = ?').get(reportId) as any;
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (user.role === 'head') {
    const allowed = getHeadAuthorizedRegions(user);
    if (report.centre_id !== user.centre_id && !allowed.includes(report.region_id)) {
      res.status(403).json({ error: 'Not authorized to assign reports outside your centre service area.' });
      return;
    }
  }

  if (report.status === 'Cleared' || report.status === 'Rejected') {
    res.status(409).json({ error: `Cannot assign a driver to a report with status "${report.status}".` });
    return;
  }

  const driver = db.prepare(`SELECT * FROM users WHERE id = ? AND role = 'driver' AND active = 1`).get(driver_id) as any;
  const vehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(vehicle_id) as any;
  if (!driver || !vehicle) {
    res.status(400).json({ error: 'Valid active driver and vehicle are required.' });
    return;
  }

  const centreId = report.centre_id || vehicle.centre_id;
  if (user.role === 'head') {
    if (driver.centre_id !== user.centre_id || vehicle.centre_id !== user.centre_id) {
      res.status(403).json({ error: 'Access denied: you can only assign drivers and vehicles belonging to your own collection centre.' });
      return;
    }
  } else if (driver.centre_id && vehicle.centre_id && driver.centre_id !== vehicle.centre_id) {
    res.status(400).json({ error: 'Selected driver and vehicle must belong to the same collection centre.' });
    return;
  }

  const centre = db.prepare('SELECT lat, lng FROM collection_centres WHERE id = ?').get(centreId) as
    | { lat: number; lng: number }
    | undefined;

  const startLat = centre?.lat ?? vehicle.current_lat;
  const startLng = centre?.lng ?? vehicle.current_lng;

  const assignedAtIso = nowUtcIso();
  const expectedIso = suggested_deadline || report.suggested_deadline || new Date(Date.now() + 6 * 3600 * 1000).toISOString();

  const assignTx = db.transaction(() => {
    const existingAssignment = db.prepare('SELECT id FROM assignments WHERE report_id = ?').get(reportId) as
      | { id: string }
      | undefined;

    if (existingAssignment) {
      db.prepare(`
        UPDATE assignments
        SET driver_id = ?, vehicle_id = ?, assigned_by = ?, status = 'Assigned',
            current_lat = ?, current_lng = ?, assigned_at = ?, expected_collection_at = ?,
            last_location_at = ?, updated_at = ?
        WHERE id = ?
      `).run(driver.id, vehicle.id, user.id, startLat, startLng, assignedAtIso, expectedIso, assignedAtIso, assignedAtIso, existingAssignment.id);
    } else {
      db.prepare(`
        INSERT INTO assignments (
          id, report_id, centre_id, driver_id, vehicle_id, assigned_by, status,
          pickup_lat, pickup_lng, current_lat, current_lng, tracking_mode,
          assigned_at, expected_collection_at, last_location_at, live_sharing_enabled,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'Assigned', ?, ?, ?, ?, 'simulated', ?, ?, ?, 0, ?, ?)
      `).run(
        `asg-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        reportId,
        centreId,
        driver.id,
        vehicle.id,
        user.id,
        report.lat,
        report.lng,
        startLat,
        startLng,
        assignedAtIso,
        expectedIso,
        assignedAtIso,
        assignedAtIso,
        assignedAtIso
      );
    }

    db.prepare(`
      UPDATE waste_reports
      SET status = 'Assigned',
          centre_id = ?,
          priority = COALESCE(?, priority),
          suggested_deadline = COALESCE(?, suggested_deadline),
          updated_at = ?
      WHERE id = ?
    `).run(centreId, priority || null, suggested_deadline || null, assignedAtIso, reportId);

    db.prepare(`UPDATE vehicles SET status = 'assigned', driver_id = ?, last_location_at = ?, updated_at = ? WHERE id = ?`).run(
      driver.id,
      assignedAtIso,
      assignedAtIso,
      vehicle.id
    );
  });

  assignTx();

  createNotification({
    userId: driver.id,
    targetRole: 'driver',
    regionId: report.region_id,
    reportId,
    title: `Pickup Assigned: ${reportId}`,
    message: `Assigned ${vehicle.registration_no} to collect Est. ${report.estimated_qty_kg} kg at ${report.address}.`,
    eventType: 'driver_assigned',
  });

  createNotification({
    userId: report.reporter_id,
    targetRole: 'user',
    regionId: report.region_id,
    reportId,
    title: `Collector Assigned for ${reportId}`,
    message: `${driver.name} (${vehicle.registration_no}) has been assigned to clear your reported waste site.`,
    eventType: 'driver_assigned',
  });

  broadcastEvent(
    'assignment:updated',
    { reportId, status: 'Assigned', driverId: driver.id, centreId },
    {
      roles: ['head', 'creator'],
      userIds: [report.reporter_id, driver.id],
      regionId: report.region_id,
      centreId,
    }
  );

  res.json({ ok: true, reportId, status: 'Assigned', driver_name: driver.name, vehicle_reg: vehicle.registration_no, assigned_at: assignedAtIso });
});

// Driver: Update task status, simulated/live GPS position, or submit after-cleaning proof
app.patch('/api/driver/tasks/:reportId', requireAuth, requireRole('driver', 'creator'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const reportId = req.params.reportId;

  const assignment = db.prepare('SELECT * FROM assignments WHERE report_id = ?').get(reportId) as any;
  if (!assignment) {
    res.status(404).json({ error: 'Assignment not found.' });
    return;
  }
  if (user.role === 'driver' && assignment.driver_id !== user.id) {
    res.status(403).json({ error: 'You can only update pickup tasks assigned to you.' });
    return;
  }

  const report = db.prepare('SELECT * FROM waste_reports WHERE id = ?').get(reportId) as any;
  if (!report || report.status === 'Cleared' || report.status === 'Rejected') {
    res.status(409).json({ error: `Task cannot be updated when report status is "${report?.status || 'Unknown'}".` });
    return;
  }

  const centre = db.prepare('SELECT head_user_id FROM collection_centres WHERE id = ?').get(assignment.centre_id) as
    | { head_user_id: string | null }
    | undefined;

  const { status, current_lat, current_lng, tracking_mode, actual_qty_kg, driver_notes, after_image_data } = req.body || {};

  if ((current_lat !== undefined || current_lng !== undefined) && !isValidLatLng(current_lat, current_lng)) {
    res.status(400).json({ error: 'Invalid GPS coordinates provided.' });
    return;
  }

  const allowedDriverStatuses = ['Assigned', 'Collector On The Way', 'Collection In Progress', 'Awaiting Verification'];
  if (status && !allowedDriverStatuses.includes(status)) {
    res.status(400).json({ error: 'Invalid task status transition requested.' });
    return;
  }
  const nextStatus = status || assignment.status;

  let afterImageUrl = assignment.after_image_url;
  if (after_image_data) {
    try {
      afterImageUrl = saveBase64Image(after_image_data, 'cleared', { allowAssetPath: true });
    } catch (err: any) {
      res.status(400).json({ error: err?.message || 'Invalid after-cleaning photograph.' });
      return;
    }
  }

  const parsedQty = actual_qty_kg !== undefined && actual_qty_kg !== null ? Number(actual_qty_kg) : null;
  if (parsedQty !== null && (!Number.isFinite(parsedQty) || parsedQty <= 0 || parsedQty > 50000)) {
    res.status(400).json({ error: 'Actual collected weight must be a valid positive number (up to 50,000 kg).' });
    return;
  }

  if (nextStatus === 'Awaiting Verification') {
    if (!afterImageUrl) {
      res.status(400).json({ error: 'Please upload an after-cleaning photograph before submitting for verification.' });
      return;
    }
    if (!parsedQty && !assignment.actual_qty_kg) {
      res.status(400).json({ error: 'Please enter the actual collected waste quantity (kg).' });
      return;
    }
  }

  const nextLat = typeof current_lat === 'number' ? current_lat : assignment.current_lat;
  const nextLng = typeof current_lng === 'number' ? current_lng : assignment.current_lng;
  const nextMode = tracking_mode === 'gps' ? 'gps' : 'simulated';
  const nowIso = nowUtcIso();

  const driverTx = db.transaction(() => {
    db.prepare(`
      UPDATE assignments
      SET status = ?, current_lat = ?, current_lng = ?, tracking_mode = ?,
          actual_qty_kg = COALESCE(?, actual_qty_kg),
          driver_notes = COALESCE(?, driver_notes),
          after_image_url = COALESCE(?, after_image_url),
          last_location_at = ?,
          live_sharing_enabled = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      nextStatus,
      nextLat,
      nextLng,
      nextMode,
      parsedQty,
      driver_notes ?? null,
      afterImageUrl,
      nowIso,
      nextMode === 'gps' ? 1 : 0,
      nowIso,
      assignment.id
    );

    db.prepare(`
      UPDATE waste_reports
      SET status = ?,
          actual_collected_kg = COALESCE(?, actual_collected_kg),
          after_image_url = COALESCE(?, after_image_url),
          updated_at = ?
      WHERE id = ?
    `).run(nextStatus, parsedQty, afterImageUrl, nowIso, reportId);

    const vehicleStatus = nextStatus === 'Collector On The Way' || nextStatus === 'Collection In Progress' ? 'on_route' : 'assigned';
    db.prepare(`UPDATE vehicles SET status = ?, current_lat = ?, current_lng = ?, last_location_at = ?, updated_at = ? WHERE id = ?`).run(
      vehicleStatus,
      nextLat,
      nextLng,
      nowIso,
      nowIso,
      assignment.vehicle_id
    );
  });

  driverTx();

  if (nextStatus === 'Collector On The Way') {
    createNotification({
      userId: report.reporter_id,
      targetRole: 'user',
      regionId: report.region_id,
      reportId,
      title: `Vehicle On The Way (${reportId})`,
      message: 'The collection vehicle has departed the DWCC and is heading to your reported waste location.',
      eventType: 'vehicle_on_way',
    });
  } else if (nextStatus === 'Collection In Progress') {
    createNotification({
      userId: report.reporter_id,
      targetRole: 'user',
      regionId: report.region_id,
      reportId,
      title: `Collection Started (${reportId})`,
      message: 'The cleaner has arrived on site and is collecting the dry waste.',
      eventType: 'collection_started',
    });
  } else if (nextStatus === 'Awaiting Verification') {
    if (centre?.head_user_id) {
      createNotification({
        userId: centre.head_user_id,
        targetRole: 'head',
        regionId: report.region_id,
        reportId,
        title: `Verification Needed: ${reportId}`,
        message: `${user.name} uploaded after-cleaning proof and recorded ${actual_qty_kg} kg collected.`,
        eventType: 'after_cleaning_uploaded',
      });
    }
    createNotification({
      userId: report.reporter_id,
      targetRole: 'user',
      regionId: report.region_id,
      reportId,
      title: `After-Cleaning Proof Uploaded (${reportId})`,
      message: `Collector recorded ${actual_qty_kg} kg collected. Awaiting collection centre manager verification.`,
      eventType: 'after_cleaning_uploaded',
    });
  }

  broadcastEvent(
    'report:updated',
    { reportId, status: nextStatus, centreId: assignment.centre_id },
    {
      roles: ['head', 'creator'],
      userIds: [report.reporter_id, assignment.driver_id],
      regionId: report.region_id,
      centreId: assignment.centre_id,
    }
  );

  res.json({ ok: true, reportId, status: nextStatus, after_image_url: afterImageUrl, last_location_at: nowIso });
});

// Head / Creator: Verify collection completion -> Cleared or Reject back to driver
app.post('/api/reports/:id/verify', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const reportId = req.params.id;
  const { decision, notes, verified_qty_kg } = req.body || {};

  const report = db.prepare('SELECT * FROM waste_reports WHERE id = ?').get(reportId) as any;
  if (!report) {
    res.status(404).json({ error: 'Report not found.' });
    return;
  }
  if (user.role === 'head') {
    const allowed = getHeadAuthorizedRegions(user);
    if (report.centre_id !== user.centre_id && !allowed.includes(report.region_id)) {
      res.status(403).json({ error: 'Not authorized to verify reports outside your assigned centre.' });
      return;
    }
  }

  if (decision !== 'approve' && decision !== 'reject') {
    res.status(400).json({ error: 'Verification decision must be either "approve" or "reject".' });
    return;
  }

  if (report.status === 'Cleared') {
    res.status(409).json({ error: 'This report has already been verified and marked Cleared.' });
    return;
  }

  const assignment = db.prepare('SELECT * FROM assignments WHERE report_id = ?').get(reportId) as any;
  const nowIso = nowUtcIso();

  if (decision === 'reject') {
    db.transaction(() => {
      db.prepare(`
        UPDATE waste_reports
        SET status = 'Collection In Progress', rejection_reason = ?, updated_at = ?
        WHERE id = ?
      `).run(notes || 'After-cleaning evidence requires re-verification.', nowIso, reportId);
      if (assignment) {
        db.prepare(`UPDATE assignments SET status = 'Collection In Progress', updated_at = ? WHERE id = ?`).run(
          nowIso,
          assignment.id
        );
      }
    })();

    if (assignment) {
      createNotification({
        userId: assignment.driver_id,
        targetRole: 'driver',
        regionId: report.region_id,
        reportId,
        title: `Re-Verification Requested (${reportId})`,
        message: notes || 'Head requested clearer after-cleaning photo evidence.',
        eventType: 'verification_rejected',
      });
    }

    broadcastEvent(
      'report:updated',
      { reportId, status: 'Collection In Progress', centreId: report.centre_id },
      {
        roles: ['head', 'creator'],
        userIds: [report.reporter_id, ...(assignment?.driver_id ? [assignment.driver_id] : [])],
        regionId: report.region_id,
        centreId: report.centre_id,
      }
    );

    res.json({ ok: true, status: 'Collection In Progress' });
    return;
  }

  // Approve -> Cleared!
  const rawQty = verified_qty_kg !== undefined && verified_qty_kg !== null ? Number(verified_qty_kg) : Number(report.actual_collected_kg || report.estimated_qty_kg || 10);
  if (!Number.isFinite(rawQty) || rawQty <= 0 || rawQty > 50000) {
    res.status(400).json({ error: 'Verified quantity must be a positive number up to 50,000 kg.' });
    return;
  }
  const finalQty = Number(rawQty.toFixed(1));
  const plasticPortion = Number((finalQty * 0.68).toFixed(1));
  const recycledPortion = Number((finalQty * 0.84).toFixed(1));

  const verifyTx = db.transaction(() => {
    db.prepare(`
      UPDATE waste_reports
      SET status = 'Cleared',
          actual_collected_kg = ?,
          verified_by = ?,
          verified_at = ?,
          updated_at = ?
      WHERE id = ?
    `).run(finalQty, user.id, nowIso, nowIso, reportId);

    if (assignment) {
      db.prepare(`UPDATE assignments SET status = 'Cleared', actual_qty_kg = ?, live_sharing_enabled = 0, updated_at = ? WHERE id = ?`).run(
        finalQty,
        nowIso,
        assignment.id
      );
      db.prepare(`UPDATE vehicles SET status = 'available', updated_at = ? WHERE id = ?`).run(nowIso, assignment.vehicle_id);
    }

    if (report.centre_id) {
      db.prepare(`
        UPDATE collection_centres
        SET waste_received_kg = waste_received_kg + ?,
            plastic_received_kg = plastic_received_kg + ?,
            waste_segregated_kg = waste_segregated_kg + ?,
            waste_processed_kg = waste_processed_kg + ?,
            waste_recycled_kg = waste_recycled_kg + ?
        WHERE id = ?
      `).run(finalQty, plasticPortion, finalQty, Number((finalQty * 0.92).toFixed(1)), recycledPortion, report.centre_id);

      db.prepare(`
        INSERT INTO collection_history (
          id, report_id, centre_id, region_id, driver_id, vehicle_id,
          collected_kg, plastic_kg, recycled_kg, verified_by, verified_at, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        `hist-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        reportId,
        report.centre_id,
        report.region_id,
        assignment?.driver_id ?? null,
        assignment?.vehicle_id ?? null,
        finalQty,
        plasticPortion,
        recycledPortion,
        user.id,
        nowIso,
        notes || 'Verified before-and-after cleaning evidence'
      );
    }
  });

  verifyTx();

  // Notifications for User, Driver, Creator
  createNotification({
    userId: report.reporter_id,
    targetRole: 'user',
    regionId: report.region_id,
    reportId,
    title: `Location Cleared & Verified (${reportId})`,
    message: `Your reported site has been cleared (${finalQty} kg verified) and after-cleaning proof is available.`,
    eventType: 'report_completed',
  });
  if (assignment?.driver_id) {
    createNotification({
      userId: assignment.driver_id,
      targetRole: 'driver',
      regionId: report.region_id,
      reportId,
      title: `Collection Verified (${reportId})`,
      message: `Head verified ${finalQty} kg collection. Thank you for restoring this site.`,
      eventType: 'collection_verified',
    });
  }
  createNotification({
    targetRole: 'creator',
    regionId: report.region_id,
    reportId,
    title: `Site Cleared: ${reportId}`,
    message: `${finalQty} kg verified by ${user.name} and synced to regional analytics.`,
    eventType: 'collection_verified',
  });

  broadcastEvent(
    'report:updated',
    { reportId, status: 'Cleared', centreId: report.centre_id },
    {
      roles: ['head', 'creator'],
      userIds: [report.reporter_id, ...(assignment?.driver_id ? [assignment.driver_id] : [])],
      regionId: report.region_id,
      centreId: report.centre_id,
    }
  );

  res.json({ ok: true, status: 'Cleared', actual_collected_kg: finalQty });
});

// ---------- COLLECTION CENTRES MANAGEMENT ----------

app.get('/api/centres', requireAuth, requireRole('creator', 'head', 'driver'), (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: any[];
  if (user.role === 'creator') {
    rows = db
      .prepare(
        `SELECT c.*, r.name as region_name, u.name as head_name, u.email as head_email
         FROM collection_centres c
         LEFT JOIN regions r ON r.id = c.region_id
         LEFT JOIN users u ON u.id = c.head_user_id
         ORDER BY c.name ASC`
      )
      .all();
  } else {
    rows = db
      .prepare(
        `SELECT c.*, r.name as region_name, u.name as head_name, u.email as head_email
         FROM collection_centres c
         LEFT JOIN regions r ON r.id = c.region_id
         LEFT JOIN users u ON u.id = c.head_user_id
         WHERE c.id = ?`
      )
      .all(user.centre_id || '');
  }

  const centres = rows.map((c) => {
    const vehicles = db
      .prepare(
        `SELECT v.*, du.name as driver_name
         FROM vehicles v
         LEFT JOIN users du ON du.id = v.driver_id
         WHERE v.centre_id = ?`
      )
      .all(c.id);
    const drivers = db
      .prepare(`SELECT id, name, email, phone, active FROM users WHERE role = 'driver' AND centre_id = ?`)
      .all(c.id);
    const history = db
      .prepare(
        `SELECT h.*, r.name as region_name, du.name as driver_name
         FROM collection_history h
         LEFT JOIN regions r ON r.id = h.region_id
         LEFT JOIN users du ON du.id = h.driver_id
         WHERE h.centre_id = ?
         ORDER BY h.verified_at DESC
         LIMIT 20`
      )
      .all(c.id);

    return {
      ...c,
      service_region_ids: (() => {
        try {
          return JSON.parse(c.service_region_ids || '[]');
        } catch {
          return [c.region_id];
        }
      })(),
      vehicles,
      drivers,
      history,
    };
  });

  res.json({ centres });
});

app.post('/api/centres', requireAuth, requireRole('creator'), (req: AuthedRequest, res) => {
  const { name, address, region_id, service_region_ids, lat, lng, capacity_kg } = req.body || {};
  if (!name || !address || !region_id || !isValidLatLng(lat, lng)) {
    res.status(400).json({ error: 'Name, address, primary region, and valid coordinates are required.' });
    return;
  }
  const id = `dwcc-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const regionsArr = Array.isArray(service_region_ids) && service_region_ids.length > 0 ? service_region_ids : [region_id];
  db.prepare(`
    INSERT INTO collection_centres (id, name, address, region_id, service_region_ids, lat, lng, capacity_kg, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, address, region_id, JSON.stringify(regionsArr), lat, lng, Math.max(100, Number(capacity_kg || 5000)), nowUtcIso());
  res.status(201).json({ id, name });
});

app.patch('/api/centres/:id', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const centreId = req.params.id;
  if (user.role === 'head' && user.centre_id !== centreId) {
    res.status(403).json({ error: 'Heads can only manage their assigned collection centre.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM collection_centres WHERE id = ?').get(centreId) as any;
  if (!existing) {
    res.status(404).json({ error: 'Collection centre not found.' });
    return;
  }

  const {
    waste_segregated_kg,
    waste_processed_kg,
    waste_recycled_kg,
    pending_waste_kg,
    capacity_kg,
    name,
    address,
  } = req.body || {};

  db.prepare(`
    UPDATE collection_centres
    SET name = ?, address = ?, capacity_kg = ?,
        waste_segregated_kg = ?, waste_processed_kg = ?, waste_recycled_kg = ?, pending_waste_kg = ?
    WHERE id = ?
  `).run(
    user.role === 'creator' && name ? name : existing.name,
    user.role === 'creator' && address ? address : existing.address,
    capacity_kg != null ? Number(capacity_kg) : existing.capacity_kg,
    waste_segregated_kg != null ? Number(waste_segregated_kg) : existing.waste_segregated_kg,
    waste_processed_kg != null ? Number(waste_processed_kg) : existing.waste_processed_kg,
    waste_recycled_kg != null ? Number(waste_recycled_kg) : existing.waste_recycled_kg,
    pending_waste_kg != null ? Number(pending_waste_kg) : existing.pending_waste_kg,
    centreId
  );

  res.json({ ok: true });
});

// ---------- FLEET (DRIVERS & VEHICLES) ----------

app.get('/api/fleet', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  let drivers: any[];
  let vehicles: any[];

  if (user.role === 'creator') {
    drivers = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.phone, u.centre_id, u.active, c.name as centre_name,
                (SELECT COUNT(*) FROM assignments a WHERE a.driver_id = u.id AND a.status != 'Cleared') as active_tasks,
                (SELECT COUNT(*) FROM assignments a WHERE a.driver_id = u.id AND a.status = 'Cleared') as completed_tasks
         FROM users u
         LEFT JOIN collection_centres c ON c.id = u.centre_id
         WHERE u.role = 'driver'
         ORDER BY u.name ASC`
      )
      .all();
    vehicles = db
      .prepare(
        `SELECT v.*, c.name as centre_name, du.name as driver_name
         FROM vehicles v
         LEFT JOIN collection_centres c ON c.id = v.centre_id
         LEFT JOIN users du ON du.id = v.driver_id
         ORDER BY v.registration_no ASC`
      )
      .all();
  } else {
    drivers = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.phone, u.centre_id, u.active, c.name as centre_name,
                (SELECT COUNT(*) FROM assignments a WHERE a.driver_id = u.id AND a.status != 'Cleared') as active_tasks,
                (SELECT COUNT(*) FROM assignments a WHERE a.driver_id = u.id AND a.status = 'Cleared') as completed_tasks
         FROM users u
         LEFT JOIN collection_centres c ON c.id = u.centre_id
         WHERE u.role = 'driver' AND u.centre_id = ?
         ORDER BY u.name ASC`
      )
      .all(user.centre_id || '');
    vehicles = db
      .prepare(
        `SELECT v.*, c.name as centre_name, du.name as driver_name
         FROM vehicles v
         LEFT JOIN collection_centres c ON c.id = v.centre_id
         LEFT JOIN users du ON du.id = v.driver_id
         WHERE v.centre_id = ?
         ORDER BY v.registration_no ASC`
      )
      .all(user.centre_id || '');
  }

  res.json({ drivers, vehicles });
});

// ---------- SATELLITE & REGIONAL MONITORING (CREATOR & HEAD ONLY) ----------

app.get('/api/monitoring', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const authorizedRegionIds = getHeadAuthorizedRegions(user);
  if (authorizedRegionIds.length === 0) {
    res.json({ regions: [], hotspots: [], reports: [], aerialHistory: [], centres: [] });
    return;
  }

  const placeholders = authorizedRegionIds.map(() => '?').join(',');
  const regions = db.prepare(`SELECT * FROM regions WHERE id IN (${placeholders}) ORDER BY name ASC`).all(...authorizedRegionIds) as any[];
  const hotspots = db
    .prepare(
      `SELECT h.*, r.name as region_name
       FROM hotspots h
       LEFT JOIN regions r ON r.id = h.region_id
       WHERE h.region_id IN (${placeholders})
       ORDER BY h.created_at DESC`
    )
    .all(...authorizedRegionIds);

  const reports = db
    .prepare(
      `SELECT wr.id, wr.region_id, r.name as region_name, wr.address, wr.lat, wr.lng, wr.status, wr.priority,
              wr.estimated_qty_kg, wr.actual_collected_kg, wr.primary_waste_type, wr.created_at, wr.before_image_url, wr.after_image_url
       FROM waste_reports wr
       LEFT JOIN regions r ON r.id = wr.region_id
       WHERE wr.region_id IN (${placeholders})
       ORDER BY wr.created_at DESC`
    )
    .all(...authorizedRegionIds) as any[];

  const centres = db
    .prepare(
      `SELECT id, name, address, region_id, lat, lng, waste_received_kg, waste_recycled_kg, capacity_kg
       FROM collection_centres
       WHERE region_id IN (${placeholders})`
    )
    .all(...authorizedRegionIds) as any[];

  const aerialHistory = db
    .prepare(
      `SELECT a.*, r.name as region_name, u.name as created_by_name
       FROM ai_analyses a
       LEFT JOIN regions r ON r.id = a.region_id
       LEFT JOIN users u ON u.id = a.created_by
       WHERE a.analysis_type = 'aerial_hotspot'
         AND ${user.role === 'creator' ? `(a.region_id IN (${placeholders}) OR a.region_id IS NULL)` : `a.region_id IN (${placeholders})`}
       ORDER BY a.created_at DESC
       LIMIT 12`
    )
    .all(...authorizedRegionIds) as any[];

  // Combine demo baseline + live DB reports per region
  const regionSummaries = regions.map((r) => {
    const regReports = reports.filter((rep) => rep.region_id === r.id);
    const liveCleared = regReports.filter((rep) => rep.status === 'Cleared');
    const livePending = regReports.filter((rep) => rep.status !== 'Cleared' && rep.status !== 'Rejected');
    const liveDetectedKg = regReports.reduce((acc, rep) => acc + Number(rep.actual_collected_kg ?? rep.estimated_qty_kg ?? 0), 0);
    const liveClearedKg = liveCleared.reduce((acc, rep) => acc + Number(rep.actual_collected_kg ?? rep.estimated_qty_kg ?? 0), 0);
    const livePendingKg = livePending.reduce((acc, rep) => acc + Number(rep.estimated_qty_kg ?? 0), 0);

    const detectedKg = Math.round(r.demo_waste_detected_kg + liveDetectedKg);
    const clearedKg = Math.round(r.demo_waste_cleared_kg + liveClearedKg);
    const pendingKg = Math.round(r.demo_waste_pending_kg + livePendingKg);
    const reportedCount = r.demo_reported_locations + regReports.length;
    const clearedCount = r.demo_cleared_locations + liveCleared.length;
    const pendingCount = Math.max(0, reportedCount - clearedCount);
    const performancePct = detectedKg > 0 ? Math.min(100, Math.round((clearedKg / detectedKg) * 100)) : 0;

    return {
      ...r,
      detected_kg: detectedKg,
      cleared_kg: clearedKg,
      pending_kg: pendingKg,
      reported_locations: reportedCount,
      cleared_locations: clearedCount,
      pending_locations: pendingCount,
      active_centres: centres.filter((c) => c.region_id === r.id).length || 1,
      performance_pct: performancePct,
      live_reports_count: regReports.length,
    };
  });

  res.json({
    regions: regionSummaries,
    hotspots,
    reports,
    centres,
    aerialHistory: aerialHistory.map((a) => ({
      ...a,
      zones: (() => {
        try {
          return JSON.parse(a.waste_types_json || '[]');
        } catch {
          return [];
        }
      })(),
    })),
  });
});

// ---------- ANALYTICS & PREDICTION ENDPOINT ----------

app.get('/api/analytics', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const authorizedRegions = getHeadAuthorizedRegions(user);
  const placeholders = authorizedRegions.length > 0 ? authorizedRegions.map(() => '?').join(',') : `'none'`;

  const regions = db
    .prepare(`SELECT * FROM regions WHERE id IN (${placeholders}) ORDER BY name ASC`)
    .all(...authorizedRegions) as any[];

  const reports = db
    .prepare(`SELECT * FROM waste_reports WHERE region_id IN (${placeholders})`)
    .all(...authorizedRegions) as any[];

  const history = db
    .prepare(`SELECT * FROM collection_history WHERE region_id IN (${placeholders}) ORDER BY verified_at ASC`)
    .all(...authorizedRegions) as any[];

  // Region comparison chart
  const regionComparison = regions.map((r) => {
    const regReports = reports.filter((x) => x.region_id === r.id);
    const liveClearedKg = regReports
      .filter((x) => x.status === 'Cleared')
      .reduce((s, x) => s + Number(x.actual_collected_kg || x.estimated_qty_kg || 0), 0);
    const livePendingKg = regReports
      .filter((x) => x.status !== 'Cleared' && x.status !== 'Rejected')
      .reduce((s, x) => s + Number(x.estimated_qty_kg || 0), 0);
    const detected = Math.round(r.demo_waste_detected_kg + liveClearedKg + livePendingKg);
    const cleared = Math.round(r.demo_waste_cleared_kg + liveClearedKg);
    const pending = Math.round(r.demo_waste_pending_kg + livePendingKg);
    return {
      regionId: r.id,
      region: r.name,
      detectedKg: detected,
      clearedKg: cleared,
      pendingKg: pending,
      reportedLocations: r.demo_reported_locations + regReports.length,
      clearedLocations: r.demo_cleared_locations + regReports.filter((x) => x.status === 'Cleared').length,
      affectedAreaKm2: r.demo_affected_area_km2,
    };
  });

  // Dynamic last 6 months & last 7 days in Asia/Kolkata (IST) — no hardcoded month/day labels
  const nowIstParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const istYear = Number(nowIstParts.find((p) => p.type === 'year')?.value || new Date().getUTCFullYear());
  const istMonth = Number(nowIstParts.find((p) => p.type === 'month')?.value || new Date().getUTCMonth() + 1);

  const liveCollectedSum = history.reduce((s, h) => s + Number(h.collected_kg || 0), 0);
  const scaleFactor = user.role === 'creator' ? 1 : user.role === 'head' ? 0.35 : 0.2;
  const baselineMultipliers = [0.63, 0.69, 0.74, 0.84, 0.91, 1.0];
  const monthlyTrends = baselineMultipliers.map((mult, idx) => {
    const offset = idx - 5;
    const d = new Date(Date.UTC(istYear, istMonth - 1 + offset, 15));
    const label = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', month: 'short' });
    const isCurrent = idx === 5;
    return {
      month: label,
      detectedKg: Math.round(4950 * mult * scaleFactor + (isCurrent ? liveCollectedSum : 0)),
      collectedKg: Math.round(3650 * mult * scaleFactor + (isCurrent ? liveCollectedSum : 0)),
      recycledKg: Math.round(3120 * mult * scaleFactor + (isCurrent ? liveCollectedSum * 0.84 : 0)),
    };
  });

  // Rolling last 7 days ending today (IST)
  const weeklyMultipliers = [0.78, 0.88, 0.94, 0.82, 1.0, 1.08, 0.9];
  const weeklyProgress = weeklyMultipliers.map((mult, idx) => {
    const daysBack = 6 - idx;
    const d = new Date(Date.now() - daysBack * 86400 * 1000);
    const label = d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short' });
    const isToday = daysBack === 0;
    return {
      day: label,
      reportedKg: Math.round(180 * mult * scaleFactor + (isToday ? liveCollectedSum * 0.25 : 0)),
      clearedKg: Math.round(156 * mult * scaleFactor + (isToday ? liveCollectedSum * 0.25 : 0)),
    };
  });

  // Material category distribution computed from real waste_reports in SQLite (with demo fallback only if empty)
  const categoryCounts: Record<string, number> = {};
  for (const r of reports) {
    const text = `${r.primary_waste_type || ''} ${r.plastic_category || ''}`.toLowerCase();
    let bucket = 'Mixed Dry Waste';
    if (text.includes('pet') || text.includes('bottle')) bucket = 'PET Bottles (#1)';
    else if (text.includes('paper') || text.includes('cardboard')) bucket = 'Cardboard & Paper';
    else if (text.includes('wrapper') || text.includes('mlp') || text.includes('packaging')) bucket = 'Food Packaging / MLP';
    else if (text.includes('bag') || text.includes('ldpe')) bucket = 'LDPE Plastic Bags (#4)';
    else if (text.includes('hdpe') || text.includes('rigid') || text.includes('container')) bucket = 'Rigid Containers (HDPE/PP)';
    categoryCounts[bucket] = (categoryCounts[bucket] || 0) + Number(r.actual_collected_kg || r.estimated_qty_kg || 1);
  }
  const totalCatWeight = Object.values(categoryCounts).reduce((a, b) => a + b, 0);
  const plasticDistribution =
    totalCatWeight > 0
      ? Object.entries(categoryCounts).map(([name, val]) => ({
          name,
          value: Math.max(1, Math.round((val / totalCatWeight) * 100)),
        }))
      : [
          { name: 'PET Bottles (#1)', value: 38 },
          { name: 'Food Packaging / MLP', value: 24 },
          { name: 'LDPE Plastic Bags (#4)', value: 17 },
          { name: 'Rigid Containers (HDPE/PP)', value: 12 },
          { name: 'Cardboard & Paper', value: 9 },
        ];

  // Estimated 14-day accumulation forecast (clearly labeled as statistical estimate)
  const basePending = regionComparison.reduce((s, r) => s + r.pendingKg, 0);
  const accumulationPrediction = [
    { window: 'Today', estimatedAccumulationKg: basePending, projectedWithDispatchKg: basePending },
    { window: '+3 Days', estimatedAccumulationKg: Math.round(basePending * 1.12), projectedWithDispatchKg: Math.round(basePending * 0.82) },
    { window: '+7 Days', estimatedAccumulationKg: Math.round(basePending * 1.28), projectedWithDispatchKg: Math.round(basePending * 0.58) },
    { window: '+14 Days', estimatedAccumulationKg: Math.round(basePending * 1.54), projectedWithDispatchKg: Math.round(basePending * 0.34) },
  ];

  // Centre comparison (Creator & Head)
  let centreComparison: any[] = [];
  if (user.role === 'creator') {
    centreComparison = db
      .prepare('SELECT id, name, waste_received_kg, plastic_received_kg, waste_segregated_kg, waste_processed_kg, waste_recycled_kg, pending_waste_kg, capacity_kg FROM collection_centres')
      .all();
  } else if (user.role === 'head' && user.centre_id) {
    centreComparison = db
      .prepare('SELECT id, name, waste_received_kg, plastic_received_kg, waste_segregated_kg, waste_processed_kg, waste_recycled_kg, pending_waste_kg, capacity_kg FROM collection_centres WHERE id = ?')
      .all(user.centre_id);
  }

  // Driver performance (Creator & Head)
  let driverPerformance: any[] = [];
  if (user.role === 'creator' || user.role === 'head') {
    driverPerformance = db
      .prepare(
        `SELECT u.id, u.name,
                COUNT(DISTINCT a.id) as total_assignments,
                SUM(CASE WHEN a.status = 'Cleared' THEN 1 ELSE 0 END) as completed,
                COALESCE(SUM(CASE WHEN a.status = 'Cleared' THEN a.actual_qty_kg ELSE 0 END), 0) as collected_kg
         FROM users u
         LEFT JOIN assignments a ON a.driver_id = u.id
         WHERE u.role = 'driver' ${user.role === 'head' ? 'AND u.centre_id = ?' : ''}
         GROUP BY u.id`
      )
      .all(...(user.role === 'head' ? [user.centre_id || ''] : []));
  }

  res.json({
    regionComparison,
    monthlyTrends,
    weeklyProgress,
    plasticDistribution,
    accumulationPrediction,
    centreComparison,
    driverPerformance,
    predictionDisclaimer:
      'Accumulation projections are statistical estimates derived from demo baseline rates and recorded reports, not guaranteed outcomes.',
  });
});

// ---------- LIVE LOCATION SHARING & SUPER ADMIN MONITORING ----------

app.post('/api/location/share', requireAuth, requireRole('user', 'driver'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const { sharing_enabled, lat, lng, accuracy_m, report_id, tracking_mode } = req.body || {};
  const source: 'gps' | 'manual' = tracking_mode === 'manual' ? 'manual' : 'gps';
  // Manual coordinates are never falsely flagged as live GPS sharing
  const enabled = source === 'manual' ? false : Boolean(sharing_enabled);
  const nowIso = nowUtcIso();

  if (!enabled && (lat === undefined || lng === undefined)) {
    db.prepare(
      `UPDATE user_live_locations SET sharing_enabled = 0, updated_at = ? WHERE user_id = ?`
    ).run(nowIso, user.id);

    if (user.role === 'driver') {
      db.prepare(
        `UPDATE assignments SET live_sharing_enabled = 0, updated_at = ? WHERE driver_id = ? AND status != 'Cleared'`
      ).run(nowIso, user.id);
    }

    broadcastEvent(
      'location:updated',
      { userId: user.id, role: user.role, sharingEnabled: false, updatedAt: nowIso },
      { roles: ['creator', 'head'], centreId: user.centre_id }
    );
    res.json({ ok: true, sharing_enabled: false, source, updated_at: nowIso });
    return;
  }

  if (!isValidLatLng(lat, lng)) {
    res.status(400).json({ error: 'Valid geographic latitude (-90 to 90) and longitude (-180 to 180) are required.' });
    return;
  }

  const safeAcc = typeof accuracy_m === 'number' && Number.isFinite(accuracy_m) && accuracy_m >= 0 ? accuracy_m : null;
  const safeReportId = typeof report_id === 'string' && report_id.trim() ? report_id.trim() : null;

  db.prepare(`
    INSERT INTO user_live_locations (user_id, role, lat, lng, accuracy_m, sharing_enabled, report_id, source, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      lat = excluded.lat,
      lng = excluded.lng,
      accuracy_m = excluded.accuracy_m,
      sharing_enabled = excluded.sharing_enabled,
      report_id = excluded.report_id,
      source = excluded.source,
      updated_at = excluded.updated_at
  `).run(user.id, user.role, lat, lng, safeAcc, enabled ? 1 : 0, safeReportId, source, nowIso);

  if (user.role === 'driver') {
    db.prepare(`
      UPDATE assignments
      SET current_lat = ?, current_lng = ?, tracking_mode = ?,
          live_sharing_enabled = ?, last_location_at = ?, updated_at = ?
      WHERE driver_id = ? AND status != 'Cleared'
    `).run(lat, lng, enabled ? 'gps' : 'simulated', enabled ? 1 : 0, nowIso, nowIso, user.id);

    db.prepare(`
      UPDATE vehicles
      SET current_lat = ?, current_lng = ?, last_location_at = ?, updated_at = ?
      WHERE driver_id = ?
    `).run(lat, lng, nowIso, nowIso, user.id);
  }

  broadcastEvent(
    'location:updated',
    { userId: user.id, role: user.role, sharingEnabled: enabled, source, updatedAt: nowIso },
    {
      roles: ['creator', 'head'],
      centreId: user.centre_id,
      userIds: user.role === 'driver'
        ? (
            db
              .prepare(`SELECT DISTINCT wr.reporter_id FROM assignments a JOIN waste_reports wr ON wr.id = a.report_id WHERE a.driver_id = ? AND a.status != 'Cleared'`)
              .all(user.id) as Array<{ reporter_id: string }>
          ).map((r) => r.reporter_id)
        : [user.id],
    }
  );

  res.json({ ok: true, sharing_enabled: enabled, source, lat, lng, accuracy_m: safeAcc, updated_at: nowIso });
});

app.get('/api/admin/live-locations', requireAuth, requireRole('creator'), (req, res) => {
  const regionFilter = req.query.regionId ? String(req.query.regionId) : 'all';
  const centreFilter = req.query.centreId ? String(req.query.centreId) : 'all';
  const driverFilter = req.query.driverId ? String(req.query.driverId) : 'all';
  const statusFilter = req.query.status ? String(req.query.status) : 'all';

  let sql = `
    SELECT u.id as driver_id, u.name as driver_name, u.phone as driver_phone, u.email as driver_email,
           u.centre_id, c.name as centre_name, c.region_id, r.name as region_name,
           v.id as vehicle_id, v.registration_no as vehicle_reg, v.vehicle_type, v.status as vehicle_status,
           v.current_lat as veh_lat, v.current_lng as veh_lng, v.last_location_at as veh_last_at,
           ll.lat as live_lat, ll.lng as live_lng, ll.accuracy_m, ll.sharing_enabled as ll_sharing, ll.updated_at as ll_updated_at,
           a.report_id as active_report_id, a.status as active_report_status,
           a.pickup_lat, a.pickup_lng, a.current_lat as asg_lat, a.current_lng as asg_lng,
           a.tracking_mode as asg_tracking_mode, a.live_sharing_enabled as asg_sharing,
           a.last_location_at as asg_last_at,
           wr.address as active_report_address
    FROM users u
    LEFT JOIN collection_centres c ON c.id = u.centre_id
    LEFT JOIN regions r ON r.id = c.region_id
    LEFT JOIN vehicles v ON v.driver_id = u.id
    LEFT JOIN user_live_locations ll ON ll.user_id = u.id
    LEFT JOIN assignments a ON a.id = (
      SELECT a2.id FROM assignments a2
      WHERE a2.driver_id = u.id AND a2.status != 'Cleared'
      ORDER BY a2.updated_at DESC
      LIMIT 1
    )
    LEFT JOIN waste_reports wr ON wr.id = a.report_id
    WHERE u.role = 'driver' AND u.active = 1
  `;
  const params: any[] = [];

  if (regionFilter && regionFilter !== 'all') {
    sql += ' AND c.region_id = ?';
    params.push(regionFilter);
  }
  if (centreFilter && centreFilter !== 'all') {
    sql += ' AND u.centre_id = ?';
    params.push(centreFilter);
  }
  if (driverFilter && driverFilter !== 'all') {
    sql += ' AND u.id = ?';
    params.push(driverFilter);
  }
  if (statusFilter && statusFilter !== 'all') {
    if (statusFilter === 'sharing') {
      sql += ' AND (COALESCE(ll.sharing_enabled, 0) = 1 OR COALESCE(a.live_sharing_enabled, 0) = 1)';
    } else if (statusFilter === 'idle') {
      sql += ' AND a.id IS NULL';
    } else {
      sql += ' AND a.status = ?';
      params.push(statusFilter);
    }
  }

  sql += ' ORDER BY COALESCE(ll.sharing_enabled, 0) DESC, u.name ASC';
  const rows = db.prepare(sql).all(...params) as any[];

  const locations = rows.map((row) => {
    const isLiveGps = Boolean(row.ll_sharing === 1 || (row.asg_sharing === 1 && row.asg_tracking_mode === 'gps'));
    const lat = row.ll_sharing === 1 ? row.live_lat : row.asg_lat ?? row.veh_lat ?? null;
    const lng = row.ll_sharing === 1 ? row.live_lng : row.asg_lng ?? row.veh_lng ?? null;
    const lastAt = row.ll_sharing === 1 ? row.ll_updated_at : row.asg_last_at ?? row.veh_last_at ?? null;
    const trackingMode = isLiveGps ? 'gps' : row.asg_tracking_mode === 'gps' ? 'gps' : lat != null ? 'simulated' : 'unavailable';
    return {
      driver_id: row.driver_id,
      driver_name: row.driver_name,
      driver_phone: row.driver_phone,
      driver_email: row.driver_email,
      centre_id: row.centre_id,
      centre_name: row.centre_name,
      region_id: row.region_id,
      region_name: row.region_name,
      vehicle_id: row.vehicle_id,
      vehicle_reg: row.vehicle_reg,
      vehicle_type: row.vehicle_type,
      vehicle_status: row.vehicle_status,
      active_report_id: row.active_report_id,
      active_report_status: row.active_report_status,
      active_report_address: row.active_report_address,
      pickup_lat: row.pickup_lat,
      pickup_lng: row.pickup_lng,
      lat,
      lng,
      accuracy_m: row.ll_sharing === 1 ? row.accuracy_m : null,
      tracking_mode: trackingMode,
      live_sharing_enabled: isLiveGps ? 1 : 0,
      last_location_at: lastAt,
    };
  });

  res.json({ locations });
});

// ---------- SUPER ADMIN MANAGEMENT ROUTES ----------

app.get('/api/admin/users', requireAuth, requireRole('creator'), (_req, res) => {
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.region_id, u.centre_id, u.active, u.created_at,
              r.name as region_name, c.name as centre_name
       FROM users u
       LEFT JOIN regions r ON r.id = u.region_id
       LEFT JOIN collection_centres c ON c.id = u.centre_id
       ORDER BY u.role ASC, u.created_at DESC`
    )
    .all();
  res.json({ users });
});

app.post('/api/admin/heads', requireAuth, requireRole('creator'), (req, res) => {
  const { name, email, password, phone, region_id, centre_id } = req.body || {};
  if (!name || !email || !password || password.length < 6 || !centre_id) {
    res.status(400).json({ error: 'Name, email, password (6+ chars), and collection centre are required.' });
    return;
  }
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(String(email).toLowerCase());
  if (existing) {
    res.status(409).json({ error: 'Email already registered.' });
    return;
  }
  const centre = db.prepare('SELECT id, region_id FROM collection_centres WHERE id = ?').get(centre_id) as
    | { id: string; region_id: string }
    | undefined;
  if (!centre) {
    res.status(400).json({ error: 'Selected collection centre does not exist.' });
    return;
  }
  const id = `usr-head-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, phone, region_id, centre_id, active)
    VALUES (?, ?, ?, ?, 'head', ?, ?, ?, 1)
  `).run(id, name, String(email).toLowerCase(), hashPassword(password), phone || null, region_id || centre.region_id, centre_id);
  db.prepare('UPDATE collection_centres SET head_user_id = ? WHERE id = ?').run(id, centre_id);
  res.status(201).json({ id, name, email, role: 'head' });
});

app.patch('/api/admin/users/:id', requireAuth, requireRole('creator'), (req: AuthedRequest, res) => {
  const targetId = req.params.id;
  if (targetId === req.user!.id && req.body?.active === 0) {
    res.status(400).json({ error: 'You cannot deactivate your own Super Admin account.' });
    return;
  }
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as any;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }
  const { active, centre_id, region_id, name, phone } = req.body || {};
  const nextCentreId = centre_id !== undefined ? centre_id : existing.centre_id;
  let nextRegionId = region_id !== undefined ? region_id : existing.region_id;
  if (existing.role === 'head' && nextCentreId) {
    const cRow = db.prepare('SELECT region_id FROM collection_centres WHERE id = ?').get(nextCentreId) as
      | { region_id: string }
      | undefined;
    if (cRow) nextRegionId = cRow.region_id;
  }
  db.prepare(`
    UPDATE users
    SET active = ?, centre_id = ?, region_id = ?, name = ?, phone = ?
    WHERE id = ?
  `).run(
    active !== undefined ? (active ? 1 : 0) : existing.active,
    nextCentreId,
    nextRegionId,
    name ? String(name) : existing.name,
    phone !== undefined ? (phone ? String(phone) : null) : existing.phone,
    targetId
  );
  if (existing.role === 'head' && nextCentreId) {
    db.prepare('UPDATE collection_centres SET head_user_id = NULL WHERE head_user_id = ? AND id != ?').run(targetId, nextCentreId);
    db.prepare('UPDATE collection_centres SET head_user_id = ? WHERE id = ?').run(targetId, nextCentreId);
  }
  res.json({ ok: true });
});

app.post('/api/admin/drivers', requireAuth, requireRole('creator'), (req, res) => {
  const { name, email, password, phone, centre_id } = req.body || {};
  if (!name || !email || !password || String(password).length < 6 || !centre_id) {
    res.status(400).json({ error: 'Name, email, password (6+ chars), and collection centre are required.' });
    return;
  }
  const cleanEmail = String(email).trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(cleanEmail);
  if (existing) {
    res.status(409).json({ error: 'Email already registered.' });
    return;
  }
  const centre = db.prepare('SELECT id, region_id FROM collection_centres WHERE id = ?').get(centre_id) as
    | { id: string; region_id: string }
    | undefined;
  if (!centre) {
    res.status(400).json({ error: 'Selected collection centre does not exist.' });
    return;
  }
  const id = `usr-drv-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO users (id, name, email, password_hash, role, phone, region_id, centre_id, active, created_at)
    VALUES (?, ?, ?, ?, 'driver', ?, ?, ?, 1, ?)
  `).run(id, String(name).trim(), cleanEmail, hashPassword(String(password)), phone ? String(phone).trim() : null, centre.region_id, centre.id, nowUtcIso());
  res.status(201).json({ id, name: String(name).trim(), email: cleanEmail, role: 'driver', centre_id: centre.id });
});

app.post('/api/admin/vehicles', requireAuth, requireRole('creator'), (req, res) => {
  const { registration_no, vehicle_type, capacity_kg, centre_id, driver_id } = req.body || {};
  if (!registration_no || !vehicle_type || !centre_id) {
    res.status(400).json({ error: 'Registration number, vehicle type, and collection centre are required.' });
    return;
  }
  const cleanReg = String(registration_no).trim().toUpperCase();
  const dup = db.prepare('SELECT id FROM vehicles WHERE UPPER(registration_no) = ?').get(cleanReg);
  if (dup) {
    res.status(409).json({ error: 'A vehicle with this registration number already exists.' });
    return;
  }
  const centre = db.prepare('SELECT id, lat, lng FROM collection_centres WHERE id = ?').get(centre_id) as
    | { id: string; lat: number; lng: number }
    | undefined;
  if (!centre) {
    res.status(400).json({ error: 'Selected collection centre does not exist.' });
    return;
  }
  const cap = Number(capacity_kg || 650);
  if (!Number.isFinite(cap) || cap <= 0 || cap > 50000) {
    res.status(400).json({ error: 'Vehicle capacity must be a positive number (up to 50,000 kg).' });
    return;
  }
  const id = `veh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const nowIso = nowUtcIso();
  db.prepare(`
    INSERT INTO vehicles (id, registration_no, vehicle_type, capacity_kg, centre_id, driver_id, status, current_lat, current_lng, last_location_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'available', ?, ?, ?, ?)
  `).run(id, cleanReg, String(vehicle_type).trim(), cap, centre.id, driver_id || null, centre.lat, centre.lng, nowIso, nowIso);
  res.status(201).json({ id, registration_no: cleanReg, centre_id: centre.id });
});

app.post('/api/admin/regions', requireAuth, requireRole('creator'), (req, res) => {
  const { name, zone, center_lat, center_lng, demo_affected_area_km2 } = req.body || {};
  if (!name || !isValidLatLng(center_lat, center_lng)) {
    res.status(400).json({ error: 'Region name and valid coordinates are required.' });
    return;
  }
  const id = `reg-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare(`
    INSERT INTO regions (id, name, zone, center_lat, center_lng, demo_affected_area_km2, is_demo_baseline, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?)
  `).run(id, String(name).trim(), zone || 'Bengaluru Metropolitan', center_lat, center_lng, Number(demo_affected_area_km2 || 4.0), nowUtcIso());
  res.status(201).json({ id, name: String(name).trim() });
});

app.get('/api/admin/export-csv', requireAuth, requireRole('creator', 'head'), (req: AuthedRequest, res) => {
  const user = req.user!;
  const rows = (
    user.role === 'creator'
      ? db
          .prepare(
            `SELECT wr.id, r.name as region, c.name as centre, wr.status, wr.priority,
                    wr.primary_waste_type, wr.plastic_category, wr.estimated_qty_kg, wr.actual_collected_kg,
                    wr.address, wr.lat, wr.lng, wr.created_at, wr.verified_at
             FROM waste_reports wr
             LEFT JOIN regions r ON r.id = wr.region_id
             LEFT JOIN collection_centres c ON c.id = wr.centre_id
             ORDER BY wr.created_at DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT wr.id, r.name as region, c.name as centre, wr.status, wr.priority,
                    wr.primary_waste_type, wr.plastic_category, wr.estimated_qty_kg, wr.actual_collected_kg,
                    wr.address, wr.lat, wr.lng, wr.created_at, wr.verified_at
             FROM waste_reports wr
             LEFT JOIN regions r ON r.id = wr.region_id
             LEFT JOIN collection_centres c ON c.id = wr.centre_id
             WHERE wr.centre_id = ?
             ORDER BY wr.created_at DESC`
          )
          .all(user.centre_id || '')
  ) as any[];

  const headers = [
    'Report ID',
    'Region',
    'Collection Centre',
    'Status',
    'Priority',
    'Waste Type',
    'Plastic Category',
    'Estimated Qty (kg)',
    'Actual Collected (kg)',
    'Address',
    'Latitude',
    'Longitude',
    'Reported At (IST)',
    'Verified At (IST)',
  ];
  const escapeCsv = (val: any) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const csvLines = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.id,
        r.region,
        r.centre,
        r.status,
        r.priority,
        r.primary_waste_type,
        r.plastic_category,
        r.estimated_qty_kg,
        r.actual_collected_kg ?? '',
        r.address,
        r.lat,
        r.lng,
        formatIstTimestamp(r.created_at),
        r.verified_at ? formatIstTimestamp(r.verified_at) : '',
      ]
        .map(escapeCsv)
        .join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="plastiq-ai-waste-report.csv"');
  res.send(csvLines.join('\n'));
});

// ---------- NOTIFICATIONS ----------

app.get('/api/notifications', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  let rows: any[];
  if (user.role === 'creator') {
    rows = db.prepare('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 40').all();
  } else {
    rows = db
      .prepare(
        `SELECT * FROM notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 30`
      )
      .all(user.id);
  }
  res.json({ notifications: rows });
});

app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  if (user.role === 'creator') {
    db.prepare('UPDATE notifications SET is_read = 1').run();
  } else {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(user.id);
  }
  res.json({ ok: true });
});

// ---------- VITE DEV / STATIC PRODUCTION MOUNT ----------

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PLASTIQ AI server running at http://localhost:${PORT}`);
  });
}

startServer();
