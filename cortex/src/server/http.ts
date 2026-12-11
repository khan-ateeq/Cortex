import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { HttpError } from './service';

type Ctx<P> = { params: Promise<P> };

/** Wrap a route: JSON in/out, typed errors, and no client data in logs. */
export function route<P = Record<string, never>>(fn: (req: Request, params: P) => Promise<unknown>) {
  return async (req: Request, ctx: Ctx<P>) => {
    try {
      const params = (ctx?.params ? await ctx.params : {}) as P;
      const out = await fn(req, params);
      return out instanceof Response ? out : NextResponse.json(out);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      if (e instanceof ZodError) return NextResponse.json({ error: 'Invalid input', issues: e.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`) }, { status: 400 });
      console.error(`[cortex] ${new URL(req.url).pathname} failed: ${e instanceof Error ? e.name : 'Error'}`);
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Server error' }, { status: 500 });
    }
  };
}

export async function body<T = unknown>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }
}
