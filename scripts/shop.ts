import { installShop, shopFolder, startShop } from '../shop/server';

/** `npm run shop:install` downloads the shop, once. `npm run shop` opens it for you to try, until Ctrl+C. */
const PORT = 8765;

async function main(): Promise<void> {
  if (process.argv[2] === 'install') {
    await installShop();
    console.log(`The shop is ready in ${shopFolder()}`);
    return;
  }
  const { url } = await startShop({ port: PORT });
  console.log(`Mosaic Market is open at ${url}. Press Ctrl+C to stop it.`);
}

main().catch((error: unknown) => {
  console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
