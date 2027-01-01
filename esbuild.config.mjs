import esbuild from "esbuild";
import process from "node:process";

const production = process.argv[2] === "production";

// platform: "browser" のため、Node.js の組み込みモジュールを読み込むとビルドが失敗する。
// iPhone で動かないコードの混入をここで防ぐ。
const context = await esbuild.context({
    entryPoints: ["src/main.ts"],
    bundle: true,
    external: ["obsidian"],
    platform: "browser",
    format: "cjs",
    target: "es2021",
    logLevel: "info",
    sourcemap: production ? false : "inline",
    treeShaking: true,
    minify: production,
    outfile: "main.js",
});

if (production) {
    await context.rebuild();
    await context.dispose();
} else {
    await context.watch();
}
