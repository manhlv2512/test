import esbuild from "esbuild";

const watch = process.argv.includes("--watch");

/** @type {import('esbuild').BuildOptions} */
const options = {
  entryPoints: ["src/index.ts"],
  outfile: "dist/server.js",
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  // Bundle every dependency into one file so the runtime container needs
  // neither `npm install` nor node_modules.
  packages: "bundle",
  minify: true,
  sourcemap: false,
  legalComments: "none",
  banner: {
    js: "// cic-gateway - single-file bundle. Run with: node server.js",
  },
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("esbuild watching...");
} else {
  await esbuild.build(options);
  console.log("Built dist/server.js");
}
