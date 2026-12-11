"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  truncateContextText,
  type ContextLibraryItem,
} from "@/lib/context-sources";
import { connectionStatus } from "@/lib/connections";
import { useGraphStore } from "@/store/graph-store";

type AirtableBase = { id: string; name: string };
type AirtableTable = { id: string; name: string };
type AirtableHit = {
  id: string;
  title: string;
  subtitle?: string;
  excerpt?: string;
  meta?: Record<string, string>;
};

const ALL_TABLES = "all";

export function AirtableIntake({
  onAttach,
}: {
  onAttach: (item: ContextLibraryItem) => void;
}) {
  const architectures = useGraphStore((s) => s.architectures);
  const activeId = useGraphStore((s) => s.activeId);
  const applyFeedProbes = useGraphStore((s) => s.applyFeedProbes);
  const active = architectures.find((a) => a.id === activeId);
  const airtable = active?.connections.find(
    (c) => c.config.connectionKey === "airtable",
  );
  const connected = airtable
    ? connectionStatus(airtable) === "connected"
    : false;
  const lastError = airtable?.lastError;

  const [verifying, setVerifying] = useState(false);
  const [verifyNote, setVerifyNote] = useState<string | null>(null);
  const [basesState, setBasesState] = useState<{
    loaded: boolean;
    items: AirtableBase[];
    error: string | null;
  }>({ loaded: false, items: [], error: null });
  const [tablesState, setTablesState] = useState<{
    baseId: string;
    items: AirtableTable[];
    error: string | null;
  }>({ baseId: "", items: [], error: null });
  const [recordsState, setRecordsState] = useState<{
    key: string;
    items: AirtableHit[];
    truncated: boolean;
    error: string | null;
  }>({ key: "", items: [], truncated: false, error: null });
  const [baseId, setBaseId] = useState("");
  const [tableId, setTableId] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const bases = connected ? basesState.items : [];
  const tables = useMemo(
    () =>
      connected && baseId && tablesState.baseId === baseId
        ? tablesState.items
        : [],
    [connected, baseId, tablesState],
  );
  const recordsKey =
    connected && baseId && tableId
      ? `${baseId}\0${tableId}\0${query.trim()}`
      : "";
  const records =
    recordsKey && recordsState.key === recordsKey ? recordsState.items : [];
  const truncated =
    recordsKey && recordsState.key === recordsKey
      ? recordsState.truncated
      : false;
  const loadingBases = connected && !basesState.loaded;
  const loadingTables = Boolean(
    connected && baseId && tablesState.baseId !== baseId,
  );
  const loadingRecords = Boolean(recordsKey && recordsState.key !== recordsKey);
  const loading = loadingBases || loadingTables || loadingRecords;
  const error =
    (recordsKey && recordsState.key === recordsKey ? recordsState.error : null) ??
    (connected && baseId && tablesState.baseId === baseId
      ? tablesState.error
      : null) ??
    (connected ? basesState.error : null);

  const allTables = tableId === ALL_TABLES;
  const tableName = useMemo(() => {
    if (tableId === ALL_TABLES) return "all tables";
    return tables.find((t) => t.id === tableId)?.name ?? "";
  }, [tables, tableId]);

  const verify = useCallback(async () => {
    setVerifying(true);
    setVerifyNote(null);
    try {
      const res = await fetch("/api/connections/probe");
      const data = (await res.json()) as {
        feeds?: Array<{
          id: string;
          label: string;
          ok: boolean;
          status: string;
          detail?: string;
        }>;
        error?: string;
      };
      if (data.feeds) applyFeedProbes(data.feeds);
      const hit = data.feeds?.find((f) => f.id === "airtable");
      if (hit?.ok) {
        setVerifyNote(`Connected${hit.detail ? ` · ${hit.detail}` : ""}`);
      } else {
        setVerifyNote(
          hit?.detail || data.error || "Airtable probe failed. Check AIRTABLE_PAT in .env.local.",
        );
      }
    } catch (err) {
      setVerifyNote(err instanceof Error ? err.message : "Verify failed");
    } finally {
      setVerifying(false);
    }
  }, [applyFeedProbes]);

  useEffect(() => {
    if (!connected) return;
    let cancelled = false;
    void fetch("/api/context/airtable")
      .then(async (res) => {
        const data = (await res.json()) as {
          bases?: AirtableBase[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setBasesState({
            loaded: true,
            items: [],
            error: data.error || "Could not list bases",
          });
          return;
        }
        setBasesState({
          loaded: true,
          items: data.bases ?? [],
          error: null,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setBasesState({
            loaded: true,
            items: [],
            error: err instanceof Error ? err.message : "Could not list bases",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connected]);

  useEffect(() => {
    if (!connected || !baseId) return;
    let cancelled = false;
    void fetch(`/api/context/airtable?base=${encodeURIComponent(baseId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          tables?: AirtableTable[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) {
          setTablesState({
            baseId,
            items: [],
            error: data.error || "Could not list tables",
          });
          return;
        }
        setTablesState({
          baseId,
          items: data.tables ?? [],
          error: null,
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setTablesState({
            baseId,
            items: [],
            error: err instanceof Error ? err.message : "Could not list tables",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [connected, baseId]);

  useEffect(() => {
    if (!recordsKey) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams({
        base: baseId,
        table: tableId,
        tableName,
        q: query.trim(),
      });
      void fetch(`/api/context/airtable?${params}`)
        .then(async (res) => {
          const data = (await res.json()) as {
            items?: AirtableHit[];
            truncated?: boolean;
            error?: string;
          };
          if (cancelled) return;
          if (!res.ok) {
            setRecordsState({
              key: recordsKey,
              items: [],
              truncated: false,
              error: data.error || "Could not list records",
            });
            return;
          }
          setRecordsState({
            key: recordsKey,
            items: data.items ?? [],
            truncated: Boolean(data.truncated),
            error: null,
          });
          setSelected(new Set());
        })
        .catch((err) => {
          if (!cancelled) {
            setRecordsState({
              key: recordsKey,
              items: [],
              truncated: false,
              error:
                err instanceof Error ? err.message : "Could not list records",
            });
          }
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [recordsKey, baseId, tableId, tableName, query]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allSelected =
    records.length > 0 && records.every((hit) => selected.has(hit.id));

  function toggleAll() {
    if (allSelected) {
      setSelected(new Set());
      return;
    }
    setSelected(new Set(records.map((hit) => hit.id)));
  }

  function addSelected() {
    const hits = records.filter((r) => selected.has(r.id));
    for (const hit of hits) {
      onAttach({
        id: hit.id,
        kind: "knowledge",
        title: hit.title,
        subtitle: hit.subtitle || `Airtable · ${tableName}`,
        importFrom: "api",
        payload: {
          text: hit.excerpt ? truncateContextText(hit.excerpt) : undefined,
          meta: hit.meta,
        },
      });
    }
    setSelected(new Set());
  }

  if (!connected) {
    return (
      <div className="channel-intake nodrag nopan">
        <p className="channel-intake-hint">
          Airtable uses <code>AIRTABLE_PAT</code> in <code>.env.local</code>.
          Verify on this card — you do not need to hunt through Connections.
        </p>
        <button
          type="button"
          className="btn btn-accent channel-attach-btn"
          onClick={() => void verify()}
          disabled={verifying}
        >
          {verifying ? "Verifying…" : "Verify now"}
        </button>
        {verifyNote ? (
          <p
            className={
              verifyNote.startsWith("Connected")
                ? "channel-intake-hint"
                : "channel-intake-error"
            }
          >
            {verifyNote}
          </p>
        ) : lastError ? (
          <p className="channel-intake-error">{lastError}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="channel-intake airtable-intake nodrag nopan">
      <label className="field">
        <span>Base</span>
        <select
          value={baseId}
          onChange={(e) => {
            setBaseId(e.target.value);
            setTableId("");
            setSelected(new Set());
          }}
          disabled={loading && !bases.length}
        >
          <option value="">Pick a base…</option>
          {bases.map((base) => (
            <option key={base.id} value={base.id}>
              {base.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Table</span>
        <select
          value={tableId}
          onChange={(e) => {
            setTableId(e.target.value);
            setSelected(new Set());
          }}
          disabled={!baseId}
        >
          <option value="">Pick a table…</option>
          {tables.length > 0 ? (
            <option value={ALL_TABLES}>All tables ({tables.length})</option>
          ) : null}
          {tables.map((table) => (
            <option key={table.id} value={table.id}>
              {table.name}
            </option>
          ))}
        </select>
      </label>
      {tableId ? (
        <input
          className="context-slash-input"
          value={query}
          placeholder="Filter records…"
          onChange={(e) => setQuery(e.target.value)}
        />
      ) : null}
      {error ? <p className="channel-intake-error">{error}</p> : null}
      {tableId ? (
        <>
          {truncated ? (
            <p className="channel-intake-hint">
              Showing the first {records.length} matching records
              {allTables ? " across tables" : ""}. Filter to narrow, then Select
              all.
            </p>
          ) : null}
          <ul className="airtable-record-list">
            {loading ? (
              <li className="channel-intake-hint">Loading records…</li>
            ) : records.length === 0 ? (
              <li className="channel-intake-hint">No records in this slice.</li>
            ) : (
              <>
                <li>
                  <label className="airtable-record-row airtable-record-all">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                    />
                    <span>
                      <strong>Select all</strong>
                      <em>
                        {selected.size} of {records.length}
                        {allTables ? " across all tables" : " in this table"}
                      </em>
                    </span>
                  </label>
                </li>
                {records.map((hit) => (
                  <li key={hit.id}>
                    <label className="airtable-record-row">
                      <input
                        type="checkbox"
                        checked={selected.has(hit.id)}
                        onChange={() => toggle(hit.id)}
                      />
                      <span>
                        <strong>{hit.title}</strong>
                        <em>{hit.excerpt?.slice(0, 96) || hit.subtitle}</em>
                      </span>
                    </label>
                  </li>
                ))}
              </>
            )}
          </ul>
        </>
      ) : (
        <p className="channel-intake-hint">
          Pick a table, or <strong>All tables</strong> — Prism will not dump a
          table until you choose.
        </p>
      )}
      <button
        type="button"
        className="btn btn-accent channel-attach-btn"
        disabled={selected.size === 0}
        onClick={addSelected}
      >
        Add to this run{selected.size ? ` (${selected.size})` : ""}
      </button>
    </div>
  );
}
