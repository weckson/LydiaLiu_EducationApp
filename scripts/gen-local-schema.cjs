// 从 Prisma DMMF 生成手机端本地数据库用的 schema 描述（lib/local-db/schema.json）
// 改了 prisma/schema.prisma 之后运行：npx prisma generate && node scripts/gen-local-schema.cjs
const { Prisma } = require("@prisma/client");
const fs = require("fs");
const out = {};
for (const m of Prisma.dmmf.datamodel.models) {
  out[m.name] = {
    fields: m.fields.map((f) => ({
      name: f.name,
      kind: f.kind, // scalar | object | enum
      type: f.type,
      isList: f.isList,
      isRequired: f.isRequired,
      isId: f.isId,
      isUnique: f.isUnique,
      isUpdatedAt: f.isUpdatedAt || false,
      default: f.hasDefaultValue ? f.default : undefined,
      relationName: f.relationName,
      relationFromFields: f.relationFromFields,
      relationToFields: f.relationToFields,
      relationOnDelete: f.relationOnDelete,
    })),
    uniqueIndexes: m.uniqueIndexes.map((u) => ({ name: u.name, fields: u.fields })),
  };
}
fs.writeFileSync("lib/local-db/schema.json", JSON.stringify(out, null, 1));
console.log("models:", Object.keys(out).join(", "));
