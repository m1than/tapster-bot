import crypto from 'k6/crypto';
import encoding from 'k6/encoding';

export function generateMockInitData(userId, botToken) {
  const user = JSON.stringify({
    id: userId,
    first_name: `User${userId}`,
    username: `user${userId}`,
  });
  const authDate = Math.floor(Date.now() / 1000);

  // Build params manually (k6 has no URLSearchParams)
  const params = {
    auth_date: authDate.toString(),
    query_id: `test_${userId}_${Date.now()}`,
    user: user,
  };

  // Sort keys alphabetically and build data_check_string
  const sortedKeys = Object.keys(params).sort();
  const dataCheckString = sortedKeys.map((k) => `${k}=${params[k]}`).join('\n');

  // HMAC: secret = HMAC-SHA256("WebAppData", botToken) as raw bytes
  const secretKeyHex = crypto.hmac('sha256', 'WebAppData', botToken, 'hex');
  // Convert hex to binary for use as key
  const secretKeyBytes = hexToBytes(secretKeyHex);
  const hash = crypto.hmac('sha256', String.fromCharCode(...secretKeyBytes), dataCheckString, 'hex');

  // Build query string
  const parts = sortedKeys.map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`);
  parts.push(`hash=${hash}`);
  return parts.join('&');
}

function hexToBytes(hex) {
  const bytes = [];
  for (let i = 0; i < hex.length; i += 2) {
    bytes.push(parseInt(hex.substring(i, i + 2), 16));
  }
  return bytes;
}
