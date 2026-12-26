import { GoogleGenAI, Type } from '@google/genai';

export interface WasteItemBreakdown {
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
  breakdown: WasteItemBreakdown[];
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
  summary: string;
  overallRisk: 'Low' | 'Medium' | 'High';
  suspectedZones: AerialHotspotZone[];
  disclaimer: string;
  isDemoMode: boolean;
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(imageData: string): { mimeType: string; base64: string } {
  const match = imageData.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Unsupported or invalid image format. Please upload a valid PNG, JPEG, or WebP photograph.');
  }
  const normalizedMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  return { mimeType: normalizedMime, base64: match[2] };
}

export function buildDemoWasteAnalysis(pileDimensionsCm?: string): WasteAnalysisResult {
  let volumeLiters: number | null = 165;
  let estKg = 14.5;
  if (pileDimensionsCm) {
    const parts = pileDimensionsCm
      .split(/[xX×,\s]+/)
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (parts.length >= 3) {
      volumeLiters = Math.round((parts[0] * parts[1] * parts[2]) / 1000);
      estKg = Number(Math.max(2, Math.min(250, volumeLiters * 0.085)).toFixed(1));
    }
  }
  const low = Math.max(1, Math.round(estKg * 0.72));
  const high = Math.max(low + 2, Math.round(estKg * 1.28));

  return {
    primaryWasteType: 'Mixed Dry Plastic & Packaging Waste',
    plasticCategory: 'PET (#1), LDPE Film (#4) & Multi-Layer Packaging',
    visibleObjectCount: 34,
    estimatedQtyKg: estKg,
    estimatedQtyRange: `${low} - ${high} kg (Estimated)`,
    volumeEstLiters: volumeLiters,
    confidenceScore: 0.84,
    suggestedPriority: estKg >= 15 ? 'High' : 'Medium',
    summary:
      'Demo Analysis Mode: Detected scattered dry recyclables including clear PET beverage bottles, snack wrappers, plastic carry bags, and rigid food containers. Actual weight must be confirmed on a calibrated DWCC scale after pickup.',
    uncertaintyNote:
      'Quantities are visual estimates (±28% margin) derived from visible surface items and optional pile dimensions — exact mass cannot be determined from a single 2D photograph.',
    breakdown: [
      { category: 'Plastic Bottles (PET)', count: 14, sharePct: 41 },
      { category: 'Food Packaging & Wrappers', count: 9, sharePct: 26 },
      { category: 'Plastic Bags (LDPE)', count: 6, sharePct: 18 },
      { category: 'Plastic Containers & Cardboard', count: 5, sharePct: 15 },
    ],
    isDemoMode: true,
  };
}

export function buildDemoAerialAnalysis(regionName?: string): AerialAnalysisResult {
  return {
    summary: `Demo Aerial Analysis (${regionName || 'Selected Sector'}): Visual review flagged 2 open-ground clusters with high-reflectance white/blue surface patches consistent with bagged or scattered dry plastic debris. Field verification by a DWCC team is required before dispatch.`,
    overallRisk: 'Medium',
    suspectedZones: [
      {
        label: 'Zone A — Central Open Plot Corner',
        severity: 'High',
        estimatedCoverageSqm: 48,
        suspectedMaterials: 'Light-colored plastic sacks, film sheets, and mixed dry debris',
        confidence: 0.78,
        recommendation: 'Schedule ground inspection and dispatch dry-waste auto-tipper if confirmed.',
      },
      {
        label: 'Zone B — Perimeter Road Verge',
        severity: 'Medium',
        estimatedCoverageSqm: 19,
        suspectedMaterials: 'Scattered lightweight packaging and cardboard fragments',
        confidence: 0.71,
        recommendation: 'Include in next scheduled municipal sweeping route.',
      },
    ],
    disclaimer:
      'Demonstration mode active. Aerial/satellite imagery highlights AI-suspected visual anomalies only and does not prove verified waste volume without on-site inspection.',
    isDemoMode: true,
  };
}

export async function analyzeWasteImageWithGemini(
  imageData: string,
  options?: { pileDimensionsCm?: string; locationSensitivity?: string; forceDemo?: boolean }
): Promise<WasteAnalysisResult> {
  if (options?.forceDemo) {
    return buildDemoWasteAnalysis(options.pileDimensionsCm);
  }

  const ai = getAiClient();
  if (!ai) {
    return buildDemoWasteAnalysis(options?.pileDimensionsCm);
  }

  const { mimeType, base64 } = parseDataUrl(imageData);

  const prompt = [
    'You are an environmental waste engineering vision assistant for PLASTIQ AI (Bengaluru Dry Waste Collection Centres).',
    'Analyze this photograph for visible dry waste items: plastic bottles, plastic bags, food packaging, plastic containers, visually identifiable PET plastic, paper, cardboard, mixed dry waste, or other visible waste.',
    options?.pileDimensionsCm
      ? `User-provided approximate pile dimensions (LxWxH in cm): ${options.pileDimensionsCm}. Use this to approximate loose dry waste volume in liters and rough weight range.`
      : 'No physical pile dimensions were provided; estimate loosely from visible object scale and state higher uncertainty.',
    options?.locationSensitivity ? `Location context: ${options.locationSensitivity}.` : '',
    'CRITICAL SCIENTIFIC HONESTY RULE:',
    '- Do NOT invent exact weights from a 2D photograph. Label all weights strictly as visual estimates with an explicit uncertainty range (e.g. "8 - 14 kg (Estimate)").',
    '- If the image does not show waste clearly, reflect that honestly with low visibleObjectCount and low confidenceScore.',
    '- Return valid JSON matching the schema.',
  ]
    .filter(Boolean)
    .join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          primaryWasteType: { type: Type.STRING },
          plasticCategory: { type: Type.STRING },
          visibleObjectCount: { type: Type.INTEGER },
          estimatedQtyKg: { type: Type.NUMBER },
          estimatedQtyRange: { type: Type.STRING },
          volumeEstLiters: { type: Type.NUMBER },
          confidenceScore: { type: Type.NUMBER },
          suggestedPriority: { type: Type.STRING },
          summary: { type: Type.STRING },
          uncertaintyNote: { type: Type.STRING },
          breakdown: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                category: { type: Type.STRING },
                count: { type: Type.INTEGER },
                sharePct: { type: Type.NUMBER },
              },
            },
          },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  let parsed: any = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('AI analysis returned an unreadable response. Please retry or switch to Demo Analysis Mode.');
  }
  const rawPriority = String(parsed.suggestedPriority || 'Medium');
  const suggestedPriority: 'Low' | 'Medium' | 'High' =
    rawPriority === 'High' ? 'High' : rawPriority === 'Low' ? 'Low' : 'Medium';

  return {
    primaryWasteType: String(parsed.primaryWasteType || 'Mixed Dry Waste'),
    plasticCategory: String(parsed.plasticCategory || 'Mixed Dry Plastics'),
    visibleObjectCount: Math.max(0, Number(parsed.visibleObjectCount || 0)),
    estimatedQtyKg: Math.max(0.5, Number(Number(parsed.estimatedQtyKg || 5).toFixed(1))),
    estimatedQtyRange: String(parsed.estimatedQtyRange || 'Visual Estimate'),
    volumeEstLiters:
      parsed.volumeEstLiters != null && Number.isFinite(Number(parsed.volumeEstLiters))
        ? Math.round(Number(parsed.volumeEstLiters))
        : null,
    confidenceScore: Math.max(0.1, Math.min(0.99, Number(parsed.confidenceScore || 0.75))),
    suggestedPriority,
    summary: String(parsed.summary || 'AI visual assessment completed. Quantities are visual estimates.'),
    uncertaintyNote: String(
      parsed.uncertaintyNote ||
        'Visual estimate derived from 2D imagery without scale calibration; actual mass must be weighed at the collection centre.'
    ),
    breakdown: Array.isArray(parsed.breakdown)
      ? parsed.breakdown.slice(0, 8).map((item: any) => ({
          category: String(item.category || 'Other Visible Waste'),
          count: Math.max(0, Number(item.count || 0)),
          sharePct: Math.max(0, Math.min(100, Number(item.sharePct || 0))),
        }))
      : [],
    isDemoMode: false,
  };
}

export async function analyzeAerialImageWithGemini(
  imageData: string,
  regionName?: string,
  forceDemo?: boolean
): Promise<AerialAnalysisResult> {
  if (forceDemo) {
    return buildDemoAerialAnalysis(regionName);
  }
  const ai = getAiClient();
  if (!ai) {
    return buildDemoAerialAnalysis(regionName);
  }

  const { mimeType, base64 } = parseDataUrl(imageData);

  const prompt = [
    'You are an urban environmental aerial imagery analyst for PLASTIQ AI.',
    `Region under review: ${regionName || 'Bengaluru Urban Sector'}.`,
    'Inspect this aerial, drone, or satellite photograph for suspected open-plot dry waste accumulation, dumped plastic sacks, or debris clusters.',
    'CRITICAL HONESTY RULE: Clearly distinguish suspected visual anomalies from confirmed waste. Never claim certainty of material weight from aerial imagery. Recommend ground verification.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: base64,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          overallRisk: { type: Type.STRING },
          disclaimer: { type: Type.STRING },
          suspectedZones: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                severity: { type: Type.STRING },
                estimatedCoverageSqm: { type: Type.NUMBER },
                suspectedMaterials: { type: Type.STRING },
                confidence: { type: Type.NUMBER },
                recommendation: { type: Type.STRING },
              },
            },
          },
        },
      },
    },
  });

  const text = (response.text ?? '{}').trim();
  let parsed: any = {};
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('AI aerial analysis returned an unreadable response. Please retry or run Demo Analysis Mode.');
  }
  const overallRisk =
    parsed.overallRisk === 'High' ? 'High' : parsed.overallRisk === 'Low' ? 'Low' : 'Medium';

  return {
    summary: String(parsed.summary || 'Aerial visual scan completed for suspected waste anomalies.'),
    overallRisk,
    suspectedZones: Array.isArray(parsed.suspectedZones)
      ? parsed.suspectedZones.slice(0, 6).map((z: any) => ({
          label: String(z.label || 'Suspected Cluster'),
          severity: z.severity === 'High' ? 'High' : z.severity === 'Low' ? 'Low' : 'Medium',
          estimatedCoverageSqm: Math.max(1, Math.round(Number(z.estimatedCoverageSqm || 15))),
          suspectedMaterials: String(z.suspectedMaterials || 'Mixed dry surface debris'),
          confidence: Math.max(0.1, Math.min(0.95, Number(z.confidence || 0.7))),
          recommendation: String(z.recommendation || 'Dispatch ground verification team.'),
        }))
      : [],
    disclaimer: String(
      parsed.disclaimer ||
        'AI aerial analysis identifies suspected visual anomalies only; on-site verification is required to confirm waste type and weight.'
    ),
    isDemoMode: false,
  };
}
