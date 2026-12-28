import { useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { MapPin, Search, X } from 'lucide-react';
import type { GeoPoint } from '../types.ts';

interface PlaceSearchInputProps {
  label: string;
  placeholder: string;
  value: GeoPoint | null;
  onSelect: (point: GeoPoint | null) => void;
  onRequestMapPick?: () => void;
  isPickingOnMap?: boolean;
}

interface SuggestionItem {
  placeId: string;
  text: string;
  fetchPlace: () => google.maps.places.Place;
}

export function PlaceSearchInput({
  label,
  placeholder,
  value,
  onSelect,
  onRequestMapPick,
  isPickingOnMap = false,
}: PlaceSearchInputProps) {
  const placesLib = useMapsLibrary('places');
  const [query, setQuery] = useState(value?.address ?? '');
  const [open, setOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string>('');
  const suppressNextFetchRef = useRef(false);

  useEffect(() => {
    if (value?.address && value.address !== query) {
      suppressNextFetchRef.current = true;
      setQuery(value.address);
    }
  }, [value?.address]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!placesLib || trimmed.length < 3) {
      setSuggestions([]);
      setSearchError('');
      return;
    }
    if (suppressNextFetchRef.current) {
      suppressNextFetchRef.current = false;
      return;
    }
    if (trimmed === lastFetchedQueryRef.current) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (!placesLib) return;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }
      setLoading(true);
      setSearchError('');
      try {
        const res = await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: trimmed,
          sessionToken: sessionTokenRef.current,
          includedRegionCodes: ['id'],
          language: 'id',
        });
        if (cancelled) return;
        lastFetchedQueryRef.current = trimmed;
        const items: SuggestionItem[] = (res.suggestions ?? [])
          .map((s) => s.placePrediction)
          .filter((p): p is google.maps.places.PlacePrediction => Boolean(p))
          .slice(0, 5)
          .map((p) => ({
            placeId: p.placeId,
            text: p.text.toString(),
            fetchPlace: () => p.toPlace(),
          }));
        setSuggestions(items);
        setOpen(true);
      } catch (err) {
        if (cancelled) return;
        lastFetchedQueryRef.current = trimmed;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.includes('OVER_QUERY_LIMIT')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError('Tidak dapat memuat saran lokasi. Gunakan tombol pilih dari peta.');
        setSuggestions([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, query]);

  const handleChoose = async (item: SuggestionItem) => {
    setOpen(false);
    setLoading(true);
    setSearchError('');
    try {
      const place = item.fetchPlace();
      await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] });
      sessionTokenRef.current = null; // Consume token cleanly after fetchFields
      const loc = place.location;
      if (!loc) {
        setSearchError('Koordinat lokasi tidak tersedia.');
        return;
      }
      const address = place.formattedAddress || item.text;
      suppressNextFetchRef.current = true;
      setQuery(address);
      onSelect({
        address,
        lat: loc.lat(),
        lng: loc.lng(),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('429') ||
        msg.includes('OVER_QUERY_LIMIT')
      ) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Gagal mengambil detail koordinat lokasi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative">
      <div className="flex items-center justify-between mb-1">
        <label className="text-xs font-semibold text-slate-700">{label}</label>
        {onRequestMapPick && (
          <button
            type="button"
            onClick={onRequestMapPick}
            className={`text-xs font-medium inline-flex items-center gap-1 transition-colors ${
              isPickingOnMap
                ? 'text-[#B07A0E] font-semibold'
                : 'text-[#134E36] hover:underline'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
            {isPickingOnMap ? 'Klik pada peta...' : 'Pilih di Peta'}
          </button>
        )}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!e.target.value.trim()) {
              onSelect(null);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full h-10 pl-9 pr-8 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#134E36]/20 focus:border-[#134E36]"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              suppressNextFetchRef.current = true;
              setQuery('');
              setSuggestions([]);
              setOpen(false);
              onSelect(null);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            aria-label="Hapus lokasi"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {value && (
        <p className="mt-1 text-[11px] font-mono text-slate-500 tabular-nums">
          {value.lat.toFixed(5)}, {value.lng.toFixed(5)}
        </p>
      )}
      {searchError && <p className="mt-1 text-xs text-amber-700">{searchError}</p>}

      {open && (suggestions.length > 0 || loading) && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden">
          {loading ? (
            <div className="px-3 py-2.5 text-xs text-slate-500">Mencari lokasi...</div>
          ) : (
            suggestions.map((item) => (
              <button
                key={item.placeId}
                type="button"
                onClick={() => void handleChoose(item)}
                className="w-full text-left px-3 py-2.5 text-xs text-slate-700 hover:bg-[#F6F8F6] border-b border-slate-100 last:border-b-0 flex items-start gap-2"
              >
                <MapPin className="w-3.5 h-3.5 text-[#1F7A52] shrink-0 mt-0.5" />
                <span>{item.text}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
