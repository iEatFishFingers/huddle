import { useEffect, useState } from 'react';
import { library } from '../../../library/store';
import { isAbort, type SearchResult } from '../../../library/subsonic';

type Outcome = { q: string; nonce: number; data?: SearchResult; error?: string };

/** Searches the server for `q` (already debounced); an older request is aborted when `q` changes. */
export function useSearch(q: string) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const client = library.client();
    if (!q || !client) return;
    const controller = new AbortController();
    client.search(q, controller.signal).then(
      (data) => setOutcome({ q, nonce, data }),
      (e) => {
        if (!isAbort(e)) setOutcome({ q, nonce, error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => controller.abort();
  }, [q, nonce]);

  const current = outcome && outcome.q === q && outcome.nonce === nonce ? outcome : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: !!q && !current,
    retry: () => setNonce((n) => n + 1),
  };
}
