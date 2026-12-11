"use client";

import { Suspense, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Database, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ErrorState, Loading, PageHeader, Panel } from "@/components/app/bits";
import { useUser } from "@/components/app/shell";
import { useApi } from "@/hooks/use-api";
import { ApiError, post } from "@/lib/api";
import { cn } from "@/lib/utils";

type Docs = { documents: { doc_id: string; title: string; version: string; chunk_count: number }[]; files_on_disk: string[]; embedded_chunks: number; index_built: boolean };
type Doc = { doc_id: string; title: string; content: string; chunks: { index: number; heading: string | null; chars: number; embedded: boolean }[] };
type SearchResult = { method: string; note: string | null; results: { doc_id: string; title: string; heading: string | null; score: number; text: string }[] };

export default function KnowledgePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Knowledge />
    </Suspense>
  );
}

function Knowledge() {
  const user = useUser();
  const docParam = useSearchParams().get("doc");
  const docs = useApi<Docs>("/api/knowledge/documents");
  const [picked, setSelected] = useState<string | null>(null);
  // Explicit pick, then ?doc= from a lead's cited sources, then the first document.
  const selected = picked ?? docParam ?? docs.data?.documents[0]?.doc_id ?? null;
  const doc = useApi<Doc>(selected ? `/api/knowledge/documents/${encodeURIComponent(selected)}` : null);
  const [query, setQuery] = useState("Do you remove snow in winter?");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function rebuild() {
    setBusy("rebuild");
    try {
      const r = await post<{ documents: number; chunks: number; embedded_chunks: number; errors: string[] }>("/api/knowledge/rebuild");
      toast.success(`Indexed ${r.documents} documents, ${r.chunks} chunks (${r.embedded_chunks} embedded)`);
      if (r.errors.length) toast.error(r.errors[0]);
      docs.reload();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Rebuild failed");
    } finally {
      setBusy(null);
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    setBusy("search");
    try {
      setResult(await post<SearchResult>("/api/knowledge/search", { query, k: 4 }));
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Search failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fade-in">
      <PageHeader title="Knowledge Base" description="Synthetic company documents used for retrieval-augmented drafts and chat answers. Exact rules (service area, scoring) are enforced in code, not retrieved."
                  actions={user?.role === "admin" && (
                    <Button variant="outline" className="pressable h-9" onClick={rebuild} disabled={!!busy}>
                      {busy === "rebuild" ? <Loader2 className="size-4 animate-spin" /> : <Database className="size-4" aria-hidden />} Rebuild vector index
                    </Button>
                  )} />
      {docs.error && <ErrorState message={docs.error} />}
      {docs.loading && !docs.data && <Loading />}
      {docs.data && !docs.data.index_built && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">The vector index has not been built yet. An admin can press “Rebuild vector index”.</p>
      )}

      <Panel className="mb-6" title="Test retrieval" description="Embeds the query with nomic-embed-text (local) and ranks chunks by cosine similarity.">
        <form onSubmit={search} className="flex gap-2">
          <label htmlFor="kb-q" className="sr-only">Query</label>
          <Input id="kb-q" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9" maxLength={300} />
          <Button type="submit" className="pressable h-9" disabled={busy === "search" || query.trim().length < 2}>
            {busy === "search" ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" aria-hidden />} Search
          </Button>
        </form>
        {result && (
          <div className="mt-4 grid gap-2">
            <p className="text-xs text-muted-foreground">Method: <strong>{result.method}</strong>{result.note ? ` — ${result.note}` : ""}</p>
            {result.results.map((r, i) => (
              <div key={i} className="rounded-lg border px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <button onClick={() => setSelected(r.doc_id)} className="text-sm font-medium text-primary hover:underline">{r.title}{r.heading ? ` › ${r.heading}` : ""}</button>
                  <span className="tabular font-mono text-xs text-muted-foreground">score {r.score.toFixed(3)}</span>
                </div>
                <p className="mt-1 line-clamp-3 text-xs text-muted-foreground whitespace-pre-wrap">{r.text}</p>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {docs.data && (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <nav aria-label="Documents" className="grid content-start gap-1">
            <p className="mb-1 text-xs text-muted-foreground">{docs.data.documents.length} documents · {docs.data.embedded_chunks} embedded chunks</p>
            {(docs.data.documents.length ? docs.data.documents : docs.data.files_on_disk.map((f) => ({ doc_id: f, title: f, chunk_count: 0, version: "" }))).map((d) => (
              <button key={d.doc_id} onClick={() => setSelected(d.doc_id)} aria-current={selected === d.doc_id}
                      className={cn("pressable rounded-lg px-3 py-2 text-left text-sm hover:bg-muted", selected === d.doc_id && "bg-secondary font-medium text-secondary-foreground")}>
                {d.title}
                <span className="block text-[11px] font-normal text-muted-foreground">{d.chunk_count} chunks{d.version ? ` · v${d.version.slice(0, 7)}` : ""}</span>
              </button>
            ))}
          </nav>
          <Panel title={doc.data?.title ?? "Document"} description={doc.data ? `${doc.data.chunks.length} chunks · synthetic demonstration content` : undefined}>
            {doc.loading && <Loading />}
            {doc.data && <pre className="max-h-[560px] overflow-y-auto font-sans text-sm leading-relaxed whitespace-pre-wrap">{doc.data.content}</pre>}
          </Panel>
        </div>
      )}
    </div>
  );
}
