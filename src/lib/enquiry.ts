/**
 * Enquiry submission client.
 *
 * Posts multipart/form-data to VITE_ENQUIRY_ENDPOINT. Success is ONLY
 * reported when the backend answers 2xx with JSON `{ ok: true }`. If no
 * endpoint is configured, or anything else happens, an error is returned —
 * the UI never fakes a successful submission.
 *
 * See /server/README.md for the reference backend contract.
 */
export type EnquiryKind = 'quote' | 'contact' | 'product' | 'manufacturing' | 'project' | 'quality';

export interface EnquiryResult {
  ok: boolean;
  reference?: string;
  error?: string;
}

const ENDPOINT = (import.meta.env.VITE_ENQUIRY_ENDPOINT as string | undefined)?.trim();

/**
 * Web3Forms (https://web3forms.com) — emails each enquiry to the address the
 * access key was created for. The key is public by design (it can only send
 * to that one inbox), so it is safe in a VITE_ variable. Used when no custom
 * ENDPOINT is set.
 */
const WEB3FORMS_KEY = (import.meta.env.VITE_WEB3FORMS_KEY as string | undefined)?.trim() || '9151122b-062c-43da-9d62-e013e1b8527e';

export const enquiryConfigured = Boolean(ENDPOINT || WEB3FORMS_KEY);

const KIND_LABEL: Record<EnquiryKind, string> = {
  quote: 'Quote request',
  contact: 'Contact message',
  product: 'Product enquiry',
  manufacturing: 'Manufacturing enquiry',
  project: 'Project enquiry',
  quality: 'Quality enquiry',
};

const FIELD_LABEL: Record<string, string> = {
  fullName: 'Name',
  company: 'Company',
  email: 'Email',
  phone: 'Phone',
  location: 'City / country',
  category: 'Product category',
  productName: 'Product',
  quantity: 'Quantity',
  projectType: 'Project type',
  timeline: 'Timeline',
  specifications: 'Specifications',
  message: 'Message',
  context: 'Context',
};

async function submitWeb3Forms(kind: EnquiryKind, data: Record<string, unknown>, file?: File | null): Promise<EnquiryResult> {
  const str = (k: string) => (typeof data[k] === 'string' ? (data[k] as string).trim() : '');
  const name = str('fullName');
  const company = str('company');
  const productName = str('productName');
  const payload: Record<string, string> = {
    access_key: WEB3FORMS_KEY!,
    subject: `${KIND_LABEL[kind]}${productName ? ` — ${productName}` : ''} from ${name}${company ? ` (${company})` : ''}`,
    from_name: 'Indoyug website',
    replyto: str('email'),
  };
  for (const [k, label] of Object.entries(FIELD_LABEL)) {
    const v = str(k);
    if (v) payload[label] = v;
  }
  payload['Page'] = typeof window !== 'undefined' ? window.location.href : '';
  // The free Web3Forms plan does not accept file uploads — flag it so the team asks for it.
  if (file) payload['Attachment'] = `Customer selected "${file.name}" — not sent by the web form, please ask them to email it.`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    // FormData (as in the Web3Forms docs) — a "simple" request, so no CORS preflight.
    const body = new FormData();
    for (const [k, v] of Object.entries(payload)) body.append(k, v);
    const res = await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      body,
      signal: controller.signal,
    });
    const json = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
    if (res.ok && json?.success === true) return { ok: true };
    return { ok: false, error: `We could not send your enquiry (${json?.message || `status ${res.status}`}). Please try again or email info@indoyug.in.` };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return { ok: false, error: aborted ? 'The request timed out. Please check your connection and try again.' : 'We could not reach the server. Please check your connection, or email info@indoyug.in.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function submitEnquiry(kind: EnquiryKind, data: Record<string, unknown>, file?: File | null): Promise<EnquiryResult> {
  if (!ENDPOINT && WEB3FORMS_KEY) return submitWeb3Forms(kind, data, file);
  if (!ENDPOINT) {
    return {
      ok: false,
      error: 'Online submission is not yet connected on this website. Please email info@indoyug.in or call +91 75672 24020 — your details have not been sent.',
    };
  }
  const body = new FormData();
  body.append('kind', kind);
  body.append('page', typeof window !== 'undefined' ? window.location.pathname : '');
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null || k === 'attachment') continue;
    body.append(k, typeof v === 'string' ? v : JSON.stringify(v));
  }
  if (file) body.append('attachment', file);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', body, signal: controller.signal, headers: { Accept: 'application/json' } });
    const json = (await res.json().catch(() => null)) as { ok?: boolean; reference?: string; error?: string } | null;
    if (res.ok && json?.ok === true) return { ok: true, reference: json.reference };
    return { ok: false, error: json?.error || `The server could not accept your enquiry (status ${res.status}). Please try again or email info@indoyug.in.` };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    return { ok: false, error: aborted ? 'The request timed out. Please check your connection and try again.' : 'We could not reach the server. Please check your connection, or email info@indoyug.in.' };
  } finally {
    clearTimeout(timer);
  }
}
