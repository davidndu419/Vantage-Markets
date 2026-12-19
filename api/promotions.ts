import type { IncomingMessage, ServerResponse } from 'node:http';
import { getAuth } from 'firebase-admin/auth';
import { adminDb } from './_lib/firebaseAdmin.js';
import { getPromotionFeed } from './_lib/promotionFeed.js';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'application/json');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.writeHead(405).end();
    return;
  }
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
  let uid: string;
  try {
    if (!token) throw new Error('Missing token');
    uid = (await getAuth().verifyIdToken(token, true)).uid;
  } catch {
    res.writeHead(401).end(JSON.stringify({ error: 'Authentication required.' }));
    return;
  }
  try {
    const after = new URL(req.url || '/', 'http://localhost').searchParams.get('after');
    if (after !== null && (!after || after.includes('/') || Buffer.byteLength(after) > 1500)) {
      res.writeHead(400).end(JSON.stringify({ error: 'Invalid page cursor.' }));
      return;
    }
    res.end(JSON.stringify(await getPromotionFeed(adminDb, uid, after)));
  } catch {
    res.writeHead(503).end(JSON.stringify({ error: 'Unable to load promotions.' }));
  }
}
