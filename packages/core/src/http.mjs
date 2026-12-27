export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const reply = (value, status = 200) =>
  Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });

export async function jsonBody(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new RequestError(400, 'Send a valid JSON object.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new RequestError(400, 'Send a valid JSON object.');
  }
  return body;
}

export function errorReply(error) {
  if (error instanceof RequestError) return reply({ error: error.message }, error.status);
  console.error('Expense Tracking request failed', error?.code || error?.name || 'Unknown error');
  return reply({ error: 'The request failed. Please try again.' }, 500);
}
