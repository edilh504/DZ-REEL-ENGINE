import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_ICON_THEMES = [
  'spark',
  'growth',
  'clock',
  'target',
  'heart',
  'shield',
  'bolt',
  'compass',
  'layers',
  'award',
  'message',
  'leaf',
  'flame',
  'star',
  'briefcase',
  'camera',
  'music',
  'coffee',
  'home',
  'globe',
] as const;

type IconTheme = (typeof ALLOWED_ICON_THEMES)[number];

interface GeneratedReelScript {
  title: string;
  hook: string;
  idea: string;
  detail: string;
  cta: string;
  keywords: string[];
  iconTheme: IconTheme;
  adScript: {
    hook: string;
    voiceOver: string;
    body: string;
    cta: string;
    onScreenText: string[];
    visualDirection: string;
  };
}

interface GenerateRequestBody {
  businessName?: unknown;
  topic?: unknown;
  customHook?: unknown;
  durationSec?: unknown;
  count?: unknown;
  previousHooks?: unknown;
  avoidTitles?: unknown;
  previousCtas?: unknown;
  isRegenerate?: unknown;
}

const AGENCY_DEFAULT_PILLARS = [
  'Fotografía de bodas (momentos reales, luz natural, dirección sin poses rígidas y respaldo de archivos)',
  'Retratos profesionales y personales (iluminación favorable, encuadre limpio, expresión natural y vestuario)',
  'Fotografía de 15 años / quinceañeras (planeación de locación, horario de luz suave y variedad de encuadres)',
  'Fotografía deportiva y de acción (velocidad de obturación rápida, anticipación de jugada y ráfaga enfocada)',
  'Edición de video para redes sociales (gancho visual inicial, cortes ágiles al ritmo y subtítulos legibles sin audio)',
  'Video comercial y para negocios (guion claro, audio limpio, encuadres estables y mensaje directo al cliente)',
  'Marketing digital estratégico (propuesta clara, público definido, pruebas reales de trabajo y seguimiento constante)',
  'Manejo de redes sociales (calendario constante, identidad visual coherente, respuesta oportuna y análisis real)',
];

const NARRATIVE_ANGLES = [
  'Error común que arruina el resultado y solución concreta',
  'Detalle técnico real que explica por qué funciona',
  'Preparación práctica que mejora el día de la sesión o grabación',
  'Mito frecuente frente a la realidad comprobable del oficio',
  'Qué debe revisar un cliente antes de elegir o publicar',
  'Cómo se cuida la naturalidad y claridad en el resultado final',
];

function extractServicePillars(topic: string): string[] {
  const cleaned = topic.trim();
  if (!cleaned) return AGENCY_DEFAULT_PILLARS;
  const parts = cleaned
    .split(/[,;/\n]+/)
    .map((p) => p.replace(/^[-•*\s]+/, '').trim())
    .filter((p) => p.length >= 4);

  if (parts.length >= 3) {
    // Expand generic keywords subtly while keeping user phrasing exact
    return parts;
  }

  const lower = cleaned.toLowerCase();
  if (
    lower.includes('boda') ||
    lower.includes('voda') ||
    lower.includes('retrato') ||
    lower.includes('15') ||
    lower.includes('quince') ||
    lower.includes('deport') ||
    lower.includes('video') ||
    lower.includes('marketing') ||
    lower.includes('redes')
  ) {
    return AGENCY_DEFAULT_PILLARS;
  }

  return parts.length > 0 ? parts : AGENCY_DEFAULT_PILLARS;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Module-scope client strictly for Gemini 3.8 TTS on v1beta
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const VOICE_PRESET_MAP: Record<string, { voice: string; style: string }> = {
  documental: {
    voice: 'Charon',
    style:
      'Narrador masculino grave, cálido y fluido de documental moderno estilo Netflix en español neutro. Habla de corrido con ritmo ágil, natural y envolvente, enlazando las frases suavemente con pausas muy breves y orgánicas donde va punto o signo de pregunta. Dicción impecable, tono cercano y cinematográfico.',
  },
  cinematica_f: {
    voice: 'Kore',
    style:
      'Narradora femenina profunda, suave y fluida de documental cinematográfico estilo Netflix en español neutro. Habla con continuidad natural, ritmo ágil y elegante, sin pausas forzadas ni robóticas. Dicción cristalina y calidez íntima.',
  },
  cronista: {
    voice: 'Fenrir',
    style:
      'Voz masculina firme, resonante y fluida de narrador de tráiler documental en español neutro. Ritmo dinámico y continuo, pronunciación muy nítida, energía controlada y transiciones limpias entre frases.',
  },
};

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

function sanitizeStringList(value: unknown, maxItems: number, maxItemLen: number): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (out.length >= maxItems) break;
    const cleaned = sanitizeText(item, maxItemLen);
    if (cleaned) out.push(cleaned);
  }
  return out;
}

function normalizeIconTheme(value: unknown): IconTheme {
  if (typeof value === 'string' && (ALLOWED_ICON_THEMES as readonly string[]).includes(value)) {
    return value as IconTheme;
  }
  return 'spark';
}

function mapApiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message: 'La clave de Gemini no es válida o no tiene permisos. Revísala en Configuración > Secretos.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Se alcanzó el límite temporal de solicitudes de Gemini. Espera unos segundos e inténtalo de nuevo.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 502,
      message: 'El modelo de Gemini no está disponible en este momento. Inténtalo de nuevo más tarde.',
    };
  }
  if (lower.includes('timeout') || lower.includes('network') || lower.includes('fetch failed')) {
    return {
      status: 504,
      message: 'No se pudo conectar con Gemini por un problema de red. Verifica tu conexión e inténtalo otra vez.',
    };
  }
  return {
    status: 500,
    message: 'No se pudieron generar los guiones en este momento. Inténtalo de nuevo.',
  };
}

function isRetryableError(error: unknown): boolean {
  const raw = error instanceof Error ? error.message.toLowerCase() : '';
  return (
    raw.includes('429') ||
    raw.includes('503') ||
    raw.includes('502') ||
    raw.includes('500') ||
    raw.includes('unavailable') ||
    raw.includes('resource_exhausted') ||
    raw.includes('overloaded')
  );
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  let lastError: unknown;
  while (attempt <= maxRetries) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isRetryableError(err)) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      attempt += 1;
    }
  }
  throw lastError;
}

function extractScripts(
  rawJson: string,
  expectedCount: number,
  customHook: string,
): GeneratedReelScript[] {
  const cleaned = rawJson.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  const items = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.reels) ? parsed.reels : [];
  const results: GeneratedReelScript[] = [];

  for (const item of items) {
    if (results.length >= expectedCount) break;
    const title = sanitizeText(item?.title, 55);
    const rawHook = sanitizeText(item?.hook, 90);
    // If user provided an explicit hook, ensure Reel #1 preserves it faithfully
    const hook = results.length === 0 && customHook ? customHook : rawHook;
    const idea = sanitizeText(item?.idea, 120);
    const detail = sanitizeText(item?.detail, 120);
    const cta = sanitizeText(item?.cta, 80);
    const keywords = sanitizeStringList(item?.keywords, 3, 24);
    if (!hook || !idea || !cta) continue;

    const cleanDetail = detail || idea;
    const voiceOver =
      sanitizeText(item?.voiceOver, 420) ||
      [hook, idea, cleanDetail !== idea ? cleanDetail : '', cta]
        .filter(Boolean)
        .map((s) => (/[.!?…]$/.test(s) ? s : `${s}.`))
        .join(' ');
    const body =
      sanitizeText(item?.body, 380) ||
      (cleanDetail !== idea ? `${idea}. ${cleanDetail}.` : idea);
    const rawOnScreen = sanitizeStringList(item?.onScreenText, 6, 95);
    const onScreenText =
      rawOnScreen.length >= 3
        ? rawOnScreen
        : [hook, idea, ...(cleanDetail !== idea ? [cleanDetail] : []), cta];
    const visualDirection =
      sanitizeText(item?.visualDirection, 420) ||
      'Abre con una toma cercana de impacto en movimiento, continúa con planos reales bien iluminados mostrando el proceso y cierra con tu marca y el llamado a la acción limpio en pantalla.';

    results.push({
      title: title || hook.split(' ').slice(0, 4).join(' '),
      hook,
      idea,
      detail: cleanDetail,
      cta,
      keywords: keywords.length === 3 ? keywords : ['Paso claro', 'Punto clave', 'Resultado'],
      iconTheme: normalizeIconTheme(item?.iconTheme),
      adScript: {
        hook,
        voiceOver,
        body,
        cta,
        onScreenText,
        visualDirection,
      },
    });
  }

  return results;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/generate-reels', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Falta configurar GEMINI_API_KEY en Configuración > Secretos para generar guiones.',
      });
      return;
    }

    const body = (req.body ?? {}) as GenerateRequestBody;
    const businessName = sanitizeText(body.businessName, 80);
    const topic = sanitizeText(body.topic, 300);
    const customHook = sanitizeText(body.customHook, 90);
    const rawDuration = Number(body.durationSec);
    const durationSec = Number.isFinite(rawDuration)
      ? Math.min(30, Math.max(10, Math.round(rawDuration)))
      : 15;
    const rawCount = Number(body.count);
    const count = Number.isFinite(rawCount) ? Math.min(10, Math.max(1, Math.round(rawCount))) : 5;
    const previousHooks = sanitizeStringList(body.previousHooks, 40, 120);
    const avoidTitles = sanitizeStringList(body.avoidTitles, 40, 80);
    const previousCtas = sanitizeStringList(body.previousCtas, 30, 80);
    const isRegenerate = Boolean(body.isRegenerate);

    if (!businessName || (!topic && !customHook)) {
      res.status(400).json({
        error: 'Escribe el nombre del negocio y el tema o gancho antes de generar.',
      });
      return;
    }

    const pillars = extractServicePillars(topic);
    const rotationOffset = (previousHooks.length + avoidTitles.length) % Math.max(1, pillars.length);
    const slotAssignments: string[] = [];
    for (let i = 0; i < count; i++) {
      const pillar = pillars[(rotationOffset + i) % pillars.length];
      const angle = NARRATIVE_ANGLES[(rotationOffset + i) % NARRATIVE_ANGLES.length];
      if (i === 0 && customHook && !isRegenerate) {
        slotAssignments.push(
          `- Reel ${i + 1}: USA EXACTAMENTE este gancho: "${customHook}". Enfoque: ${angle}.`,
        );
      } else {
        slotAssignments.push(
          `- Reel ${i + 1}: Tema obligatorio "${pillar}". Enfoque narrativo: ${angle}.`,
        );
      }
    }

    const systemInstruction = [
      `Eres un director creativo y estratega senior de contenido para "${businessName}" que produce Reels verticales de ${durationSec} segundos con voz documental en español.`,
      'Tu prioridad absoluta es que CADA REEL tenga un DIÁLOGO 100% DIFERENTE, con información REAL, CREÍBLE Y VERIFICABLE de la práctica profesional (sin humo, sin mitos y sin repetir frases ni cierres).',
      'REGLAS ESTRICTAS:',
      '1. Idioma: español neutro natural, directo, claro y creíble.',
      '2. VERACIDAD Y CREDIBILIDAD:',
      '   - Basa cada explicación en principios reales y comprobables de fotografía, edición de video y marketing digital (por ejemplo: luz natural difusa u hora dorada, velocidad de obturación rápida para congelar movimiento deportivo, respaldo de archivos en eventos, dirección natural en retratos, audio claro y cortes con ritmo en video, subtítulos legibles para lectura sin sonido, constancia editorial y coherencia visual en redes).',
      '   - PROHIBIDO inventar cifras, estadísticas, porcentajes, precios, años, rankings, promesas exageradas ("resultados garantizados", "hazte viral") o cantidades numéricas.',
      '3. DIVERSIDAD TOTAL ENTRE REELS (PROHIBIDO repetir estructura, palabras de arranque o mismo diálogo):',
      '   - Cada reel debe tratar su tema asignado distinto, con un tono, vocabulario, gancho y cierre totalmente diferentes a los demás de la tanda.',
      '   - NUNCA repitas cierres genéricos idénticos como "Guarda este reel" o "Síguenos para más" en varios reels: adapta cada CTA al servicio específico de ese reel (por ejemplo: "Agenda tu sesión de retrato", "Pregunta por tu fecha de boda", "Pide ejemplos de edición", "Escríbenos para revisar tus redes", etc.).',
      '   - Varía también el inicio del gancho (no empieces todos con "¿Sabías que...?" ni todos con "¿Por qué...?").',
      '4. Brevedad con sustancia real para pantalla y además GUION PUBLICITARIO COMPLETO:',
      '   - title: ángulo concreto y distinto (3 a 5 palabras, sin punto final).',
      '   - hook (escena 1 / primeros 3 seg): máximo 8 palabras, pregunta o afirmación directa basada en el tema asignado.',
      '   - idea (escena 2): máximo 11 palabras. Explica una causa o principio REAL y concreto (cero frases vacías).',
      '   - detail (escena 3): máximo 12 palabras. Da una acción práctica o dato técnico verificable que complemente la idea.',
      '   - keywords (cajas visuales): exactamente 3 puntos concretos de 1 a 2 palabras cada uno propios de ese servicio (nada de palabras vagas como "Calidad" o "Profesional").',
      '   - cta (escena final): máximo 6 palabras, ÚNICO para ese reel y coherente con el servicio explicado.',
      `   - voiceOver: narración completa en voz en off (${durationSec >= 24 ? '4 a 5 oraciones ricas y fluidas' : '2 a 4 oraciones fluidas'}, natural y persuasiva, alineada exactamente al hook, desarrollo y cierre).`,
      '   - body: desarrollo comercial/educativo (2 a 3 oraciones claras que explican, conectan con el cliente y venden sin sonar agresivo).',
      '   - onScreenText: lista de 4 a 5 frases cortas exactas que van saliendo en pantalla en orden durante el reel.',
      '   - visualDirection: indicaciones concretas de qué grabar o mostrar (tipo de planos, iluminación, ritmo de edición, encuadre y cierre visual para ese servicio específico).',
      '5. Sin emojis, sin hashtags, sin comillas y sin prefijos como "Gancho:" o "Idea:".',
      '6. Elige el iconTheme que mejor represente cada servicio (camera para fotos/video, target/growth para marketing, briefcase para negocios, etc.).',
      `7. Devuelve exactamente ${count} ${count === 1 ? 'reel distinto' : 'reels distintos'} en JSON válido.`,
    ].join('\n');

    const avoidanceBlock =
      previousHooks.length > 0 || avoidTitles.length > 0 || previousCtas.length > 0
        ? [
            '\nNO REPITAS ni parafrasees estos temas, ganchos ni cierres anteriores:',
            ...avoidTitles.map((t) => `- Tema previo: ${t}`),
            ...previousHooks.filter((h) => h !== customHook).map((h) => `- Gancho previo: ${h}`),
            ...previousCtas.slice(0, 15).map((c) => `- Cierre previo: ${c}`),
          ].join('\n')
        : '';

    const userPrompt = [
      `Negocio: "${businessName}"`,
      topic ? `Servicios y rubro: "${topic}"` : '',
      `Duración objetivo de cada reel: ${durationSec} segundos.`,
      '\nASIGNACIÓN OBLIGATORIA POR REEL (cada uno debe hablar de algo distinto con un diálogo propio):',
      ...slotAssignments,
      isRegenerate
        ? '\nGenera 1 nueva propuesta completamente distinta, con hechos reales, guion publicitario de 6 partes completo y un cierre original.'
        : '\nGenera todos los guiones publicitarios de 6 partes asegurando cero repeticiones de diálogo, gancho, palabras clave o cierre entre ellos.',
      avoidanceBlock,
    ]
      .filter(Boolean)
      .join('\n');

    const schema = {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Enfoque corto y específico (3 a 5 palabras, sin punto final).',
          },
          hook: {
            type: 'string',
            description: '1. Hook / gancho inicial para los primeros 3 segundos (máximo 8 palabras).',
          },
          idea: {
            type: 'string',
            description: 'Explicación concreta y corta del gancho (máximo 11 palabras, sin relleno).',
          },
          detail: {
            type: 'string',
            description: 'Detalle práctico adicional o causa concreta (máximo 12 palabras, sin cifras inventadas).',
          },
          keywords: {
            type: 'array',
            items: { type: 'string' },
            description: 'Exactamente 3 puntos concretos de 1 a 2 palabras cada uno.',
          },
          cta: {
            type: 'string',
            description: '4. Call to Action breve y único (máximo 6 palabras).',
          },
          voiceOver: {
            type: 'string',
            description: '2. Voice Over completo y fluido para narrar el reel (sin cifras inventadas).',
          },
          body: {
            type: 'string',
            description: '3. Body / desarrollo claro que explica, conecta y vende de forma creíble.',
          },
          onScreenText: {
            type: 'array',
            items: { type: 'string' },
            description: '5. Lista de 4 a 5 frases cortas exactas para mostrar en pantalla en orden.',
          },
          visualDirection: {
            type: 'string',
            description: '6. Dirección visual concreta de qué grabar o mostrar en cámara y edición.',
          },
          iconTheme: {
            type: 'string',
            enum: [...ALLOWED_ICON_THEMES],
            description: 'Tema del icono vectorial más apropiado.',
          },
        },
        required: [
          'title',
          'hook',
          'idea',
          'detail',
          'keywords',
          'cta',
          'voiceOver',
          'body',
          'onScreenText',
          'visualDirection',
          'iconTheme',
        ],
      },
    };

    try {
      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: userPrompt,
          system_instruction: systemInstruction,
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        }),
      );

      const outputText = interaction.output_text?.trim() ?? '';
      if (!outputText) {
        res.status(502).json({
          error: 'Gemini devolvió una respuesta vacía. Intenta generar nuevamente.',
        });
        return;
      }

      const scripts = extractScripts(outputText, count, isRegenerate ? '' : customHook);
      if (scripts.length === 0) {
        res.status(502).json({
          error: 'No se pudo interpretar el formato de los guiones generados. Inténtalo de nuevo.',
        });
        return;
      }

      res.json({ reels: scripts });
    } catch (error) {
      console.error('[generate-reels] Error:', error);
      const mapped = mapApiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/generate-voice', async (req, res) => {
    if (!process.env.GEMINI_API_KEY?.trim()) {
      res.status(503).json({
        error: 'Falta configurar GEMINI_API_KEY en Configuración > Secretos para generar voz.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const hook = sanitizeText(body.hook, 120);
    const idea = sanitizeText(body.idea, 160);
    const detail = sanitizeText(body.detail, 160);
    const cta = sanitizeText(body.cta, 100);
    const presetKey = typeof body.voicePreset === 'string' ? body.voicePreset : 'documental';
    const durationRaw = Number(body.durationSec);
    const durationSec = Number.isFinite(durationRaw) ? Math.min(30, Math.max(10, durationRaw)) : 15;
    const includeDetail = durationSec >= 13.5 && detail.length > 0 && detail !== idea;

    const ensurePunct = (s: string) => {
      const clean = s.replace(/\s+/g, ' ').trim();
      if (!clean) return '';
      return /[.!?…]$/.test(clean) ? clean : `${clean}.`;
    };

    const customNarration = sanitizeText(body.customNarration, 520);
    const segments: Array<{ key: 'hook' | 'idea' | 'detail' | 'cta'; text: string }> = [];
    if (hook) segments.push({ key: 'hook', text: ensurePunct(hook) });
    if (idea) segments.push({ key: 'idea', text: ensurePunct(idea) });
    if (includeDetail) segments.push({ key: 'detail', text: ensurePunct(detail) });
    if (cta) segments.push({ key: 'cta', text: ensurePunct(cta) });

    if (segments.length === 0 && !customNarration) {
      res.status(400).json({ error: 'No hay texto suficiente para generar la narración.' });
      return;
    }

    // Use user's exact Voice Over if provided; otherwise stitch the reel scenes fluently
    const narrationText = customNarration
      ? ensurePunct(customNarration)
      : segments.map((s) => s.text).join(' ');
    const preset = VOICE_PRESET_MAP[presetKey] ?? VOICE_PRESET_MAP.documental;
    const wordCount = narrationText.split(/\s+/).filter(Boolean).length;
    // Natural crisp Spanish Reels pace (~3.0 words/second), NEVER stretching short scripts across 20-30s!
    const idealSpeechSec = Math.max(4, Math.min(durationSec - 1.2, wordCount / 3.05));

    const generateTtsWithFallback = async () => {
      const stylePrompt = `${preset.style} Ritmo ágil, enérgico y moderno de Reels (aproximadamente ${Math.round(idealSpeechSec)} segundos en total). Habla con fluidez natural, sin arrastrar sílabas ni hacer pausas largas entre frases. Lee exactamente el texto en orden, sin agregar ni omitir palabras.`;
      const attempts: Array<{ model: string; speechConfig: Array<{ voice: string; language?: string }> }> = [
        { model: 'gemini-3.8-flash-lite-tts', speechConfig: [{ language: 'es-US', voice: preset.voice }] },
        { model: 'gemini-3.8-flash-lite-tts', speechConfig: [{ voice: preset.voice }] },
        { model: 'gemini-3.8-flash-tts', speechConfig: [{ language: 'es-US', voice: preset.voice }] },
        { model: 'gemini-3.8-flash-tts', speechConfig: [{ voice: preset.voice }] },
      ];
      let lastErr: unknown;
      for (const att of attempts) {
        try {
          const interaction = await callWithRetry(
            () =>
              audioAi.interactions.create({
                model: att.model,
                input: [
                  {
                    type: 'text',
                    text: narrationText,
                    annotations: [
                      {
                        type: 'speech_metadata',
                        style: stylePrompt,
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: {
                  speech_config: att.speechConfig,
                },
                store: false,
              }),
            1,
          );
          if (interaction.output_audio?.data) {
            return interaction.output_audio;
          }
        } catch (err) {
          lastErr = err;
          console.warn(`[generate-voice] Intento ${att.model} falló:`, err instanceof Error ? err.message : err);
        }
      }
      throw lastErr || new Error('No se recibió audio de voz.');
    };

    try {
      const audio = await generateTtsWithFallback();
      if (!audio?.data) {
        res.status(502).json({
          error: 'No se recibió el audio de narración. Inténtalo de nuevo.',
        });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        narrationText,
        segments,
      });
    } catch (error) {
      console.error('[generate-voice] Error:', error);
      const mapped = mapApiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/analyze-reference', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Falta configurar GEMINI_API_KEY en Configuración > Secretos para analizar tu referencia.',
      });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl : '';
    const match = rawDataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
    if (!match) {
      res.status(400).json({ error: 'Sube una imagen válida (PNG, JPG o WebP) como referencia visual.' });
      return;
    }
    const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64Data = match[2];

    const styleSchema = {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nombre breve en español del estilo detectado (2 a 3 palabras).' },
        bgA: { type: 'string', description: 'Color hexadecimal #RRGGBB principal del fondo.' },
        bgB: { type: 'string', description: 'Color hexadecimal #RRGGBB secundario del degradado de fondo.' },
        primary: { type: 'string', description: 'Color hexadecimal #RRGGBB dominante de acento.' },
        secondary: { type: 'string', description: 'Color hexadecimal #RRGGBB de contraste/secundario.' },
        accent: { type: 'string', description: 'Color hexadecimal #RRGGBB brillante para etiquetas/destellos.' },
        text: { type: 'string', description: 'Color hexadecimal #RRGGBB de alto contraste para titulares.' },
        muted: { type: 'string', description: 'Color hexadecimal #RRGGBB suave para texto secundario.' },
        isDark: { type: 'boolean', description: 'true si el fondo general de la referencia es oscuro.' },
        layout: { type: 'string', enum: ['poster', 'split', 'kinetic', 'gallery'] },
        texture: { type: 'string', enum: ['grid', 'dots', 'stripes', 'none'] },
        typography: { type: 'string', enum: ['sans_bold', 'serif_mix', 'mono_tech'] },
        transition: { type: 'string', enum: ['zoom', 'whip', 'iris', 'flash'] },
        cardRadius: { type: 'integer', description: 'Radio de bordes de tarjetas entre 0 y 40.' },
        summary: { type: 'string', description: 'Breve descripción de 1 línea en español del estilo extraído.' },
      },
      required: [
        'name', 'bgA', 'bgB', 'primary', 'secondary', 'accent', 'text', 'muted',
        'isDark', 'layout', 'texture', 'typography', 'transition', 'cardRadius', 'summary',
      ],
    };

    try {
      const interaction = await callWithRetry(() =>
        ai.interactions.create({
          model: 'gemini-helium',
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: base64Data,
            },
            {
              type: 'text',
              text: 'Analiza esta imagen de referencia visual para Reels de motion graphics y extrae su paleta exacta de colores hexadecimales, si es oscura o clara, su estilo de composición (poster, split, kinetic o gallery), textura de fondo (grid, dots, stripes o none), personalidad tipográfica (sans_bold, serif_mix o mono_tech), transición ideal (zoom, whip, iris o flash) y radio de esquinas. Asegúrate de que el color "text" tenga alto contraste legible sobre "bgA". Responde en español.',
            },
          ],
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: styleSchema,
          },
          store: false,
        }),
      );

      const raw = interaction.output_text?.trim() ?? '';
      if (!raw) {
        res.status(502).json({ error: 'No se pudo leer el estilo de la imagen.' });
        return;
      }
      const parsed = JSON.parse(raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim());
      res.json({ style: parsed });
    } catch (error) {
      console.error('[analyze-reference] Error:', error);
      const mapped = mapApiError(error);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build no encontrado. Ejecuta npm run build.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DZ Reels Engine listo en http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
