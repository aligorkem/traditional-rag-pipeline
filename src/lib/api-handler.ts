/**
 * @file api-handler.ts - traditional-rag-pipeline
 *
 * Route handler HOFs for Next.js App Router. Handles exception catching and
 * input validation separately, so individual routes don't have to.
 *
 * @example
 * // Most routes: use the convenience wrapper
 * export const POST = createHandler({ body: MySchema }, async (req, { body }) => { ... });
 *
 * // Compose directly when you only need one concern
 * export const GET = exceptionHandlerAsync(async (req) => { ... });
 */
import { NextRequest, NextResponse } from 'next/server';
import { ZodSchema } from 'zod';

// --- Types ---

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

type ErrorRule =
  | { match: new (...args: never[]) => Error; status: number; message: string }
  | { when: (err: Error) => boolean; status: number; message: string };

type Schemas<TParams, TQuery, TBody> = {
  params?: ZodSchema<TParams>;
  query?: ZodSchema<TQuery>;
  body?: ZodSchema<TBody>;
  errors?: ErrorRule[];
};

type ParsedInput<TParams, TQuery, TBody> = {
  params: TParams;
  query: TQuery;
  body: TBody;
};

// Next.js App Router passes route params as the second argument to handlers
type RouteContext = {
  params?: Record<string, string> | Promise<Record<string, string>>;
};

type RouteHandler = (req: NextRequest, routeCtx?: RouteContext) => Promise<NextResponse>;

type HandlerFn<TParams, TQuery, TBody> = (
  req: NextRequest,
  input: ParsedInput<TParams, TQuery, TBody>,
) => Promise<NextResponse>;

// --- Implementation ---

// HOF 1: wraps any route handler with try/catch and a 500 response.
export function exceptionHandlerAsync(handler: RouteHandler, errors: ErrorRule[] = []): RouteHandler {
  return async (req: NextRequest, routeCtx?: RouteContext): Promise<NextResponse> => {
    try {
      return await handler(req, routeCtx);
    } catch (err) {
      if (err instanceof HttpError) {
        return NextResponse.json({ success: false, error: err.message }, { status: err.status });
      }

      if (err instanceof Error) {
        for (const rule of errors) {
          if ('match' in rule && err instanceof rule.match) {
            return NextResponse.json(
              { success: false, error: rule.message },
              { status: rule.status },
            );
          }
          if ('when' in rule && rule.when(err)) {
            return NextResponse.json(
              { success: false, error: rule.message },
              { status: rule.status },
            );
          }
        }
      }

      // Log only safe fields. Never log body or param values (PII risk).
      console.error('[Handler]', {
        url: req.nextUrl.pathname,
        method: req.method,
        name: err instanceof Error ? err.name : 'UnknownError',
        error: err instanceof Error ? err.message : 'Unknown error',
      });

      return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
    }
  };
}

// HOF 2: validates params, query, and body via Zod schemas. Returns 400 on failure.
export function validateHandlerAsync<
  TParams = Record<string, never>,
  TQuery = Record<string, never>,
  TBody = Record<string, never>,
>(schemas: Schemas<TParams, TQuery, TBody>, handler: HandlerFn<TParams, TQuery, TBody>): RouteHandler {
  return async (req: NextRequest, routeCtx?: RouteContext): Promise<NextResponse> => {
    const errors: string[] = [];

    let parsedParams = {} as TParams;
    let parsedQuery = {} as TQuery;
    let parsedBody = {} as TBody;

    // Validate route params (e.g. /api/documents/[id])
    if (schemas.params) {
      const rawParams = await Promise.resolve(routeCtx?.params ?? {});
      const result = schemas.params.safeParse(rawParams);
      if (!result.success) {
        result.error.errors.forEach((e) =>
          errors.push(`params.${e.path.join('.')}: ${e.message}`),
        );
      } else {
        parsedParams = result.data;
      }
    }

    // Validate query string. Always assign result.data so coerce, default, and transform apply.
    if (schemas.query) {
      const raw = Object.fromEntries(req.nextUrl.searchParams.entries());
      const result = schemas.query.safeParse(raw);
      if (!result.success) {
        result.error.errors.forEach((e) =>
          errors.push(`query.${e.path.join('.')}: ${e.message}`),
        );
      } else {
        parsedQuery = result.data;
      }
    }

    // Validate JSON body (POST/PUT/PATCH). Null body is treated as an empty object.
    if (schemas.body) {
      const raw = await req.json().catch(() => null);
      const result = schemas.body.safeParse(raw);
      if (!result.success) {
        result.error.errors.forEach((e) =>
          errors.push(`body.${e.path.join('.')}: ${e.message}`),
        );
      } else {
        parsedBody = result.data;
      }
    }

    // Return all validation errors at once. Don't stop at first failure.
    if (errors.length > 0) {
      return NextResponse.json({ success: false, errors }, { status: 400 });
    }

    return await handler(req, { params: parsedParams, query: parsedQuery, body: parsedBody });
  };
}

// Convenience alias that keeps all existing routes unchanged.
export function createHandler<
  TParams = Record<string, never>,
  TQuery = Record<string, never>,
  TBody = Record<string, never>,
>(schemas: Schemas<TParams, TQuery, TBody>, handler: HandlerFn<TParams, TQuery, TBody>): RouteHandler {
  const { errors, ...validationSchemas } = schemas;
  return exceptionHandlerAsync(validateHandlerAsync(validationSchemas, handler), errors);
}
