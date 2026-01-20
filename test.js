import { test } from 'node:test';
import assert from 'node:assert';
import { getBestRelays } from './index.js';

test('getBestRelays returns an array', async () => {
  const relays = await getBestRelays({
    relays: ['wss://relay.damus.io'],
    timeout: 5000,
    maxRelays: 1
  });
  
  assert(Array.isArray(relays), 'Should return an array');
});

test('getBestRelays returns relay objects with required properties', async () => {
  const relays = await getBestRelays({
    relays: ['wss://relay.damus.io'],
    timeout: 5000,
    maxRelays: 1
  });
  
  if (relays.length > 0) {
    const relay = relays[0];
    assert(typeof relay.url === 'string', 'Should have url');
    assert(typeof relay.writable === 'boolean', 'Should have writable');
    assert(typeof relay.readable === 'boolean', 'Should have readable');
    assert(typeof relay.latency === 'number', 'Should have latency');
    assert(typeof relay.errors === 'number', 'Should have errors');
    assert(typeof relay.score === 'number', 'Should have score');
  }
});

test('getBestRelays filters by requirements', async () => {
  const relays = await getBestRelays({
    relays: ['wss://relay.damus.io', 'wss://relay.nostr.band'],
    timeout: 5000,
    requireWritable: true,
    requireReadable: true,
    maxRelays: 10
  });
  
  // Only check if we got results - empty array is valid if no relays meet requirements
  relays.forEach(relay => {
    assert(relay.writable === true, 'All relays should be writable when required');
    assert(relay.readable === true, 'All relays should be readable when required');
  });
});

test('getBestRelays sorts by score', async () => {
  const relays = await getBestRelays({
    relays: ['wss://relay.damus.io', 'wss://relay.nostr.band'],
    timeout: 5000,
    maxRelays: 10
  });
  
  for (let i = 1; i < relays.length; i++) {
    assert(
      relays[i - 1].score >= relays[i].score,
      'Relays should be sorted by score descending'
    );
  }
});

test('getBestRelays respects maxRelays limit', async () => {
  const maxRelays = 2;
  const relays = await getBestRelays({
    relays: ['wss://relay.damus.io', 'wss://relay.nostr.band', 'wss://nostr.wine'],
    timeout: 5000,
    maxRelays
  });
  
  assert(relays.length <= maxRelays, `Should return at most ${maxRelays} relays`);
});

test('getBestRelays handles invalid relay URLs gracefully', async () => {
  const relays = await getBestRelays({
    relays: ['wss://invalid-relay-that-does-not-exist.example.com'],
    timeout: 2000,
    requireWritable: false,
    requireReadable: false,
    maxRelays: 1
  });
  
  // Should not throw and return results (even if empty or with errors)
  assert(Array.isArray(relays), 'Should return array even with invalid relays');
});
