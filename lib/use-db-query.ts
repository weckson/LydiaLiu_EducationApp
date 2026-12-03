"use client";
// 页面数据加载 hook：运行查询函数，并在本地数据库变化时自动重新查询
// 用法：const { data, error, loading } = useDbQuery(async () => prisma.todo.findMany(), [deps])

import { useCallback, useEffect, useRef, useState } from "react";

export function useDbQuery<T>(
  fn: () => Promise<T>,
  deps: unknown[] = [],
  options: { live?: boolean } = {}
) {
  const live = options.live ?? true;
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const seq = useRef(0);

  const run = useCallback(async () => {
    const my = ++seq.current;
    try {
      const v = await fnRef.current();
      if (my === seq.current) {
        setData(v);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(e as Error);
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    if (!live) return;
    const h = () => run();
    window.addEventListener("local-db-change", h);
    return () => window.removeEventListener("local-db-change", h);
  }, [live, run]);

  return { data, error, loading, reload: run };
}
