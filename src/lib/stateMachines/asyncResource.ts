/** A request lifecycle that prevents impossible loading/error/data combinations. */
export type AsyncResource<T> =
  | { status: "idle"; data: null; error: null; requestId: 0 }
  | { status: "loading"; data: T | null; error: null; requestId: number }
  | { status: "success"; data: T; error: null; requestId: number }
  | { status: "error"; data: T | null; error: string; requestId: number };

export type AsyncResourceEvent<T> =
  | { type: "start"; requestId: number }
  | { type: "success"; requestId: number; data: T }
  | { type: "failure"; requestId: number; error: string }
  | { type: "update"; data: T }
  | { type: "update"; update: (current: T | null) => T }
  | { type: "reset" };

export function idleResource<T>(): AsyncResource<T> {
  return { status: "idle", data: null, error: null, requestId: 0 };
}

export function asyncResourceReducer<T>(
  state: AsyncResource<T>,
  event: AsyncResourceEvent<T>
): AsyncResource<T> {
  switch (event.type) {
    case "start":
      if (event.requestId <= state.requestId) return state;
      return { status: "loading", data: state.data, error: null, requestId: event.requestId };
    case "success":
      if (state.status !== "loading" || state.requestId !== event.requestId) return state;
      return { status: "success", data: event.data, error: null, requestId: event.requestId };
    case "failure":
      if (state.status !== "loading" || state.requestId !== event.requestId) return state;
      return { status: "error", data: state.data, error: event.error, requestId: event.requestId };
    case "update":
      return {
        status: "success",
        data: "update" in event ? event.update(state.data) : event.data,
        error: null,
        requestId: state.requestId,
      };
    case "reset":
      return idleResource<T>();
  }
}

/** A mutation is either idle, running, or finished; it cannot be running and errored together. */
export type OperationState =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "success" }
  | { status: "error"; message: string };

export type OperationEvent =
  | { type: "start" }
  | { type: "success" }
  | { type: "failure"; message: string }
  | { type: "reset" };

export function operationReducer(state: OperationState, event: OperationEvent): OperationState {
  switch (event.type) {
    case "start": return state.status === "pending" ? state : { status: "pending" };
    case "success": return { status: "success" };
    case "failure": return { status: "error", message: event.message };
    case "reset": return { status: "idle" };
  }
}
