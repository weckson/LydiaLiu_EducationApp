// 手机版没有服务器缓存：页面通过 useDbQuery 监听本地数据库变化自动刷新，所以这里是空实现
export function revalidatePath(_path?: string, _type?: string) {}
export function revalidateTag(_tag?: string) {}
