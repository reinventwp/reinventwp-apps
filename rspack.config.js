const path = require("path");
const { rspack } = require("@rspack/core");

/**
 * Production build with Rspack (build only; the dev server is Bun: npm run dev → scripts/bun-dev.ts).
 *
 * Two bundles with React 19 and MUI 7, the same stack as the Text to Speech and
 * Media Cleanup admin screens:
 * - reinventwp-apps.js: the Reinvent WP Apps page (the app cards);
 * - bot.js: the assistant, standalone, on the Apps page, the approved plugins' own
 *   pages and reinventwp.com (copied to reinventwp-next/public/bot by `npm run build`).
 *
 * Rspack doesn't type-check: `npm run build` runs `npm run type` first.
 */
module.exports = {
  mode: "production",
  devtool: false,
  performance: { hints: false },
  entry: { "reinventwp-apps": "./src/index.tsx", bot: "./src/bot/index.tsx" },
  output: {
    // RSPACK_OUT builds into another folder, to compare or test.
    path: path.resolve(__dirname, process.env.RSPACK_OUT || "build"),
    filename: "[name].js",
    publicPath: "auto",
    // Same names as the former webpack build.
    uniqueName: "reinventwp-apps-dashboard",
    chunkLoadingGlobal: "webpackChunkreinventwp_apps_dashboard",
    clean: true,
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        exclude: /node_modules/,
        use: {
          loader: "builtin:swc-loader",
          options: {
            jsc: {
              parser: { syntax: "typescript", tsx: true },
              // Class fields as TypeScript compiles them for this target.
              transform: { react: { runtime: "automatic", development: false }, useDefineForClassFields: false },
              target: "es2019",
            },
          },
        },
      },
    ],
  },
  resolve: { extensions: [".ts", ".tsx", ".js"] },
  plugins: [
    // The entry film's photographs ship beside the scripts (src/intro/asset.ts finds them there).
    new rspack.CopyRspackPlugin({ patterns: [{ from: "images", to: "images" }] }),
  ],
  optimization: {
    // No separate vendors files: a plugin ships two known scripts and the entry film's pictures.
    splitChunks: { cacheGroups: { default: false, defaultVendors: false } },
    minimizer: [new rspack.SwcJsMinimizerRspackPlugin({ extractComments: false, minimizerOptions: { format: { comments: false } } })],
  },
};
