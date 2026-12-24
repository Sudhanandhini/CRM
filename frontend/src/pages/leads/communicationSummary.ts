type Channel = 'email' | 'sms' | 'whatsapp';
type Message = { type: Channel; meta?: { status?: string; event?: string } };

const sentStatuses = ['sent', 'delivered', 'opened', 'clicked', 'bounced', 'read'];
export function isSent(message: Message) {
  return !message.meta?.event && sentStatuses.includes(message.meta?.status || '');
}

function summarize(messages: Message[], channel: Channel) {
  const rows = messages.filter(m => m.type === channel && !m.meta?.event);
  return {
    sent: rows.filter(isSent).length,
    failed: rows.filter(m => m.meta?.status === 'failed').length,
    drafts: rows.filter(m => m.meta?.status === 'draft').length,
  };
}

export const communicationSummary = (messages: Message[]) => ({
  email: summarize(messages, 'email'), sms: summarize(messages, 'sms'), whatsapp: summarize(messages, 'whatsapp'),
});
