/**
 * What happened to an email the backend was asked to send (see EmailDelivery in the
 * backend's lab_portal.service.ts). The screen reports this instead of assuming the
 * email went out.
 */
export type EmailDelivery = 'sent' | 'failed' | 'not_configured' | 'not_requested';

const DELIVERIES: readonly EmailDelivery[] = ['sent', 'failed', 'not_configured', 'not_requested'];

/** Reads `email_delivery` from a response body (also when wrapped in `data`). */
export function readEmailDelivery(body: unknown): EmailDelivery | null {
  const read = (value: unknown): EmailDelivery | null => {
    if (!value || typeof value !== 'object') return null;
    const found = (value as { email_delivery?: unknown }).email_delivery;
    return DELIVERIES.includes(found as EmailDelivery) ? (found as EmailDelivery) : null;
  };
  return read(body) ?? read((body as { data?: unknown } | null)?.data);
}

export interface Notice {
  type: 'success' | 'warning' | 'error';
  text: string;
}

/**
 * The message after an action that may also send an email, e.g. "Client portal
 * created" + "invitation email". Success is claimed for the email only when the
 * backend says it was sent.
 */
export function actionWithEmailNotice(
  done: string,
  emailName: string,
  delivery: EmailDelivery | null,
): Notice {
  switch (delivery) {
    case 'sent':
      return { type: 'success', text: `${done} and the ${emailName} was sent.` };
    case 'failed':
      return {
        type: 'warning',
        text: `${done}, but the ${emailName} could not be sent. Share the login details another way, or resend the invitation later.`,
      };
    case 'not_configured':
      return {
        type: 'warning',
        text: `${done}, but no ${emailName} was sent: email is not set up on the server.`,
      };
    default:
      return { type: 'success', text: `${done}.` };
  }
}

/** The message after "Resend invitation", where the email is the whole action. */
export function resendNotice(delivery: EmailDelivery | null, recipient?: string): Notice {
  const to = recipient ? ` to ${recipient}` : '';
  switch (delivery) {
    case 'failed':
      return {
        type: 'error',
        text: `The invitation email could not be sent${to}. Please try again later.`,
      };
    case 'not_configured':
      return {
        type: 'error',
        text: 'No invitation email was sent: email is not set up on the server.',
      };
    case 'sent':
      return { type: 'success', text: `Invitation email resent${to}.` };
    default:
      return { type: 'success', text: `Invitation requested${to}.` };
  }
}
