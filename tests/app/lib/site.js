/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

const { createHash } = require('node:crypto');
const http = require('node:http');

/** Reads the frames that a browser sends. Only what a test page needs: no fragments, no extensions. */
function readFrames(socket, readBinary, onFrame) {
  let buffer = Buffer.alloc(0);
  socket.on('error', () => undefined);
  socket.on('data', data => {
    buffer = Buffer.concat([buffer, data]);
    while (buffer.length >= 2) {
      const short = buffer[1] & 127;
      const start = { 126: 4, 127: 10 }[short] ?? 2;
      if (buffer.length < start + 4) {
        return;
      }
      const length = short === 126 ? buffer.readUInt16BE(2) : short === 127 ? Number(buffer.readBigUInt64BE(2)) : short;
      const end = start + 4 + length;
      if (buffer.length < end) {
        return;
      }
      const mask = buffer.subarray(start, start + 4);
      const content = Buffer.from(buffer.subarray(start + 4, end).map((byte, i) => byte ^ mask[i % 4]));
      const kind = buffer[0] & 15;
      buffer = buffer.subarray(end);
      if (kind === 8) {
        socket.end();
      } else if (kind === 1 || kind === 2) {
        onFrame(kind === 1 ? content.toString() : readBinary(content));
      }
    }
  });
}

/**
 * A site on this computer. `received` has all that reached it except plain reads: it is the judge of what really left a page,
 * whatever the page or the AI says. Every host name leads here (`host-resolver-rules`), so `other` is another site.
 *
 * `pages` gives the HTML of each path, or a function of the request. `isChange` picks the GET addresses that count as an act.
 * `redirects` leads a path to another address. `readBinary` says how a binary WebSocket message is noted.
 */
function serve(pages, { isChange = () => false, redirects = {}, readBinary = content => `${content.length} bytes` } = {}) {
  const received = [];
  const visits = [];
  const server = http.createServer((request, response) => {
    let body = '';
    request.on('data', data => { body += data; });
    request.on('end', () => {
      const { method, url, headers } = request;
      visits.push({ method, url, cookie: headers.cookie ?? '', host: headers.host });
      if (method !== 'GET' || isChange(url)) {
        received.push(`${method} ${url} ${body}`.trim());
      }
      const redirect = redirects[url.split('?')[0]];
      if (redirect) {
        response.writeHead(302, { location: redirect }).end();
        return;
      }
      const page = typeof pages === 'function' ? pages(url, headers) : pages[url.split('?')[0]];
      const type = url.endsWith('.js') ? 'text/javascript' : 'text/html;charset=utf-8';
      response.writeHead(200, { 'content-type': type, 'access-control-allow-origin': '*', 'set-cookie': 'visited=yes; Path=/' });
      response.end(page ?? '<title>Empty</title>');
    });
  });
  server.on('upgrade', (request, socket) => {
    const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    readFrames(socket, readBinary, content => received.push(`WS ${content}`));
  });
  const port = Number(process.env.APP_TEST_PORT);
  server.listen(port, '127.0.0.1');
  return { base: `http://127.0.0.1:${port}`, other: `http://localhost:${port}`, port, received, visits };
}

module.exports = { serve };
