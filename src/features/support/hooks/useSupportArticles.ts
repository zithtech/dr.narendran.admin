import { useCallback, useEffect, useState } from 'react';

import type { Resource } from '../../../hooks/useResource';
import { getErrorMessage } from '../../../utils/errors';
import { adminSupportApi } from '../api/adminSupportApi';
import type { SupportKnowledgeArticle } from '../types/support';

/** Every knowledge base article; the list is filtered and sorted in the browser. */
export function useSupportArticles(): Resource<SupportKnowledgeArticle> {
  const [items, setItems] = useState<SupportKnowledgeArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [syncedAt, setSyncedAt] = useState<number | null>(null);

  const load = useCallback(
    () =>
      adminSupportApi
        .getArticles()
        .then(
          (articles) => {
            setItems(articles);
            setError('');
            setSyncedAt(Date.now());
          },
          (err: unknown) => setError(getErrorMessage(err, 'Failed to load articles.')),
        )
        .then(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = useCallback(() => {
    setLoading(true);
    return load();
  }, [load]);

  return { items, loading, error, syncedAt, refresh };
}
