import WebSocket from 'ws';
import { generateSecretKey, getPublicKey, finalizeEvent, verifyEvent } from 'nostr-tools/pure';

/**
 * Default list of popular Nostr relays to test
 */
const DEFAULT_RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.nostr.band',
  'wss://nostr.wine',
  'wss://relay.snort.social',
  'wss://nos.lol',
  'wss://relay.current.fyi',
  'wss://nostr.mom',
  'wss://relay.nostr.info',
  'wss://relay.primal.net',
  'wss://nostr-pub.wellorder.net'
];

/**
 * Test a single relay's capabilities
 * @param {string} relayUrl - WebSocket URL of the relay
 * @param {object} options - Test options
 * @returns {Promise<object>} Test results with scores and metrics
 */
async function testRelay(relayUrl, options = {}) {
  const {
    timeout = 5000,
    testPublish = true,
    testSubscribe = true
  } = options;

  const result = {
    url: relayUrl,
    writable: false,
    readable: false,
    latency: Infinity,
    errors: 0,
    score: 0,
    details: {}
  };

  let ws;
  const startTime = Date.now();

  try {
    // Connect to relay
    ws = await connectWithTimeout(relayUrl, timeout);
    const connectLatency = Date.now() - startTime;
    result.details.connectLatency = connectLatency;

    // Test readability (subscribe)
    if (testSubscribe) {
      const subscribeResult = await testSubscription(ws, timeout);
      result.readable = subscribeResult.success;
      result.details.subscribeLatency = subscribeResult.latency;
      if (!subscribeResult.success) {
        result.errors++;
      }
    }

    // Test writeability (publish)
    if (testPublish) {
      const publishResult = await testPublish_Internal(ws, timeout);
      result.writable = publishResult.success;
      result.details.publishLatency = publishResult.latency;
      if (!publishResult.success) {
        result.errors++;
      }
    }

    // Calculate average latency
    const latencies = [
      connectLatency,
      result.details.subscribeLatency,
      result.details.publishLatency
    ].filter(l => l !== undefined && l < Infinity);
    
    result.latency = latencies.length > 0 
      ? latencies.reduce((a, b) => a + b, 0) / latencies.length 
      : Infinity;

    // Calculate score (higher is better)
    result.score = calculateScore(result);

  } catch (error) {
    result.errors++;
    result.details.error = error.message;
  } finally {
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
    }
  }

  return result;
}

/**
 * Connect to WebSocket with timeout
 */
function connectWithTimeout(url, timeout) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.close();
      reject(new Error('Connection timeout'));
    }, timeout);

    ws.on('open', () => {
      clearTimeout(timer);
      resolve(ws);
    });

    ws.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

/**
 * Test subscription capability (readability)
 */
function testSubscription(ws, timeout) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    const subId = 'test-' + Math.random().toString(36).substring(7);
    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve({ success: false, latency: Infinity });
      }
    }, timeout);

    const onMessage = (data) => {
      try {
        const message = JSON.parse(data.toString());
        
        // Looking for EOSE (End of Stored Events) or EVENT response
        if (message[0] === 'EOSE' && message[1] === subId) {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            ws.off('message', onMessage);
            
            // Send CLOSE to clean up subscription
            ws.send(JSON.stringify(['CLOSE', subId]));
            
            resolve({
              success: true,
              latency: Date.now() - startTime
            });
          }
        }
      } catch (error) {
        // Ignore parse errors
      }
    };

    ws.on('message', onMessage);

    // Send subscription request
    const req = ['REQ', subId, { kinds: [1], limit: 1 }];
    ws.send(JSON.stringify(req));
  });
}

/**
 * Test publish capability (writeability)
 */
function testPublish_Internal(ws, timeout) {
  return new Promise((resolve) => {
    const startTime = Date.now();
    let resolved = false;

    const timer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve({ success: false, latency: Infinity });
      }
    }, timeout);

    // Generate a test event
    const sk = generateSecretKey();
    const pk = getPublicKey(sk);
    
    const event = {
      kind: 1,
      created_at: Math.floor(Date.now() / 1000),
      tags: [],
      content: 'Test message from nostrrelays library',
      pubkey: pk
    };

    const signedEvent = finalizeEvent(event, sk);

    const onMessage = (data) => {
      try {
        const message = JSON.parse(data.toString());
        
        // Looking for OK response with NIP-20
        if (message[0] === 'OK' && message[1] === signedEvent.id) {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            ws.off('message', onMessage);
            
            const accepted = message[2] === true;
            resolve({
              success: accepted,
              latency: Date.now() - startTime,
              reason: message[3] || ''
            });
          }
        }
      } catch (error) {
        // Ignore parse errors
      }
    };

    ws.on('message', onMessage);

    // Send event
    ws.send(JSON.stringify(['EVENT', signedEvent]));
  });
}

/**
 * Calculate relay score based on test results
 * Higher score is better
 */
function calculateScore(result) {
  let score = 0;

  // Writable relays get priority
  if (result.writable) score += 100;
  
  // Readable relays are important
  if (result.readable) score += 50;

  // Low latency is good (subtract latency in seconds)
  if (result.latency < Infinity) {
    score -= result.latency / 1000;
  } else {
    score -= 100; // Penalty for infinite latency
  }

  // Penalize errors
  score -= result.errors * 20;

  return Math.max(0, score);
}

/**
 * Get the best Nostr relays for pub/sub
 * @param {object} options - Configuration options
 * @param {string[]} options.relays - Array of relay URLs to test (defaults to popular relays)
 * @param {number} options.timeout - Timeout for each test in ms (default: 5000)
 * @param {number} options.maxRelays - Maximum number of relays to return (default: 10)
 * @param {boolean} options.requireWritable - Only return writable relays (default: true)
 * @param {boolean} options.requireReadable - Only return readable relays (default: true)
 * @param {boolean} options.parallel - Test relays in parallel (default: true)
 * @returns {Promise<object[]>} Ordered list of best relays with test results
 */
export async function getBestRelays(options = {}) {
  const {
    relays = DEFAULT_RELAYS,
    timeout = 5000,
    maxRelays = 10,
    requireWritable = true,
    requireReadable = true,
    parallel = true
  } = options;

  const testOptions = { timeout };

  // Test all relays
  let results;
  if (parallel) {
    results = await Promise.all(
      relays.map(relay => testRelay(relay, testOptions))
    );
  } else {
    results = [];
    for (const relay of relays) {
      results.push(await testRelay(relay, testOptions));
    }
  }

  // Filter based on requirements
  let filtered = results;
  if (requireWritable) {
    filtered = filtered.filter(r => r.writable);
  }
  if (requireReadable) {
    filtered = filtered.filter(r => r.readable);
  }

  // Sort by score (highest first)
  filtered.sort((a, b) => b.score - a.score);

  // Return top N relays
  return filtered.slice(0, maxRelays);
}

export default getBestRelays;
