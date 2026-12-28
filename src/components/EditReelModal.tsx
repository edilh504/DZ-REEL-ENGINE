import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ICON_THEME_LABELS,
  IconTheme,
  REEL_STYLES,
  ReelItem,
  ReelStyleId,
} from '../types';

interface EditReelModalProps {
  reel: ReelItem | null;
  onClose: () => void;
  onSave: (
    reelId: string,
    patch: Pick<ReelItem, 'title' | 'hook' | 'idea' | 'detail' | 'cta' | 'keywords' | 'iconTheme' | 'styleId'>,
  ) => void;
}

const ICON_OPTIONS = Object.keys(ICON_THEME_LABELS) as IconTheme[];

export const EditReelModal: React.FC<EditReelModalProps> = ({ reel, onClose, onSave }) => {
  const [title, setTitle] = useState('');
  const [hook, setHook] = useState('');
  const [idea, setIdea] = useState('');
  const [detail, setDetail] = useState('');
  const [cta, setCta] = useState('');
  const [kw1, setKw1] = useState('');
  const [kw2, setKw2] = useState('');
  const [kw3, setKw3] = useState('');
  const [iconTheme, setIconTheme] = useState<IconTheme>('spark');
  const [styleId, setStyleId] = useState<ReelStyleId>('grid_motion');

  useEffect(() => {
    if (!reel) return;
    setTitle(reel.title);
    setHook(reel.hook);
    setIdea(reel.idea);
    setDetail(reel.detail ?? '');
    setCta(reel.cta);
    setKw1(reel.keywords?.[0] ?? 'Paso claro');
    setKw2(reel.keywords?.[1] ?? 'Punto clave');
    setKw3(reel.keywords?.[2] ?? 'Resultado');
    setIconTheme(reel.iconTheme);
    setStyleId(reel.styleId);
  }, [reel]);

  useEffect(() => {
    if (!reel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reel, onClose]);

  if (!reel) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hook.trim() || !idea.trim() || !cta.trim()) return;
    onSave(reel.id, {
      title: title.trim() || hook.trim().split(' ').slice(0, 4).join(' '),
      hook: hook.trim(),
      idea: idea.trim(),
      detail: detail.trim() || idea.trim(),
      cta: cta.trim(),
      keywords: [kw1.trim() || 'Paso claro', kw2.trim() || 'Punto clave', kw3.trim() || 'Resultado'],
      iconTheme,
      styleId,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#10141B] border border-[#252D3B] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#1E2530] flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Editar Reel {String(reel.index + 1).padStart(2, '0')}
            </h3>
            <p className="text-xs text-slate-400">
              Ajusta las frases de cada escena y el estilo visual.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar editor"
            className="w-8 h-8 rounded-lg hover:bg-[#1A202B] text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4 max-h-[80vh] overflow-y-auto">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-title" className="text-xs font-medium text-slate-300">
              Tema breve
            </label>
            <input
              id="edit-title"
              type="text"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-hook" className="text-xs font-medium text-slate-300">
                Gancho (Escena 1)
              </label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {hook.length}/90
              </span>
            </div>
            <textarea
              id="edit-hook"
              rows={2}
              required
              maxLength={90}
              value={hook}
              onChange={(e) => setHook(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35] resize-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-idea" className="text-xs font-medium text-slate-300">
                Idea central (Escena 2)
              </label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {idea.length}/120
              </span>
            </div>
            <textarea
              id="edit-idea"
              rows={2}
              required
              maxLength={120}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35] resize-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-detail" className="text-xs font-medium text-slate-300">
                Detalle práctico (reels de 15 a 30 s)
              </label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {detail.length}/120
              </span>
            </div>
            <textarea
              id="edit-detail"
              rows={2}
              maxLength={120}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Segundo punto corto y concreto que complementa la idea."
              className="px-3 py-2 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF5C35] resize-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-cta" className="text-xs font-medium text-slate-300">
                Cierre con logo (Escena final)
              </label>
              <span className="font-mono tabular-nums text-[11px] text-slate-500">
                {cta.length}/80
              </span>
            </div>
            <input
              id="edit-cta"
              type="text"
              required
              maxLength={80}
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35]"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-300">
              Palabras clave (cajas punteadas · Grid Motion)
            </span>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                maxLength={18}
                value={kw1}
                onChange={(e) => setKw1(e.target.value)}
                placeholder="Rápido"
                className="h-9 px-2.5 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              />
              <input
                type="text"
                maxLength={18}
                value={kw2}
                onChange={(e) => setKw2(e.target.value)}
                placeholder="Claro"
                className="h-9 px-2.5 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              />
              <input
                type="text"
                maxLength={18}
                value={kw3}
                onChange={(e) => setKw3(e.target.value)}
                placeholder="Efectivo"
                className="h-9 px-2.5 rounded-lg bg-[#090B0E] border border-[#232B38] text-xs text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="edit-style" className="text-xs font-medium text-slate-300">
                Estilo visual
              </label>
              <select
                id="edit-style"
                value={styleId}
                onChange={(e) => setStyleId(e.target.value as ReelStyleId)}
                className="h-10 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              >
                {REEL_STYLES.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="edit-icon" className="text-xs font-medium text-slate-300">
                Icono temático
              </label>
              <select
                id="edit-icon"
                value={iconTheme}
                onChange={(e) => setIconTheme(e.target.value as IconTheme)}
                className="h-10 px-3 rounded-lg bg-[#090B0E] border border-[#232B38] text-sm text-slate-100 focus:outline-none focus:border-[#FF5C35]"
              >
                {ICON_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {ICON_THEME_LABELS[opt]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#1E2530]">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#141923] border border-[#232B38] text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="h-9 px-4 rounded-lg bg-[#FF5C35] hover:bg-[#ff6d4a] text-[#0B0E14] text-xs font-semibold transition-colors cursor-pointer"
            >
              Guardar cambios
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
