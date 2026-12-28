// The sandbox's only way out: it opens a connection to a site in allowed_sites.txt and refuses the
// rest. It passes encrypted traffic through, so it sees which site is asked for, not what is sent.
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';

const allowed = new Set(
  fs.readFileSync(new URL('allowed_sites.txt', import.meta.url), 'utf8')
    .split('\n').map((line) => line.trim().toLowerCase()).filter((line) => line && !line.startsWith('#')),
);

/** Each site once, so a test can't fill the log. */
const logged = new Set();
function log(verdict, site) {
  const line = `${verdict} ${JSON.stringify(site.slice(0, 200))}`;
  if (logged.has(line) || logged.size >= 200) return;
  logged.add(line);
  console.log(line);
}

const server = http.createServer((request, response) => {
  // Plain http:// requests. Every allowed site uses https, which arrives as CONNECT below.
  log('refused', request.url ?? '');
  response.writeHead(403).end('The sandbox allows only https sites in sandbox/allowed_sites.txt\n');
});

server.on('connect', (request, client, head) => {
  client.on('error', () => {});
  const site = (request.url ?? '').toLowerCase();
  if (!allowed.has(site)) {
    log('refused', site);
    client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    return;
  }
  log('allowed', site);
  const [host, port] = site.split(':');
  let connected = false;
  // Node gives each address of a site 500 ms or less, which is too short over a slow network or a VPN.
  const upstream = net.connect({ host, port: Number(port), autoSelectFamilyAttemptTimeout: 10_000 }, () => {
    connected = true;
    client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    upstream.write(head);
    upstream.pipe(client).pipe(upstream);
  });
  upstream.on('error', (error) => {
    if (connected) return client.destroy();
    log('failed', `${site} ${error.code}`);
    client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
  });
  client.on('close', () => upstream.destroy());
});

const socket = process.argv[2];
server.listen(socket, () => console.log('listening'));
