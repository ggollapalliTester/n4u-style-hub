import { createRemoteJWKSet, jwtVerify } from 'jose';
import { business, groupInvitePattern, makeReceipt } from './receipt.js';

const firebaseKeys = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
));
const pendingMessage = 'This bill has an unfinished send. Check WhatsApp Manager before retrying.';
const unknownMessage = 'WhatsApp did not confirm the send. Check WhatsApp Manager before retrying.';

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function firestoreFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, firestoreValue(value)]));
}

function firestoreValue(value) {
  if ('mapValue' in value) return firestoreFields(value.mapValue.fields);
  if ('arrayValue' in value) return (value.arrayValue.values ?? []).map(firestoreValue);
  if ('integerValue' in value) return Number(value.integerValue);
  return value.stringValue ?? value.doubleValue ?? value.booleanValue ?? null;
}

async function readDocument(project, authorization, path) {
  const base = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents`;
  const response = await fetch(`${base}/${path}`, {
    headers: { Authorization: authorization },
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 404) return null;
  if (response.status === 401 || response.status === 403) {
    throw new RequestError(403, 'The owner account does not have access to this bill.');
  }
  if (!response.ok) throw new RequestError(503, 'The shop records are temporarily unavailable.');
  return firestoreFields((await response.json()).fields);
}

async function requireOwner(request, env) {
  const authorization = request.headers.get('Authorization');
  const token = authorization?.match(/^Bearer ([^\s]+)$/)?.[1];
  if (!token) throw new RequestError(401, 'Sign in before sending a WhatsApp bill.');
  if (!env.WHATSAPP_OWNER_UID) throw new RequestError(503, 'The billing owner is not configured.');
  let verified;
  try {
    verified = await jwtVerify(token, firebaseKeys, {
      issuer: `https://securetoken.google.com/${env.FIREBASE_PROJECT}`,
      audience: env.FIREBASE_PROJECT,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'iat', 'exp', 'auth_time'],
    });
  } catch {
    throw new RequestError(401, 'Your Firebase sign-in could not be verified. Sign in again and retry.');
  }
  if (verified.payload.sub !== env.WHATSAPP_OWNER_UID || verified.payload.auth_time > Date.now() / 1000) {
    throw new RequestError(403, 'Only the shop owner can send WhatsApp bills.');
  }
  return authorization;
}

async function checkSender(env) {
  const version = env.WHATSAPP_GRAPH_VERSION;
  const id = env.WHATSAPP_PHONE_NUMBER_ID;
  if (!/^v\d+\.\d+$/.test(version ?? '') || !/^\d+$/.test(id ?? '') || !env.WHATSAPP_ACCESS_TOKEN) {
    throw new RequestError(503, 'The WhatsApp Business connection is not configured.');
  }
  const url = `https://graph.facebook.com/${version}/${id}`;
  const headers = { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` };
  const response = await fetch(`${url}?fields=display_phone_number,verified_name`, {
    headers,
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new RequestError(503, 'Meta could not verify the sender. Check the WhatsApp API credentials.');
  const profile = await response.json();
  if (profile.display_phone_number?.replace(/\D/g, '') !== business.number ||
      profile.verified_name?.trim() !== business.name) {
    throw new RequestError(409, 'Meta must verify +91 6302117572 as N4U Style Hub Nandyala before bills can be sent.');
  }
  return { url, headers };
}

async function postReceipt(connection, message, db, saleId) {
  let response;
  let result;
  try {
    response = await fetch(`${connection.url}/messages`, {
      method: 'POST',
      headers: { ...connection.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15000),
    });
    result = await response.json();
  } catch {
    throw new RequestError(503, unknownMessage);
  }
  if (!response.ok && response.status < 500 && result?.error) {
    await db.prepare("DELETE FROM bill_sends WHERE sale_id = ? AND status = 'sending'").bind(saleId).run();
    console.warn('WhatsApp rejected a bill', result.error.code, result.error.error_subcode);
    throw new RequestError(422, 'WhatsApp rejected the bill. Check the approved template and sender permissions in WhatsApp Manager.');
  }
  const messageId = result?.messages?.[0]?.id;
  if (!response.ok || !messageId) throw new RequestError(503, unknownMessage);
  await db.prepare("UPDATE bill_sends SET status = 'accepted', message_id = ? WHERE sale_id = ?")
    .bind(messageId, saleId).run();
}

async function sendBill(request, env) {
  const authorization = await requireOwner(request, env);
  const data = await request.json().catch(() => null);
  const id = data?.saleId;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || typeof data.includeInvite !== 'boolean') {
    throw new RequestError(400, 'Choose a saved bill to send.');
  }
  const previous = await env.BILL_SENDS.prepare('SELECT status FROM bill_sends WHERE sale_id = ?').bind(id).first();
  if (previous?.status === 'accepted') return 'already-accepted';
  if (previous) throw new RequestError(409, pendingMessage);

  const sale = await readDocument(env.FIREBASE_PROJECT, authorization, `sales/${id}`);
  if (!sale || !/^\d{10}$/.test(sale.phone ?? '') || !sale.lines?.length || !Number.isFinite(sale.total)) {
    throw new RequestError(422, 'A saved bill with a valid customer number and total is required.');
  }
  let invite;
  if (data.includeInvite) {
    const settings = await readDocument(env.FIREBASE_PROJECT, authorization, 'meta/settings');
    invite = settings?.waGroup ?? settings?.wa?.trim();
    if (!groupInvitePattern.test(invite ?? '')) {
      throw new RequestError(422, 'Save a valid WhatsApp group invite in Settings & Backup first.');
    }
  }
  let message;
  try {
    message = makeReceipt(sale, invite);
  } catch (error) {
    throw new RequestError(422, error.message);
  }
  const connection = await checkSender(env);
  const lock = await env.BILL_SENDS.prepare("INSERT OR IGNORE INTO bill_sends (sale_id, status) VALUES (?, 'sending')")
    .bind(id).run();
  if (!lock.meta.changes) throw new RequestError(409, pendingMessage);
  await postReceipt(connection, message, env.BILL_SENDS, id);
  return 'accepted';
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const allowed = [`https://${env.FIREBASE_PROJECT}.web.app`, `https://${env.FIREBASE_PROJECT}.firebaseapp.com`];
    const headers = { 'Cache-Control': 'no-store', 'Vary': 'Origin' };
    if (origin && !allowed.includes(origin)) return Response.json({ error: 'Origin not allowed.' }, { status: 403, headers });
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    if (new URL(request.url).pathname !== '/send-bill') {
      return Response.json({ error: 'Not found.' }, { status: 404, headers });
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: {
        ...headers,
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      } });
    }
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers });
    try {
      return Response.json({ status: await sendBill(request, env) }, { headers });
    } catch (error) {
      return Response.json({ error: error instanceof RequestError ? error.message : 'The billing service could not complete the request.' },
        { status: error instanceof RequestError ? error.status : 503, headers });
    }
  },
};
