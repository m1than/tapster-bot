import http from 'k6/http';
import ws from 'k6/ws';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import { BASE_URL, WS_URL, thresholds, stages } from '../config.js';
import { generateMockInitData } from '../helpers/telegram-mock.js';

const BOT_TOKEN = __ENV.BOT_TOKEN || 'test:bot-token';
const SCENARIO = __ENV.SCENARIO || 'smoke';
const USER_COUNT = parseInt(__ENV.USER_COUNT || '50', 10);
const LISTEN_DURATION = parseInt(__ENV.LISTEN_DURATION || '30000', 10);

const leaderboardReceived = new Counter('leaderboard_updates_received');
const leaderboardLatency = new Trend('leaderboard_update_latency', true);

export const options = {
  stages: stages[SCENARIO] || stages.smoke,
  thresholds: {
    ...thresholds,
    leaderboard_updates_received: ['count>0'],
    leaderboard_update_latency: ['p(95)<3000'],
  },
};

export function setup() {
  const tokens = [];

  for (let i = 1; i <= USER_COUNT; i++) {
    const initData = generateMockInitData(i, BOT_TOKEN);

    const res = http.post(`${BASE_URL}/auth/telegram`, JSON.stringify({ initData }), {
      headers: { 'Content-Type': 'application/json' },
    });

    const success = check(res, {
      'auth status 200': (r) => r.status === 200,
    });

    if (success) {
      tokens.push(JSON.parse(res.body).token);
    }

    if (i % 10 === 0) {
      sleep(0.1);
    }
  }

  console.log(`Setup complete: authenticated ${tokens.length}/${USER_COUNT} users`);
  return { tokens };
}

export default function (data) {
  const { tokens } = data;
  if (tokens.length === 0) {
    console.error('No tokens available, skipping');
    return;
  }

  const token = tokens[(__VU - 1) % tokens.length];
  const url = `${WS_URL}?token=${token}`;

  const res = ws.connect(url, {}, function (socket) {
    let lastUpdate = Date.now();

    socket.on('open', () => {
      lastUpdate = Date.now();

      socket.setTimeout(() => {
        socket.close();
      }, LISTEN_DURATION);
    });

    socket.on('message', (rawData) => {
      const now = Date.now();
      const msg = JSON.parse(rawData);

      if (msg.type === 'leaderboard' || msg.type === 'leaderboard:update') {
        const latency = now - lastUpdate;
        leaderboardLatency.add(latency);
        leaderboardReceived.add(1);
        lastUpdate = now;

        check(msg, {
          'leaderboard has entries': (m) =>
            m.data !== undefined || m.entries !== undefined || m.leaderboard !== undefined,
          'leaderboard update within 3s': () => latency < 3000,
        });
      }

      check(msg, {
        'message has type': (m) => m.type !== undefined,
      });
    });

    socket.on('error', (e) => {
      console.error('WS error:', e.error());
    });
  });

  check(res, {
    'ws status 101': (r) => r && r.status === 101,
  });
}
