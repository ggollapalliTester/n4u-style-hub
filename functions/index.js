const { initializeApp } = require('firebase-admin/app');
const { FieldValue, getFirestore } = require('firebase-admin/firestore');
const { defineSecret, defineString } = require('firebase-functions/params');
const { HttpsError, onCall } = require('firebase-functions/v2/https');
const { warn } = require('firebase-functions/logger');

initializeApp();

const ownerUid = defineString('WHATSAPP_OWNER_UID');
const phoneId = defineString('WHATSAPP_PHONE_NUMBER_ID');
const graphVersion = defineString('WHATSAPP_GRAPH_VERSION', { default: 'v27.0' });
const accessToken = defineSecret('WHATSAPP_ACCESS_TOKEN');
const senderNumber = '916302117572';
const senderName = 'N4U Style Hub Nandyala';
const groupLinkPattern = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?(?:\?[\w%&=.-]+)?$/;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

function buildMessage(sale, groupLink) {
  const items = sale.lines.map(line =>
    `${line.name} × ${line.qty} = ${currency.format(line.qty * line.price)}`
  ).join('; ');
  const gst = sale.gst ? `${currency.format(sale.gst)} (${sale.gstPct}% included)` : currency.format(0);
  const values = [sale.billNo, sale.date, items, currency.format(sale.discount || 0), gst,
    currency.format(sale.total), sale.pay];
  if (groupLink) values.push(groupLink);
  const parameters = values.map(value => ({
    type: 'text',
    text: String(value ?? '').replace(/\s+/g, ' ').trim(),
  }));
  if (parameters.some(parameter => !parameter.text)) {
    throw new HttpsError('failed-precondition', 'This bill is missing information required by WhatsApp.');
  }
  if (parameters.reduce((length, parameter) => length + parameter.text.length, 0) > 800) {
    throw new HttpsError('failed-precondition', 'This bill is too long for the WhatsApp template. Print the full bill instead.');
  }
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: `91${sale.phone}`,
    type: 'template',
    template: {
      name: groupLink ? 'n4u_receipt_with_group_invite' : 'n4u_receipt',
      language: { code: 'en' },
      components: [{ type: 'body', parameters }],
    },
  };
}

exports.sendWhatsAppBill = onCall({ secrets: [accessToken], timeoutSeconds: 60 }, async ({ auth, data }) => {
  if (!auth || auth.uid !== ownerUid.value()) {
    throw new HttpsError('permission-denied', 'Only the shop owner can send WhatsApp bills.');
  }
  if (!data || typeof data.saleId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.saleId) ||
      typeof data.includeInvite !== 'boolean') {
    throw new HttpsError('invalid-argument', 'Choose a saved bill to send.');
  }

  const store = getFirestore();
  const saleRef = store.collection('sales').doc(data.saleId);
  const sendRef = store.collection('whatsappBillSends').doc(data.saleId);
  const previous = (await sendRef.get()).data();
  if (previous?.status === 'accepted') return { status: 'already-accepted' };
  if (previous) {
    throw new HttpsError('failed-precondition', 'This bill has an unfinished send. Check WhatsApp Manager before retrying.');
  }

  const id = phoneId.value();
  const version = graphVersion.value();
  if (!/^\d+$/.test(id) || !/^v\d+\.\d+$/.test(version)) {
    throw new HttpsError('failed-precondition', 'The WhatsApp Business connection is not configured correctly.');
  }
  const url = `https://graph.facebook.com/${version}/${id}`;
  const authorization = { Authorization: `Bearer ${accessToken.value()}` };
  let profile;
  try {
    const response = await fetch(`${url}?fields=display_phone_number,verified_name`, {
      headers: authorization,
      signal: AbortSignal.timeout(10000),
    });
    if (response.ok) profile = await response.json();
  } catch {
    throw new HttpsError('unavailable', 'Could not verify the WhatsApp Business sender.');
  }
  if (profile?.display_phone_number?.replace(/\D/g, '') !== senderNumber ||
      profile?.verified_name?.trim() !== senderName) {
    throw new HttpsError('failed-precondition', 'Meta must verify +91 6302117572 as N4U Style Hub Nandyala before bills can be sent.');
  }

  const prepared = await store.runTransaction(async transaction => {
    const [saleSnapshot, sendSnapshot] = await Promise.all([
      transaction.get(saleRef), transaction.get(sendRef),
    ]);
    if (sendSnapshot.exists) return { status: sendSnapshot.data().status };
    const sale = saleSnapshot.data();
    if (!sale || !/^\d{10}$/.test(sale.phone ?? '') || !sale.lines?.length) {
      throw new HttpsError('failed-precondition', 'A saved bill with a valid customer mobile number is required.');
    }
    let groupLink;
    if (data.includeInvite) {
      const settings = (await transaction.get(store.doc('meta/settings'))).data();
      groupLink = settings?.waGroup ?? settings?.wa?.trim();
      if (!groupLinkPattern.test(groupLink ?? '')) {
        throw new HttpsError('failed-precondition', 'Save a valid WhatsApp group invite in Settings & Backup first.');
      }
    }
    const message = buildMessage(sale, groupLink);
    transaction.create(sendRef, { status: 'sending', startedAt: FieldValue.serverTimestamp() });
    return { message };
  });
  if (prepared.status === 'accepted') return { status: 'already-accepted' };
  if (prepared.status) {
    throw new HttpsError('failed-precondition', 'This bill has an unfinished send. Check WhatsApp Manager before retrying.');
  }

  let response;
  let result;
  try {
    response = await fetch(`${url}/messages`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify(prepared.message),
      signal: AbortSignal.timeout(15000),
    });
    result = await response.json();
  } catch {
    throw new HttpsError('unavailable', 'WhatsApp did not confirm the send. Check WhatsApp Manager before retrying.');
  }
  if (!response.ok && response.status < 500 && result?.error) {
    warn('WhatsApp rejected a bill', { code: result.error.code, subcode: result.error.error_subcode });
    await sendRef.delete();
    throw new HttpsError('failed-precondition', 'WhatsApp rejected the bill. Check the sender permissions and template in WhatsApp Manager.');
  }
  if (!response.ok || !result?.messages?.[0]?.id) {
    throw new HttpsError('unavailable', 'WhatsApp did not confirm the send. Check WhatsApp Manager before retrying.');
  }
  await sendRef.update({
    status: 'accepted',
    messageId: result.messages[0].id,
    acceptedAt: FieldValue.serverTimestamp(),
  });
  return { status: 'accepted' };
});
