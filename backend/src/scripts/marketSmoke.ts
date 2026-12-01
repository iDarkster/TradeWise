import './loadEnv.js';
import { getMarketDataProvider } from '../modules/trading-core/services/marketData/providers/index.js';

async function main(): Promise<void> {
  const provider = getMarketDataProvider();
  const symbols = ['RELIANCE.NS', 'TCS.NS', 'INFY.NS', '^NSEI'];
  console.log(`Smoke testing provider "${provider.name}" for ${symbols.length} symbols...`);

  const quotes = await provider.getQuotes(symbols);
  for (const q of quotes) {
    console.log(
      `${q.providerSymbol}: price=${q.price} asOf=${q.providerTime?.toISOString?.() ?? q.providerTime} marketState=${q.marketState}`,
    );
  }

  if (quotes.length !== symbols.length) {
    console.error(`Expected ${symbols.length} quotes, got ${quotes.length}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('Market smoke failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});