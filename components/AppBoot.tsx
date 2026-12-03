"use client";
// App 启动：初始化本地数据库、注册路由给 redirect()、处理被中断的后台任务

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { setRouter } from "@/lib/nav";
import { ready } from "@/lib/local-db/engine";

export function AppBoot() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    setRouter(router);
  }, [router]);

  useEffect(() => {
    ready()
      .then(async () => {
        // 上次 App 被关掉时还在跑的任务，标记为失败，可点重试
        const { failStaleRuns } = await import("@/lib/engine/pipeline");
        await failStaleRuns().catch(() => {});
      })
      .catch((e) => console.error("[boot] 数据库初始化失败", e));
  }, []);

  // 换页时回到顶部
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}
