// Inside the runner, which has no network: passes what the browser sends to the proxy's socket.
import net from 'node:net';

net.createServer((client) => {
  const proxy = net.connect('/proxy/proxy.sock');
  client.on('error', () => proxy.destroy()).on('close', () => proxy.destroy());
  proxy.on('error', () => client.destroy()).on('close', () => client.destroy());
  client.pipe(proxy).pipe(client);
}).listen(3128, '127.0.0.1');
