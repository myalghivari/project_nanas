import { GoogleGenAI } from '@google/genai';
import type {
  DeliveryPriority,
  PhysicalCondition,
  QualityRiskLevel,
  RipenessLevel,
  RouteCandidateInput,
} from '../src/types.ts';

export interface RouteOptimizationAiInput {
  productName: string;
  commodityType: string;
  quantity: number;
  unit: string;
  harvestedAt: string;
  ripenessLevel: RipenessLevel;
  physicalCondition: PhysicalCondition;
  storageTempC: number | null;
  estimatedShelfLifeHours: number;
  originAddress: string;
  destinationAddress: string;
  waypoints: string[];
  departureAt: string;
  deadlineAt: string | null;
  candidates: RouteCandidateInput[];
  freshnessBufferHours: number;
  highRiskThresholdHours: number;
  isAdvancedAi: boolean;
}

export interface RouteOptimizationAiOutput {
  selectedRouteIndex: number;
  remainingFreshnessHours: number;
  deliveryPriority: DeliveryPriority;
  qualityRiskLevel: QualityRiskLevel;
  ripenessAssessment: string;
  recommendedActions: string[];
  reasoning: string;
  analysisSource: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum dikonfigurasi pada server. Silakan atur secret melalui panel Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function analyzeRouteAndFreshness(
  input: RouteOptimizationAiInput,
): Promise<RouteOptimizationAiOutput> {
  const ai = getGeminiClient();

  const harvestMs = new Date(input.harvestedAt).getTime();
  const departMs = new Date(input.departureAt).getTime();
  const hoursSinceHarvestAtDeparture = Number.isNaN(harvestMs) || Number.isNaN(departMs)
    ? 0
    : Math.max(0, Number(((departMs - harvestMs) / 36e5).toFixed(1)));

  const candidateSummary = input.candidates
    .map(
      (c, i) =>
        `${i}. "${c.label}" — Jarak: ${c.distanceKm.toFixed(1)} km, Estimasi Waktu: ${c.durationMinutes} menit (${(c.durationMinutes / 60).toFixed(1)} jam)${c.summaryNotes ? `, Catatan: ${c.summaryNotes}` : ''}`,
    )
    .join('\n');

  const prompt = `Analisis optimasi rute distribusi produk hortikultura berikut ini dalam Bahasa Indonesia.

Data Produk:
- Produk: ${input.productName} (${input.commodityType})
- Jumlah: ${input.quantity} ${input.unit}
- Waktu panen: ${input.harvestedAt}
- Waktu keberangkatan: ${input.departureAt} (sekitar ${hoursSinceHarvestAtDeparture} jam setelah panen)
- Tenggat pengiriman: ${input.deadlineAt || 'Tidak ditentukan'}
- Tingkat kematangan: ${input.ripenessLevel}
- Kondisi fisik: ${input.physicalCondition}
- Suhu penyimpanan: ${input.storageTempC !== null ? `${input.storageTempC} °C` : 'Tidak tersedia (asumsi suhu ruang tropis)'}
- Estimasi masa kesegaran awal dari panen: ${input.estimatedShelfLifeHours} jam

Data Rute Kandidat (dari Google Routes API):
- Asal: ${input.originAddress}
- Titik singgah: ${input.waypoints.length > 0 ? input.waypoints.join(' -> ') : 'Langsung tanpa titik singgah'}
- Tujuan akhir: ${input.destinationAddress}
${candidateSummary}

Aturan Analisis:
- Buffer kesegaran aman sistem: ${input.freshnessBufferHours} jam.
- Ambang risiko tinggi: sisa masa kesegaran <= ${input.highRiskThresholdHours} jam.
- JANGAN selalu memilih jarak terpendek; pilih rute dengan keseimbangan waktu tempuh, risiko penurunan kualitas, dan kesesuaian terhadap tenggat serta masa kesegaran.
- Hitung remainingFreshnessHours secara realistis: estimasi masa kesegaran awal dikurangi usia pascapanen saat berangkat, dikurangi durasi perjalanan, dengan penyesuaian kondisi fisik, kematangan, dan suhu penyimpanan (suhu dingin memperpanjang; suhu ruang/memar/terlalu matang mempercepat penurunan).
- JANGAN PERNAH mengklaim dapat menjamin buah tetap segar. Gunakan bahasa estimasi dan rekomendasi operasional.
- Tingkat detail analisis: ${input.isAdvancedAi ? 'Lanjutan (Business/Enterprise: sertakan poin penanganan dingin dan urutan prioritas detail)' : 'Dasar (Free: ringkas dan praktis)'}.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'Anda adalah analis logistik rantai dingin dan kualitas pascapanen hortikultura Indonesia untuk RantaiSegar AI. Keluarkan hanya JSON valid sesuai skema tanpa teks tambahan di luar JSON.',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          selectedRouteIndex: {
            type: 'integer',
            description: 'Indeks rute terpilih dari daftar kandidat (0-based).',
          },
          remainingFreshnessHours: {
            type: 'number',
            description: 'Perkiraan sisa masa kesegaran dalam jam saat tiba di tujuan.',
          },
          deliveryPriority: {
            type: 'string',
            enum: ['Rendah', 'Sedang', 'Tinggi', 'Kritis'],
          },
          qualityRiskLevel: {
            type: 'string',
            enum: ['Rendah', 'Sedang', 'Tinggi'],
          },
          ripenessAssessment: {
            type: 'string',
            description: 'Ringkasan analisis kematangan dan pengaruh suhu penyimpanan (1-2 kalimat).',
          },
          recommendedActions: {
            type: 'array',
            items: { type: 'string' },
            description: '2-4 langkah praktis untuk menjaga kualitas selama perjalanan.',
          },
          reasoning: {
            type: 'string',
            description: 'Alasan teknis pemilihan rute berdasarkan waktu tempuh vs masa kesegaran (2-4 kalimat).',
          },
        },
        required: [
          'selectedRouteIndex',
          'remainingFreshnessHours',
          'deliveryPriority',
          'qualityRiskLevel',
          'ripenessAssessment',
          'recommendedActions',
          'reasoning',
        ],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Respons analisis AI kosong. Silakan coba kembali.');
  }

  const parsed = JSON.parse(text) as {
    selectedRouteIndex: number;
    remainingFreshnessHours: number;
    deliveryPriority: DeliveryPriority;
    qualityRiskLevel: QualityRiskLevel;
    ripenessAssessment: string;
    recommendedActions: string[];
    reasoning: string;
  };

  const safeIndex =
    typeof parsed.selectedRouteIndex === 'number' &&
    parsed.selectedRouteIndex >= 0 &&
    parsed.selectedRouteIndex < input.candidates.length
      ? parsed.selectedRouteIndex
      : 0;

  return {
    selectedRouteIndex: safeIndex,
    remainingFreshnessHours: Math.max(0, Number(parsed.remainingFreshnessHours.toFixed(1))),
    deliveryPriority: parsed.deliveryPriority,
    qualityRiskLevel: parsed.qualityRiskLevel,
    ripenessAssessment: parsed.ripenessAssessment,
    recommendedActions: Array.isArray(parsed.recommendedActions)
      ? parsed.recommendedActions.slice(0, 5)
      : [],
    reasoning: parsed.reasoning,
    analysisSource: 'Gemini AI (Estimasi)',
  };
}
