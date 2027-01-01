module.exports = {
  /**
   * Kept from before the rename to AceDeck: the MSI upgrade code comes from it, so a new installer replaces an
   * installed Freeter-SWH. D86.
   */
  appId: 'io.freeter.app.swh',
  productName: 'AceDeck',
  artifactName: '${productName}-${version}-${os}-${arch}.${ext}',
  files: [{
    from: './build',
    to: './'
  }, {
    from: './',
    to: './',
    filter: ['package.json']
  }],
  /**
   * node-pty is an N-API module, and Electron loads the binary that `yarn install` got. A rebuild fails on Windows
   * (winpty). D75.
   */
  npmRebuild: false,
  win: {
    target: [
      {
        target: 'msi',
        arch: ['x64']
      },
      {
        target: 'zip',
        arch: ['x64']
      }
    ],
    icon: 'resources/win32/freeter.ico',
    publish: ['github'],
  },
  linux: {
    target: [
      {
        target: 'tar.xz',
        arch: ['x64']
      }
    ],
    icon: 'resources/linux/freeter-icons',
    publish: ['github'],
  }
}
