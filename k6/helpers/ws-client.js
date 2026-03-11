import ws from "k6/ws";
import { check } from "k6";

function uuidv4() {
  const hex = "0123456789abcdef";
  let uuid = "";
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) {
      uuid += "-";
    } else if (i === 14) {
      uuid += "4";
    } else if (i === 19) {
      uuid += hex[(Math.random() * 4) | 8];
    } else {
      uuid += hex[(Math.random() * 16) | 0];
    }
  }
  return uuid;
}

export function connectAndClick(wsUrl, token, duration) {
  const url = `${wsUrl}?token=${token}`;

  const res = ws.connect(url, {}, function (socket) {
    socket.on("open", () => {
      const interval = setInterval(() => {
        const batch = JSON.stringify({
          type: "click:batch",
          batchId: uuidv4(),
          clicks: Math.floor(Math.random() * 10) + 1,
        });
        socket.send(batch);
      }, 300);

      socket.setTimeout(() => {
        clearInterval(interval);
        socket.close();
      }, duration);
    });

    socket.on("message", (data) => {
      const msg = JSON.parse(data);
      check(msg, {
        "has type": (m) => m.type !== undefined,
      });
    });

    socket.on("error", (e) => {
      console.error("WS error:", e.error());
    });
  });

  check(res, {
    "ws status 101": (r) => r && r.status === 101,
  });
}
