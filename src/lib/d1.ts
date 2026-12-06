/** Cloudflare D1 access through the Worker binding in local and deployed runtimes. */

interface D1Meta {
  changes: number;
  last_row_id: number;
}

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta?: D1Meta }>;
}

interface D1Database {
  prepare(sql: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
}

export interface ExecuteResult {
  changes: number;
  lastRowId: number;
}

let nativeDbPromise: Promise<D1Database> | null = null;

async function getNativeDb(): Promise<D1Database> {
  if (!nativeDbPromise) {
    nativeDbPromise = (async () => {
      try {
        const moduleName = "@opennextjs/cloudflare";
        const runtimeModule = await import(/* webpackIgnore: true */ moduleName);
        const context = await runtimeModule.getCloudflareContext({ async: true });
        const database = context?.env?.DB as D1Database | undefined;
        if (!database) throw new Error("Cloudflare D1 binding 'DB' is not configured.");
        return database;
      } catch (cause) {
        nativeDbPromise = null;
        throw new Error(
          "Cloudflare D1 is unavailable. Run the app with the configured OpenNext/Workers D1 binding.",
          { cause }
        );
      }
    })();
  }
  return nativeDbPromise;
}

/** Execute a prepared SELECT query. Database failures are propagated to the route. */
export async function d1Query<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  _options: { cache?: "default" | "no-store" } = {}
): Promise<T[]> {
  const db = await getNativeDb();
  const statement = db.prepare(sql);
  const bound = params.length ? statement.bind(...params) : statement;
  const result = await bound.all<T>();
  return result.results || [];
}

/** Execute a prepared SELECT and return its first row, or null when it does not exist. */
export async function d1QueryFirst<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  _options: { cache?: "default" | "no-store" } = {}
): Promise<T | null> {
  const db = await getNativeDb();
  const statement = db.prepare(sql);
  const bound = params.length ? statement.bind(...params) : statement;
  return bound.first<T>();
}

/** Execute a prepared mutation and propagate constraint/connection errors. */
export async function d1Execute(sql: string, params: unknown[] = []): Promise<ExecuteResult> {
  const db = await getNativeDb();
  const statement = db.prepare(sql);
  const bound = params.length ? statement.bind(...params) : statement;
  const result = await bound.run();
  return {
    changes: result.meta?.changes || 0,
    lastRowId: result.meta?.last_row_id || 0,
  };
}

/** Execute a transactional D1 batch. D1 rolls back the batch on a failed statement. */
export async function d1Batch(
  statements: Array<{ sql: string; params?: unknown[] }>
): Promise<void> {
  if (!statements.length) return;
  const db = await getNativeDb();
  const prepared = statements.map(({ sql, params = [] }) => {
    const statement = db.prepare(sql);
    return params.length ? statement.bind(...params) : statement;
  });
  await db.batch(prepared);
}
