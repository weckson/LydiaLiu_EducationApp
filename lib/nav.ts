// 手机版路由：静态导出不支持运行时的动态路由 /xxx/[id]，
// 统一改成 /xxx/view?id=... 这种查询参数形式。

type Router = { push: (href: string) => void; replace: (href: string) => void };
let router: Router | null = null;

export function setRouter(r: Router) {
  router = r;
}

const DETAIL_SECTIONS = ["knowledge", "assess", "career-match", "chat", "checklist", "content", "engine"];
const RESERVED = new Set(["new", "upload", "view", "edit", "games", ""]);

/** 把旧的 /section/<id>[/edit] 路径转换成手机版的查询参数路径 */
export function appPath(path: string): string {
  const [pathname, query] = path.split("?");
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length >= 2 && DETAIL_SECTIONS.includes(parts[0]) && !RESERVED.has(parts[1])) {
    const id = encodeURIComponent(parts[1]);
    const sub = parts[2] === "edit" ? "edit" : "view";
    return `/${parts[0]}/${sub}?id=${id}${query ? "&" + query : ""}`;
  }
  return path;
}

/** 详情页链接 */
export function detailHref(section: string, id: string): string {
  return `/${section}/view?id=${encodeURIComponent(id)}`;
}

/** 替代 next/navigation 的 redirect：跳转但不抛异常 */
export function redirect(path: string): void {
  const target = appPath(path);
  if (router) router.push(target);
  else if (typeof window !== "undefined") window.location.assign(target);
}

/** 替代 notFound：交给页面渲染"不存在"提示 */
export class NotFoundError extends Error {
  constructor() {
    super("内容不存在或已被删除");
  }
}
export function notFound(): never {
  throw new NotFoundError();
}
