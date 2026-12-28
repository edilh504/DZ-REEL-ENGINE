import React, { useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  Eye,
  Film,
  Sparkles,
} from 'lucide-react';
import {
  AdScript,
  REEL_STYLES,
  ReelItem,
  ReelStyleId,
  formatAdScriptForCopy,
  getStyleMeta,
  resolveAdScript,
} from '../types';

export interface CustomScriptPayload {
  title: string;
  styleId: ReelStyleId;
  generateVoice: boolean;
  adScript: AdScript;
}

interface ScriptsViewProps {
  reels: ReelItem[];
  highlightedReelId: string | null;
  defaultStyleId: ReelStyleId;
  defaultEnableVoice: boolean;
  onCreateFromScript: (payload: CustomScriptPayload) => void;
  onOpenInStudio: (reelId: string) => void;
}

interface ParsedFields {
  title: string;
  hook: string;
  voiceOver: string;
  body: string;
  cta: string;
  onScreenTextRaw: string;
  visualDirection: string;
}

const EMPTY_FIELDS: ParsedFields = {
  title: '',
  hook: '',
  voiceOver: '',
  body: '',
  cta: '',
  onScreenTextRaw: '',
  visualDirection: '',
};

const PASTE_PLACEHOLDER = `Ejemplo de cómo puedes pegar tu guion:

1. Hook (Gancho): ¿Tus fotos de boda se ven rígidas y sin emoción?
2. Voice Over (Voz en off): Una boda pasa una sola vez. Con luz natural y dirección real, tus recuerdos se sienten auténticos sin poses forzadas. Escríbenos para revisar tu fecha.
3. Body (Desarrollo): Trabajamos cada etapa con luz natural y guía sencilla para que disfrutes tu día mientras capturamos momentos reales.
4. CTA (Call to Action): Escríbenos por DM y aparta tu fecha.
5. Texto en pantalla:
- Fotos naturales
- Luz real
- Sin poses rígidas
6. Dirección visual: Tomas reales de pareja caminando, detalle del anillo, sonrisa espontánea y cierre con logo.`;

/**
 * Parses a pasted Spanish/English advertising script containing numbered/named sections
 * (Hook, Voice Over, Body, CTA, Texto en pantalla, Dirección visual).
 */
function parsePastedAdScript(raw: string): { fields: ParsedFields; matchedCount: number } {
  const text = raw.replace(/\r\n/g, '\n').trim();
  if (!text) return { fields: { ...EMPTY_FIELDS }, matchedCount: 0 };

  type FieldKey = keyof Omit<ParsedFields, 'title'>;
  const headerRules: Array<{ key: FieldKey; regex: RegExp }> = [
    { key: 'hook', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:hook|gancho)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
    { key: 'voiceOver', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:voice\s*over|voz\s+en\s+off|locuci[oó]n|narraci[oó]n)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
    { key: 'body', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:body|desarrollo|cuerpo|idea)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
    { key: 'cta', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:cta|call\s+to\s+action|llamado\s+a\s+la\s+acci[oó]n|cierre)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
    { key: 'onScreenTextRaw', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:texto\s+en\s+pantalla|textos\s+en\s+pantalla|on[\s-]*screen\s*text|pantalla)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
    { key: 'visualDirection', regex: /^\s*(?:\d+[.)]\s*)?(?:\*\*)?(?:direcci[oó]n\s+visual|visual\s+direction|indicaciones\s+visuales|visuales)(?:\s*\([^)]*\))?(?:\*\*)?\s*[:\-–—]\s*(.*)$/i },
  ];

  const buckets: Record<FieldKey, string[]> = {
    hook: [],
    voiceOver: [],
    body: [],
    cta: [],
    onScreenTextRaw: [],
    visualDirection: [],
  };

  let activeKey: FieldKey | null = null;
  let matchedCount = 0;
  const matchedSet = new Set<FieldKey>();
  const lines = text.split('\n');

  for (const line of lines) {
    let matchedHeader = false;
    for (const rule of headerRules) {
      const m = line.match(rule.regex);
      if (m) {
        activeKey = rule.key;
        if (!matchedSet.has(rule.key)) {
          matchedSet.add(rule.key);
          matchedCount++;
        }
        const trailing = (m[1] ?? '').replace(/^\*\*\s*/, '').trim();
        if (trailing) buckets[rule.key].push(trailing);
        matchedHeader = true;
        break;
      }
    }
    if (!matchedHeader && activeKey && line.trim().length > 0) {
      buckets[activeKey].push(line.trim());
    }
  }

  // Fallback when user pastes raw text without explicit headers
  if (matchedCount === 0) {
    const paragraphs = text
      .split(/\n{2,}/)
      .map((p) => p.replace(/\n+/g, ' ').trim())
      .filter(Boolean);
    const sentences =
      paragraphs.length >= 2
        ? paragraphs
        : text
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean);
    const hook = sentences[0] ?? text.slice(0, 90);
    const cta = sentences.length >= 3 ? sentences[sentences.length - 1] : 'Escríbenos para más información.';
    const body =
      sentences.length >= 3
        ? sentences.slice(1, -1).join(' ')
        : sentences[1] ?? hook;
    return {
      fields: {
        title: '',
        hook,
        voiceOver: text,
        body,
        cta,
        onScreenTextRaw: '',
        visualDirection: '',
      },
      matchedCount: 1,
    };
  }

  const cleanList = (arr: string[]) =>
    arr
      .map((s) => s.replace(/^[-•*\d.)]+\s*/, '').trim())
      .filter(Boolean)
      .join('\n');

  return {
    fields: {
      title: '',
      hook: buckets.hook.join(' ').trim(),
      voiceOver: buckets.voiceOver.join(' ').trim(),
      body: buckets.body.join(' ').trim(),
      cta: buckets.cta.join(' ').trim(),
      onScreenTextRaw: cleanList(buckets.onScreenTextRaw),
      visualDirection: buckets.visualDirection.join(' ').trim(),
    },
    matchedCount,
  };
}

interface SectionSpec {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  content: string;
  copyText: string;
  isList?: boolean;
  listItems?: string[];
}

export const ScriptsView: React.FC<ScriptsViewProps> = ({
  reels,
  highlightedReelId,
  defaultStyleId,
  defaultEnableVoice,
  onCreateFromScript,
  onOpenInStudio,
}) => {
  const [composerMode, setComposerMode] = useState<'paste' | 'fields'>('paste');
  const [rawScript, setRawScript] = useState('');
  const [fields, setFields] = useState<ParsedFields>(EMPTY_FIELDS);
  const [selectedStyle, setSelectedStyle] = useState<ReelStyleId>(defaultStyleId);
  const [generateVoice, setGenerateVoice] = useState<boolean>(defaultEnableVoice);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  };

  const handleDetectSections = () => {
    setFormError(null);
    const { fields: parsed, matchedCount } = parsePastedAdScript(rawScript);
    if (!rawScript.trim()) {
      setFormError('Primero pega tu guion en el recuadro.');
      return;
    }
    setFields(parsed);
    setComposerMode('fields');
    setParseFeedback(
      matchedCount >= 2
        ? `Se detectaron ${matchedCount} de las 6 partes. Revísalas y pulsa «Crear reel con mi guion».`
        : 'Texto separado en gancho, desarrollo y cierre. Puedes ajustar cada campo antes de crear el reel.',
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let data = fields;
    if (composerMode === 'paste') {
      if (!rawScript.trim()) {
        setFormError('Pega tu guion completo o cambia a «Llenar las 6 partes».');
        return;
      }
      data = parsePastedAdScript(rawScript).fields;
      setFields(data);
    }

    const hook = data.hook.trim();
    const body = data.body.trim();
    const cta = data.cta.trim();
    const voiceOver = data.voiceOver.trim();

    if (!hook && !voiceOver && !body) {
      setFormError('Incluye al menos el Hook (Gancho), Body o Voice Over para crear el reel.');
      return;
    }

    const finalHook = hook || voiceOver.split(/(?<=[.!?])\s+/)[0] || body.slice(0, 80);
    const finalBody = body || voiceOver || finalHook;
    const finalCta = cta || 'Escríbenos para más información.';
    const finalVoiceOver =
      voiceOver || [finalHook, finalBody, finalCta].filter(Boolean).join(' ');
    const screenLines = data.onScreenTextRaw
      .split('\n')
      .map((l) => l.replace(/^[-•*\d.)]+\s*/, '').trim())
      .filter(Boolean);

    const autoTitle =
      data.title.trim() ||
      finalHook
        .replace(/[¿?¡!.,;:]/g, '')
        .split(/\s+/)
        .slice(0, 4)
        .join(' ');

    onCreateFromScript({
      title: autoTitle || 'Reel con guion propio',
      styleId: selectedStyle,
      generateVoice,
      adScript: {
        hook: finalHook,
        voiceOver: finalVoiceOver,
        body: finalBody,
        cta: finalCta,
        onScreenText: screenLines,
        visualDirection: data.visualDirection.trim(),
      },
    });

    setParseFeedback(null);
    setRawScript('');
    setFields(EMPTY_FIELDS);
  };

  return (
    <section className="max-w-5xl mx-auto flex flex-col gap-6 pb-8">
      {/* PRIMARY: Paste your own script composer */}
      <form
        onSubmit={handleSubmit}
        className="bg-[#0F1319] border border-[#1E2530] rounded-xl p-5 flex flex-col gap-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-semibold text-slate-100 tracking-tight flex items-center gap-2">
              <ClipboardPaste className="w-5 h-5 text-[#FF5C35]" />
              <span>Pegar tu propio guion</span>
            </h1>
            <p className="text-xs text-slate-400 leading-relaxed max-w-2xl">
              Pega el guion publicitario que tú ya escribiste (Hook, Voice Over, Body, CTA, Texto en pantalla y Dirección visual) y el motor creará el reel respetando tus palabras exactas.
            </p>
          </div>

          <div className="inline-flex rounded-lg bg-[#090B0E] border border-[#232B38] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setComposerMode('paste')}
              className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                composerMode === 'paste'
                  ? 'bg-[#1D2431] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Pegar completo
            </button>
            <button
              type="button"
              onClick={() => setComposerMode('fields')}
              className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                composerMode === 'fields'
                  ? 'bg-[#1D2431] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              6 partes
            </button>
          </div>
        </div>

        {composerMode === 'paste' ? (
          <div className="flex flex-col gap-2.5">
            <textarea
              rows={9}
              value={rawScript}
              onChange={(e) => {
                setRawScript(e.target.value);
                if (formError) setFormError(null);
              }}
              placeholder={PASTE_PLACEHOLDER}
              className="w-full px-3.5 py-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs sm:text-sm text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] transition-colors leading-relaxed resize-y"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Puedes pegar con números (1. Hook:, 2. Voice Over:...) o en párrafos libres.
              </span>
              <button
                type="button"
                onClick={handleDetectSections}
                className="h-8 px-3 rounded-md bg-[#141923] border border-[#2A3342] hover:border-[#FF5C35] text-xs font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FF5C35]" />
                <span>Detectar las 6 partes</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {parseFeedback && (
              <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                {parseFeedback}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="script-title" className="text-xs font-medium text-slate-300">
                Título corto del reel (opcional)
              </label>
              <input
                id="script-title"
                type="text"
                maxLength={60}
                value={fields.title}
                onChange={(e) => setFields((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ej. Bodas naturales sin poses"
                className="h-9 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-hook" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">1.</span>
                  Hook (Gancho)
                </label>
                <textarea
                  id="s-hook"
                  rows={2}
                  value={fields.hook}
                  onChange={(e) => setFields((f) => ({ ...f, hook: e.target.value }))}
                  placeholder="Frase inicial para captar atención en los primeros 3 segundos."
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-vo" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">2.</span>
                  Voice Over (Voz en off)
                </label>
                <textarea
                  id="s-vo"
                  rows={2}
                  value={fields.voiceOver}
                  onChange={(e) => setFields((f) => ({ ...f, voiceOver: e.target.value }))}
                  placeholder="Narración exacta que leerá la voz documental."
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-body" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">3.</span>
                  Body (Desarrollo)
                </label>
                <textarea
                  id="s-body"
                  rows={3}
                  value={fields.body}
                  onChange={(e) => setFields((f) => ({ ...f, body: e.target.value }))}
                  placeholder="Contenido que explica, conecta o vende."
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-cta" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">4.</span>
                  CTA (Call to Action)
                </label>
                <textarea
                  id="s-cta"
                  rows={3}
                  value={fields.cta}
                  onChange={(e) => setFields((f) => ({ ...f, cta: e.target.value }))}
                  placeholder="Llamado a la acción para conseguir clientes."
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-screen" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">5.</span>
                  Texto en pantalla (una frase por línea)
                </label>
                <textarea
                  id="s-screen"
                  rows={3}
                  value={fields.onScreenTextRaw}
                  onChange={(e) => setFields((f) => ({ ...f, onScreenTextRaw: e.target.value }))}
                  placeholder={'Luz natural\nSin poses rígidas\nRecuerdos reales'}
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="s-visual" className="text-xs font-medium text-slate-200">
                  <span className="font-mono text-[#FF5C35] mr-1.5">6.</span>
                  Dirección visual (notas de qué mostrar)
                </label>
                <textarea
                  id="s-visual"
                  rows={3}
                  value={fields.visualDirection}
                  onChange={(e) => setFields((f) => ({ ...f, visualDirection: e.target.value }))}
                  placeholder="Indicaciones de qué grabar o mostrar en cada corte."
                  className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-[#FF5C35] resize-none"
                />
              </div>
            </div>
          </div>
        )}

        {formError && (
          <p className="text-xs text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2">
            {formError}
          </p>
        )}

        {/* Style + Voice + Submit footer */}
        <div className="pt-3 border-t border-[#1C222D] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-400">Estilo:</span>
              <select
                value={selectedStyle}
                onChange={(e) => setSelectedStyle(e.target.value as ReelStyleId)}
                className="h-9 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              >
                {REEL_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={generateVoice}
                onChange={(e) => setGenerateVoice(e.target.checked)}
                className="w-4 h-4 rounded accent-[#FF5C35] cursor-pointer"
              />
              <span>Generar voz documental con mi Voice Over</span>
            </label>
          </div>

          <button
            type="submit"
            className="h-10 px-5 rounded-lg bg-[#FF5C35] hover:bg-[#ff6d4a] text-[#0B0E14] text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Film className="w-4 h-4" />
            <span>Crear reel con mi guion</span>
          </button>
        </div>
      </form>

      {/* Saved/Queue Reel Scripts list */}
      {reels.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-semibold text-slate-200">
              Guiones activos en la cola ({reels.length})
            </h2>
            <span className="text-[11px] text-slate-500">
              Haz clic en «Copiar» si quieres reutilizar cualquiera.
            </span>
          </div>

          {reels.map((reel) => {
            const num = String(reel.index + 1).padStart(2, '0');
            const script = resolveAdScript(reel);
            const style = getStyleMeta(reel.styleId);
            const isHighlighted = reel.id === highlightedReelId;
            const fullKey = `full_${reel.id}`;
            const fullText = formatAdScriptForCopy(reel, num);

            const sections: SectionSpec[] = [
              { id: 'hook', number: '1', title: 'Hook (Gancho)', subtitle: 'Primeros 3 segundos', content: script.hook, copyText: script.hook },
              { id: 'voiceOver', number: '2', title: 'Voice Over (Voz en off)', subtitle: 'Narración del mensaje', content: script.voiceOver, copyText: script.voiceOver },
              { id: 'body', number: '3', title: 'Body (Desarrollo)', subtitle: 'Explica, conecta o vende', content: script.body, copyText: script.body },
              { id: 'cta', number: '4', title: 'CTA (Call to Action)', subtitle: 'Llamado a la acción', content: script.cta, copyText: script.cta },
              { id: 'onScreenText', number: '5', title: 'Texto en pantalla', subtitle: 'Frases durante el video', content: script.onScreenText.join('\n'), copyText: script.onScreenText.map((l) => `• ${l}`).join('\n'), isList: true, listItems: script.onScreenText },
              { id: 'visualDirection', number: '6', title: 'Dirección visual', subtitle: 'Qué grabar o mostrar', content: script.visualDirection, copyText: script.visualDirection },
            ];

            return (
              <article
                key={reel.id}
                id={`script-${reel.id}`}
                className={`bg-[#0F1319] border rounded-xl overflow-hidden transition-colors ${
                  isHighlighted ? 'border-[#FF5C35]/70' : 'border-[#1E2530]'
                }`}
              >
                <div className="px-5 py-3.5 border-b border-[#1C222D] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono tabular-nums font-semibold text-[#FF5C35]">
                        Reel {num}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{style.name}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-slate-100 truncate">
                      {reel.title}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenInStudio(reel.id)}
                      className="h-8 px-3 rounded-md bg-[#141923] border border-[#232B38] hover:border-slate-500 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Ver video</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyText(fullText, fullKey)}
                      className="h-8 px-3 rounded-md bg-[#1A212C] border border-[#2A3342] hover:border-[#FF5C35] text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === fullKey ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedKey === fullKey ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px md:bg-[#1C222D]">
                  {sections.map((sec) => {
                    const secKey = `${reel.id}_${sec.id}`;
                    const isCopied = copiedKey === secKey;
                    return (
                      <div key={sec.id} className="p-3.5 bg-[#0F1319] flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-200">
                            <span className="font-mono text-[#FF5C35] mr-1">{sec.number}.</span>
                            {sec.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyText(sec.copyText, secKey)}
                            className="h-6 px-2 rounded bg-[#090B0E] border border-[#232B38] hover:border-slate-500 text-[10px] font-medium text-slate-300 hover:text-white flex items-center gap-1 shrink-0 cursor-pointer"
                          >
                            {isCopied ? <Check className="w-2.5 h-2.5 text-emerald-400" /> : <Copy className="w-2.5 h-2.5" />}
                            <span>{isCopied ? 'Listo' : 'Copiar'}</span>
                          </button>
                        </div>
                        {sec.isList && sec.listItems ? (
                          <ul className="flex flex-col gap-0.5 text-xs text-slate-300">
                            {sec.listItems.map((l, i) => (
                              <li key={`${sec.id}-${i}`}>• {l}</li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-wrap">
                            {sec.content || '—'}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
