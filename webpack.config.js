const path = require("path");
const webpack = require("webpack");
const HtmlWebpackPlugin = require("html-webpack-plugin");
const TerserPlugin = require("terser-webpack-plugin");

/**
 * Two bundles with React 19 and MUI 7, the same stack as the Text to Speech and
 * Media Cleanup admin screens:
 * - reinventwp-apps.js: the Reinvent WP Apps page (the app cards);
 * - bot.js: the assistant, standalone, on the Apps page, the approved plugins' own
 *   pages and reinventwp.com (copied to reinventwp-next/public/bot by `npm run build`).
 *
 * `npm run dev` serves dev/index.html with the local site's real data (dev/data.js)
 * on http://localhost:3017 and reloads on every change.
 */
module.exports = (_env, argv) => {
  const isDev = argv.mode === "development";
  return {
    mode: isDev ? "development" : "production",
    devtool: isDev ? "eval-source-map" : false,
    entry: { "reinventwp-apps": "./src/index.tsx", bot: "./src/bot/index.tsx" },
    output: {
      path: path.resolve(__dirname, "build"),
      filename: "[name].js",
      // The 3D hero (three.js) loads as its own file, hub-3d.js, only where it is shown.
      // The query makes browsers fetch it again when it changes; the file on disk stays hub-3d.js.
      chunkFilename: "[name].js?v=[contenthash:8]",
      clean: true,
    },
    module: {
      rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: "ts-loader" }],
    },
    resolve: { extensions: [".ts", ".tsx", ".js"] },
    plugins: [
      // drei's HDR presets (useEnvironment, environment-assets) point at raw.githack.com; the hero never uses them,
      // so a local stand-in keeps that address out of hub-3d.js (WordPress.org review, #1248).
      new webpack.NormalModuleReplacementPlugin(
        /@react-three[\\/]drei[\\/](core[\\/]useEnvironment|helpers[\\/]environment-assets)\.js$/,
        path.resolve(__dirname, "src/hero/three/dreiNoPresets.js"),
      ),
      ...(isDev ? [new HtmlWebpackPlugin({ template: path.resolve(__dirname, "dev/index.html") })] : []),
    ],
    devServer: {
      port: 3017,
      // Local only (task #623): never reachable from the Wi-Fi.
      host: "127.0.0.1",
      // wp-admin on localhost:8000 loads bot.js from here in dev (a local mu-plugin); its hot-reload socket comes
      // from that origin, which the dev server refuses unless localhost is allowed. Still bound to 127.0.0.1 only.
      allowedHosts: ["localhost"],
      hot: true,
      static: { directory: path.resolve(__dirname, "dev") },
      // The AI Agent admin dev server (localhost:3001) loads bot.js and data.js from here to draw its chat view.
      headers: { "Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin" },
    },
    optimization: {
      // Keep three.js inside hub-3d.js instead of a separate vendors file, so a plugin ships three known files.
      splitChunks: { cacheGroups: { default: false, defaultVendors: false } },
      minimizer: [new TerserPlugin({ extractComments: false, terserOptions: { format: { comments: false } } })],
    },
    performance: { hints: false },
  };
};
