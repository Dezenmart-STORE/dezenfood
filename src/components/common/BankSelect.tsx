import { useEffect, useRef, useState } from "react";
import { useGetBanksQuery, type Bank } from "../../store/api";

interface BankSelectProps {
  /** id of the <select>, so an outside <label htmlFor> names it. */
  id?: string;
  value: string;
  onChange: (code: string) => void;
  placeholder?: string;
  /** Classes for the search box and the select, to match the surrounding form. */
  inputClassName: string;
}

const SEARCH_DELAY_MS = 250;

/**
 * Bank picker backed by GET /vendors/banks: the search box filters the list on
 * the server (by name or code) and the A–Z / Z–A toggle sorts it by name.
 * The chosen bank stays in the list even when a later search would hide it,
 * so the select never loses its value.
 */
export default function BankSelect({ id, value, onChange, placeholder = "Select bank", inputClassName }: BankSelectProps) {
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [order, setOrder] = useState<"asc" | "desc">("asc");

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(t);
  }, [search]);

  // `data` keeps the previous list while a new search loads, so the select doesn't flash empty.
  const { data: banks = [], isError, isFetching, refetch } = useGetBanksQuery({
    search: debounced || undefined,
    sort: "name",
    order,
  });

  // Remember every bank seen, to keep the selected one's name when a search filters it out.
  const known = useRef(new Map<string, Bank>());
  banks.forEach((b) => known.current.set(b.code, b));
  const selected = value ? known.current.get(value) : undefined;
  const options = selected && !banks.some((b) => b.code === value) ? [selected, ...banks] : banks;

  const searching = debounced !== "";
  const settled = !isFetching && search.trim() === debounced;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          type="search"
          aria-label="Search banks"
          className={`${inputClassName} min-w-0 flex-1`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search banks"
          autoComplete="off"
        />
        <button
          type="button"
          onClick={() => setOrder((o) => (o === "asc" ? "desc" : "asc"))}
          aria-label={order === "asc" ? "Sorted A to Z, switch to Z to A" : "Sorted Z to A, switch to A to Z"}
          className="shrink-0 rounded-xl bg-[#3A3C41] px-3 text-xs font-medium text-gray-300 hover:text-white"
        >
          {order === "asc" ? "A–Z" : "Z–A"}
        </button>
      </div>

      <select id={id} className={inputClassName} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((b) => (
          <option key={b.code} value={b.code}>{b.name}</option>
        ))}
      </select>

      {isFetching && options.length === 0 && <p className="text-xs text-gray-400">Loading banks…</p>}
      {searching && settled && !isError && banks.length === 0 && (
        <p className="text-xs text-gray-400">No banks match "{debounced}".</p>
      )}
      {isError && !isFetching && banks.length === 0 && (
        <p className="text-xs text-red-400" role="alert">
          We couldn't load the bank list.{" "}
          <button type="button" onClick={() => refetch()} className="underline hover:text-white">Try again</button>
        </p>
      )}
    </div>
  );
}
