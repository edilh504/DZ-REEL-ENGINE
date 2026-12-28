import React, { useMemo, useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { HistoryEntry } from '../types';

interface HistoryViewProps {
  entries: HistoryEntry[];
  onClearHistory: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({ entries, onClearHistory }) => {
  const [query, setQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (item) =>
        item.hook.toLowerCase().includes(q) ||
        item.idea.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.businessName.toLowerCase().includes(q) ||
        item.date.includes(q),
    );
  }, [entries, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, HistoryEntry[]>();
    for (const item of filtered) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [filtered]);

  return (
    <div className="max-w-5xl mx-auto w-full flex flex-col gap-5 py-2">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-100 tracking-tight">
            Historial de temas generados
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            DZ Reels Engine usa este registro para no repetir ganchos ni ideas en los próximos días.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar tema o fecha…"
              className="h-9 pl-8 pr-3 rounded-lg bg-[#0F1319] border border-[#232B38] text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#FF5C35] w-52"
            />
          </div>
          {entries.length > 0 && (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearHistory();
                    setConfirmClear(false);
                  }}
                  className="h-9 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-9 px-3 rounded-lg bg-[#141923] border border-[#232B38] text-xs text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  Cancelar
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-9 px-3 rounded-lg bg-[#0F1319] border border-[#232B38] hover:border-red-500/60 text-xs font-medium text-slate-300 hover:text-red-300 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )
          )}
        </div>
      </div>

      {grouped.length === 0 ? (
        <div className="rounded-xl bg-[#0F1319] border border-[#1E2530] p-12 text-center">
          <p className="text-sm font-medium text-slate-300">
            {entries.length === 0 ? 'Todavía no hay historial' : 'Sin coincidencias para tu búsqueda'}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Cada tanda que generes quedará guardada en este navegador para evitar repeticiones.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {grouped.map(([date, list]) => (
            <div
              key={date}
              className="rounded-xl bg-[#0F1319] border border-[#1E2530] overflow-hidden"
            >
              <div className="px-4 py-2.5 border-b border-[#1A202B] flex items-center justify-between text-xs">
                <span className="font-mono tabular-nums font-semibold text-slate-200">{date}</span>
                <span className="text-slate-400">
                  {list.length} {list.length === 1 ? 'reel' : 'reels'}
                </span>
              </div>
              <div className="divide-y divide-[#181D27]">
                {list.map((entry) => (
                  <div key={entry.id} className="px-4 py-3 grid grid-cols-1 md:grid-cols-[180px_1fr_1fr] gap-2 md:gap-4 text-xs">
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-200 truncate">
                        {entry.title}
                      </span>
                      <span className="text-slate-500 truncate">{entry.businessName}</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">{entry.hook}</p>
                    <p className="text-slate-400 leading-relaxed">{entry.idea}</p>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
