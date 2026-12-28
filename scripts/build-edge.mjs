import { build } from "esbuild";
import { readFileSync } from "node:fs";
const dependencies = JSON.parse(readFileSync("package.json", "utf8")).dependencies;
const sdk = ["@google/genai", "@supabase/supabase-js", "zod"];
const alias = Object.fromEntries(
  sdk.map((name) => [name, "npm:" + name + "@" + dependencies[name].replace("^", "")]),
);
await build({
  entryPoints: ["lib/server/edge.ts"],
  outfile: "supabase/functions/claimdesk/index.js",
  platform: "neutral",
  format: "esm",
  bundle: true,
  alias,
  external: ["node:*", "npm:*"],
  define: { "process.env.GOOGLE_AI_API_KEY": "googleKey", "process.env.GOOGLE_AI_MODEL": "googleModel" },
  banner: {
    js: 'const googleKey = Deno.env.get("GOOGLE_AI_API_KEY");\nconst googleModel = Deno.env.get("GOOGLE_AI_MODEL");',
  },
  plugins: [
    {
      name: "server-boundary",
      setup(builder) {
        builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "marker" }));
        builder.onLoad({ filter: /.*/, namespace: "marker" }, () => ({ contents: "" }));
      },
    },
  ],
});
