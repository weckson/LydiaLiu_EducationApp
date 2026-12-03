// 数据库入口：手机版使用本地数据库（IndexedDB），API 与 Prisma Client 保持一致
// 类型仍然来自 @prisma/client（只导入类型，不会打包 Prisma 运行时）

import type { PrismaClient } from "@prisma/client";
import { createLocalClient } from "./local-db/engine";

export const prisma = createLocalClient() as unknown as PrismaClient;
