export const BASE_URL = __ENV.BASE_URL || "http://localhost:80";
export const WS_URL = __ENV.WS_URL || "ws://localhost:80/ws";

export const thresholds = {
  ws_connecting: ["p(95)<1000"],
  ws_msgs_sent: ["rate>100"],
  ws_msgs_received: ["rate>100"],
  checks: ["rate>0.99"],
};

export const stages = {
  smoke: [
    { duration: "30s", target: 10 },
    { duration: "1m", target: 10 },
    { duration: "30s", target: 0 },
  ],
  load: [
    { duration: "1m", target: 1000 },
    { duration: "3m", target: 1000 },
    { duration: "1m", target: 5000 },
    { duration: "3m", target: 5000 },
    { duration: "1m", target: 0 },
  ],
  stress: [
    { duration: "1m", target: 1000 },
    { duration: "2m", target: 5000 },
    { duration: "2m", target: 10000 },
    { duration: "1m", target: 0 },
  ],
  // Scaled scenarios — designed for horizontally scaled deployments (3+ API replicas)
  "scale-20k": [
    { duration: "1m", target: 5000 },
    { duration: "2m", target: 10000 },
    { duration: "3m", target: 20000 },
    { duration: "2m", target: 20000 },
    { duration: "1m", target: 0 },
  ],
  "scale-30k": [
    { duration: "1m", target: 5000 },
    { duration: "2m", target: 15000 },
    { duration: "2m", target: 25000 },
    { duration: "3m", target: 30000 },
    { duration: "1m", target: 0 },
  ],
};
