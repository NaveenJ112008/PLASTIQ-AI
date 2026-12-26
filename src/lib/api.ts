// In-memory Bearer token store (never stored in localStorage/sessionStorage for security)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export async function apiRequest<T = any>(
  path: string,
  options: { method?: string; body?: unknown; isCsv?: boolean } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const payload = await res.json();
      if (payload?.error) errMsg = payload.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(errMsg);
  }

  if (options.isCsv) {
    return (await res.text()) as unknown as T;
  }
  return (await res.json()) as T;
}

export const IST_TIMEZONE = 'Asia/Kolkata';

export function parseUtcDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const trimmed = String(iso).trim();
  if (!trimmed) return null;
  const normalized = trimmed.includes('T')
    ? /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)
      ? trimmed
      : `${trimmed}Z`
    : `${trimmed.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatShortDate(iso: string | null | undefined): string {
  const d = parseUtcDate(iso);
  if (!d) return iso ? String(iso) : '—';
  const formatted = d.toLocaleString('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatted.replace(/\bam\b/i, 'AM').replace(/\bpm\b/i, 'PM')} IST`;
}

export function formatCurrentIstTimestamp(): string {
  return formatExactTimestamp(new Date().toISOString());
}

export const ALLOWED_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
export const MAX_IMAGE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

export function validateClientImageFile(file: File): string | null {
  const mime = (file.type || '').toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.includes(mime)) {
    return 'Unsupported file type. Please upload a PNG, JPEG, or WebP photograph.';
  }
  if (file.size <= 0) {
    return 'The selected image file is empty.';
  }
  if (file.size > MAX_IMAGE_FILE_BYTES) {
    return 'Image file is too large. Please upload a photograph smaller than 8 MB.';
  }
  return null;
}

export function statusColorClass(status: string): string {
  switch (status) {
    case 'Cleared':
      return 'text-emerald-700 font-semibold';
    case 'Awaiting Verification':
      return 'text-amber-700 font-semibold';
    case 'Collector On The Way':
    case 'Collection In Progress':
    case 'Assigned':
      return 'text-sky-700 font-semibold';
    case 'Rejected':
      return 'text-red-700 font-semibold';
    default:
      return 'text-[#2E3C35] font-medium';
  }
}

export function priorityColorClass(priority: string): string {
  if (priority === 'High') return 'text-red-700 font-semibold';
  if (priority === 'Medium') return 'text-amber-700 font-semibold';
  return 'text-emerald-700 font-medium';
}

export function formatExactTimestamp(iso: string | null | undefined): string {
  const d = parseUtcDate(iso);
  if (!d) return iso ? String(iso) : 'Unavailable';
  const datePart = d.toLocaleDateString('en-IN', {
    timeZone: IST_TIMEZONE,
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-IN', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart}, ${timePart.replace(/\bam\b/i, 'AM').replace(/\bpm\b/i, 'PM')} IST`;
}

export function subscribeRealtimeEvents(
  onEvent: (eventName: string, payload: Record<string, unknown>) => void
): () => void {
  const token = getAuthToken();
  if (!token) return () => {};

  const controller = new AbortController();
  let stopped = false;

  const connect = async () => {
    while (!stopped) {
      try {
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) break;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            let eventName = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) eventName = line.slice(6).trim();
              if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (dataStr) {
              try {
                onEvent(eventName, JSON.parse(dataStr));
              } catch {
                // ignore malformed chunk
              }
            }
          }
        }
      } catch {
        if (stopped) return;
      }
      if (!stopped) {
        await new Promise((r) => setTimeout(r, 3500));
      }
    }
  };

  connect();
  return () => {
    stopped = true;
    controller.abort();
  };
}

