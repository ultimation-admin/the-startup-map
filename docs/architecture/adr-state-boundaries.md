# ADR: Explicit state boundaries for user workflows

- Status: Accepted
- Date: 2026-11-13

## Context

The application is a Next.js modular monolith with durable workflows split between React client components, route handlers, domain/data-access modules, and the database. Several client flows tracked the same request with unrelated booleans and nullable errors. That allowed impossible combinations such as loading and failed at once, and overlapping requests could commit stale results. Profile-completion rules also differed across endpoints.

## Decision

Keep the modular monolith and database-backed domain model. Represent asynchronous reads with a shared tagged resource lifecycle (`idle`, `loading`, `success`, `error`) and a monotonically increasing request ID. Reducers ignore stale completions. Represent mutations with a tagged operation lifecycle (`idle`, `pending`, `success`, `error`). Keep domain-specific steps—such as article editor mode and username availability—as explicit local unions where the workflow needs more than a generic request lifecycle. Share profile readiness validation across server routes and data-access boundaries.

Keep ephemeral presentation state (menus, selected tabs, focus, and simple visibility toggles) local to the component. Do not introduce a global state library, distributed services, event sourcing, or a general state-machine framework for this application.

## Consequences

- Async flows have mutually exclusive states and identifiable request ownership.
- Stale network responses cannot replace newer resource data.
- Server operations agree on the minimum profile setup required.
- Component state remains close to the UI; durable state continues to live in the database.
- A resource state machine is intentionally small and does not model every domain transition. More complex workflows should define domain-specific events rather than adding generic framework features.

## Revisit when

A workflow spans multiple routes or components and needs durable resumability, concurrent actors, audit history, or transactional orchestration. At that point, model its state in the domain/database and document its transitions before adding infrastructure.
