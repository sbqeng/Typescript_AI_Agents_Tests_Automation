// Inside the runner, which has no network: passes what the test sends to the sockets of the proxy
// and of the shops.
import net from 'node:net';

const passOn = (port, socket) => net.createServer((client) => {
  const target = net.connect(socket);
  client.on('error', () => target.destroy()).on('close', () => target.destroy());
  target.on('error', () => client.destroy()).on('close', () => client.destroy());
  client.pipe(target).pipe(client);
}).listen(port, '127.0.0.1');

passOn(3128, '/proxy/proxy.sock');
passOn(8800, '/shops/0.sock');
passOn(8801, '/shops/1.sock');
