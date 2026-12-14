export const business = { name: 'N4U Style Hub Nandyala', number: '916302117572' };
export const groupInvitePattern = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+\/?(?:\?[\w%&=.-]+)?$/;
const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function makeReceipt(sale, groupInvite) {
  const items = sale.lines.map(line =>
    `${line.name} × ${line.qty} = ${currency.format(line.qty * line.price)}`
  ).join('; ');
  const gst = sale.gst ? `${currency.format(sale.gst)} (${sale.gstPct}% included)` : currency.format(0);
  const values = [sale.billNo, sale.date, items, currency.format(sale.discount || 0),
    gst, currency.format(sale.total), sale.pay];
  if (groupInvite) values.push(groupInvite);
  const parameters = values.map(value => ({ type: 'text', text: String(value ?? '').replace(/\s+/g, ' ').trim() }));
  if (parameters.some(({ text }) => !text)) throw new Error('This bill is missing information required by WhatsApp.');
  if (parameters.reduce((size, { text }) => size + text.length, 0) > 800) {
    throw new Error('This bill is too long for the WhatsApp template. Print the full bill instead.');
  }
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: `91${sale.phone}`,
    type: 'template',
    template: {
      name: groupInvite ? 'n4u_receipt_with_group_invite' : 'n4u_receipt',
      language: { code: 'en' },
      components: [{ type: 'body', parameters }],
    },
  };
}
