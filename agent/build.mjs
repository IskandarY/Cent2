// 打成单文件，使用者只需要 Node 18+，不用装依赖
import { build } from "esbuild";

await build({
    entryPoints: ["agent/src/server.ts"],
    outfile: "public/agent/cent-mcp.mjs",
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node18",
    tsconfig: "tsconfig.app.json",
    define: { "import.meta.env.VITE_RATE_API_HOST": "undefined" },
    banner: {
        js: 'import { createRequire } from "node:module";\nconst require = createRequire(import.meta.url);',
    },
});
