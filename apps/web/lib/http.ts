import type { NextRequest } from 'next/server';
import { authenticate, type Caller } from './auth';

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Authenticates, runs the handler, and turns its result or error into JSON. */
export async function handle(
  req: NextRequest,
  fn: (caller: Caller) => Promise<unknown>,
  { write = false }: { write?: boolean } = {},
): Promise<Response> {
  const caller = await authenticate(req, write);
  if (caller instanceof Response) return caller;
  try {
    const result = await fn(caller);
    if (result instanceof Response) return result;
    return Response.json(result, { headers: { 'cache-control': 'no-store' } });
  } catch (err) {
    if (err instanceof HttpError) return Response.json({ error: err.message }, { status: err.status });
    console.error(err);
    return Response.json({ error: err instanceof Error ? err.message : 'Something went wrong' }, { status: 500 });
  }
}

export async function readBody<T>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Expected a JSON body');
  }
}
