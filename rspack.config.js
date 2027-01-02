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
    // The 3D hero (three.js) loads as its own file, hub-3d.js, only where it is shown.
    // The query makes browsers fetch it again when it changes; the file on disk stays hub-3d.js.
    chunkFilename: "[name].js?v=[contenthash:8]",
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
    // drei's HDR presets (useEnvironment, environment-assets) point at raw.githack.com; the hero never uses them,
    // so a local stand-in keeps that address out of hub-3d.js (WordPress.org review, #1248).
    new rspack.NormalModuleReplacementPlugin(
      /@react-three[\\/]drei[\\/](core[\\/]useEnvironment|helpers[\\/]environment-assets)\.js$/,
      path.resolve(__dirname, "src/hero/three/dreiNoPresets.js"),
    ),
  ],
  optimization: {
    // Keep three.js inside hub-3d.js instead of a separate vendors file, so a plugin ships three known files.
    splitChunks: { cacheGroups: { default: false, defaultVendors: false } },
    minimizer: [new rspack.SwcJsMinimizerRspackPlugin({ extractComments: false, minimizerOptions: { format: { comments: false } } })],
  },
};
