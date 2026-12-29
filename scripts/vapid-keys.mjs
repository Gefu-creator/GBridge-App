// Prints a fresh VAPID key pair for GBridge device alerts (Web Push).
// Set them on the Convex deployment — they are never committed:
//   npx convex env set VAPID_PUBLIC_KEY <public>
//   npx convex env set VAPID_PRIVATE_KEY <private>
//   npx convex env set VAPID_SUBJECT mailto:<an address you monitor>
import { generateKeyPairSync } from 'node:crypto';

const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });
const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);

console.log('VAPID_PUBLIC_KEY=' + raw.toString('base64url'));
console.log('VAPID_PRIVATE_KEY=' + priv.d);
console.log('\nKeep the private key secret. Set both with `npx convex env set`, plus VAPID_SUBJECT=mailto:you@yourdomain.');
