/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const fs = require('fs');
const path = require('path');
const webpack = require('webpack');
const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin');
const ForkTsCheckerWebpackPlugin = require('fork-ts-checker-webpack-plugin');

const configFile = path.join(__dirname, 'src', 'main', 'tsconfig.json');
const configFileObj = require(configFile);
const egoBrowserDir = path.join(__dirname, 'vendor', 'ego-browser');
const isProd = process.env.NODE_ENV === 'production';
const isDev = !isProd;

module.exports = {
  mode: isProd ? 'production' : 'development',
  devtool: isProd ? undefined : 'source-map',
  entry: {
    main: path.join(__dirname, 'src', 'main', 'index.ts'),
    egoWorker: path.join(__dirname, 'src', 'main', 'infra', 'webpageAi', 'egoWorker.ts'),
  },
  output: {
    path: path.join(__dirname, 'build'),
    filename: '[name].js'
  },
  resolve: {
    extensions: ['.ts', '.js'],
    extensionAlias: {
      '.js': ['.js', '.ts'],
    },
    alias: {
      acorn$: path.join(egoBrowserDir, 'acorn.js'),
      '@ego-browser$': path.join(egoBrowserDir, 'index.js'),
      '@ego-browser-guide$': path.join(egoBrowserDir, 'guide.md'),
    },
    plugins: [new TsconfigPathsPlugin({
      configFile
    })]
  },
  target: 'electron-main',
  externals: {
    'node-pty': 'commonjs node-pty',
  },
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: [
          {
            loader: 'swc-loader',
            options: {
              jsc: {
                target: configFileObj.compilerOptions.target.toLowerCase(),
              },
            },
          },
        ],
        exclude: /node_modules/,
      },
      {
        test: /\.md$/,
        type: 'asset/source',
      }
    ]
  },
  plugins: [
    new webpack.EnvironmentPlugin({
      NODE_ENV: 'development',
    }),
    new webpack.DefinePlugin({
      'import.meta.url': JSON.stringify('file:///ego-browser'),
    }),
    new webpack.BannerPlugin({
      banner: `/*! ego-browser, https://github.com/citrolabs/ego-lite\n\n${fs.readFileSync(path.join(egoBrowserDir, 'LICENSE'), 'utf8')}*/`,
      raw: true,
    }),
    isDev && new ForkTsCheckerWebpackPlugin({ typescript: { configFile } }),
  ],
  node: {
    __dirname: false,
    __filename: false,
  }
}
