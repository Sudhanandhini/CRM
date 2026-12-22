type Channel = 'email' | 'sms' | 'whatsapp';
type Message = {
  type: Channel;
  title: string;
  createdAt: string;
  user?: unknown;
  meta?: {
    status?: string; event?: string; to?: string; auto?: boolean;
    deliveredAt?: string; openedAt?: string; clickedAt?: string; bouncedAt?: string;
    unsubscribedAt?: string; autoReply?: boolean;
  };
};

const sentStatuses = ['sent', 'delivered', 'opened', 'clicked', 'bounced', 'read'];
export function isSent(message: Message) {
  return !message.meta?.event && sentStatuses.includes(message.meta?.status || '');
}

function summarize(messages: Message[], channel: Channel) {
  const channelRows = messages.filter(m => m.type === channel);
  const sent = channelRows.filter(isSent);
  const clicked = new Set(sent.filter(m => m.meta?.clickedAt || m.meta?.status === 'clicked'));
  // A credential link can be used more than once. Attribute it to the most recent
  // preceding credential email for that address, never to an OTP or team email.
  if (channel === 'email') {
    const credentials = new Map<string, Message>();
    for (const row of [...channelRows].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
      const address = row.meta?.to?.toLowerCase();
      if (!address) continue;
      if (isSent(row) && row.title.startsWith('Account Details with ')) credentials.set(address, row);
      if (row.meta?.event === 'credentialLink') {
        const message = credentials.get(address);
        if (message) clicked.add(message);
      }
    }
  }
  const opened = sent.filter(m => m.meta?.openedAt || m.meta?.status === 'opened').length;
  const delivered = sent.filter(m => m.meta?.deliveredAt || ['delivered', 'read'].includes(m.meta?.status || '')).length;
  const bounced = sent.filter(m => m.meta?.bouncedAt || m.meta?.status === 'bounced').length;
  const unsubscribed = sent.filter(m => m.meta?.unsubscribedAt).length;
  const replies = channelRows.filter(m => m.meta?.autoReply || m.meta?.event === 'autoReply').length;
  // No event from a provider is not proof of a zero rate.
  const rate = (hits: number) => hits && sent.length ? Math.round(hits * 100 / sent.length) + '%' : null;
  return {
    sent: sent.length, openRate: rate(opened), clickRate: rate(clicked.size), unsubscribeRate: rate(unsubscribed),
    delivered: delivered || (sent.length ? null : 0), bounced: bounced || (sent.length ? null : 0),
    replies: replies || (sent.length ? null : 0),
    failed: channelRows.filter(m => m.meta?.status === 'failed').length,
    automatic: sent.filter(m => m.meta?.auto || !m.user).length,
    team: sent.filter(m => !m.meta?.auto && m.user).length,
  };
}

export const communicationSummary = (messages: Message[]) => ({
  email: summarize(messages, 'email'), sms: summarize(messages, 'sms'), whatsapp: summarize(messages, 'whatsapp'),
});
