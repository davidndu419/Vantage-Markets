import { useEffect, useState } from 'react';

export function usePromotions<T>(subscribe: (receive: (items: T[]) => void, fail: () => void) => () => void) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => subscribe(list => {
    setItems(list);
    setError(false);
    setLoading(false);
  }, () => {
    setItems([]);
    setError(true);
    setLoading(false);
  }), [subscribe, attempt]);
  return { items, loading, error, retry: () => { setLoading(true); setError(false); setAttempt(n => n + 1); } };
}
