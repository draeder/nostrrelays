import { getBestRelays } from './index.js';

console.log('Testing Nostr relays...\n');

// Test with default options
const relays = await getBestRelays({
  timeout: 8000,
  maxRelays: 5
});

console.log(`Found ${relays.length} best relays:\n`);

relays.forEach((relay, index) => {
  console.log(`${index + 1}. ${relay.url}`);
  console.log(`   Score: ${relay.score.toFixed(2)}`);
  console.log(`   Writable: ${relay.writable}`);
  console.log(`   Readable: ${relay.readable}`);
  console.log(`   Latency: ${relay.latency.toFixed(0)}ms`);
  console.log(`   Errors: ${relay.errors}`);
  console.log('');
});

// Just get URLs
console.log('Best relay URLs:');
console.log(relays.map(r => r.url));
