import http from "k6/http";
import { check, sleep } from "k6";
import { thresholds, stages } from "../config.js";
import { connectAndClick } from "../helpers/ws-client.js";

const BASE_URL = __ENV.BASE_URL || "http://localhost:3000";
const WS_URL = __ENV.WS_URL || "ws://localhost:3000/ws";
const SCENARIO = __ENV.SCENARIO || "smoke";
const USER_COUNT = parseInt(__ENV.USER_COUNT || "50", 10);
const CLICK_DURATION = parseInt(__ENV.CLICK_DURATION || "10000", 10);

export const options = {
  stages: stages[SCENARIO] || stages.smoke,
  thresholds,
};

export function setup() {
  const tokens = [];

  for (let i = 1; i <= USER_COUNT; i++) {
    const payload = JSON.stringify({
      userId: i,
      username: `user_${i}`,
      firstName: `User ${i}`,
    });

    const res = http.post(`${BASE_URL}/auth/test`, payload, {
      headers: { "Content-Type": "application/json" },
    });

    const success = check(res, {
      "auth status 200": (r) => r.status === 200,
    });

    if (success) {
      try {
        tokens.push(JSON.parse(res.body).token);
      } catch (e) {
        console.error(
          `Failed to parse auth response for user ${i}: ${res.body}`,
        );
      }
    } else {
      console.error(
        `Auth failed for user ${i}: status=${res.status} body=${res.body}`,
      );
    }

    if (i % 10 === 0) {
      sleep(0.1);
    }
  }

  console.log(
    `Setup complete: authenticated ${tokens.length}/${USER_COUNT} users`,
  );
  return { tokens };
}

export default function (data) {
  const { tokens } = data;
  if (tokens.length === 0) {
    console.error("No tokens available, skipping");
    return;
  }

  const token = tokens[(__VU - 1) % tokens.length];
  connectAndClick(WS_URL, token, CLICK_DURATION);
}
