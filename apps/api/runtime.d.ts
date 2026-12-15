// Keep the Workers binding type local to the API. Loading all the Workers
// ambient DOM types would change the fetch signatures in the web workspace.
import type { Hyperdrive as HyperdriveBinding, DurableObjectNamespace as Namespace } from "@cloudflare/workers-types";

declare global {
  type DurableObjectNamespace<T=unknown> = Namespace;
  interface Hyperdrive extends HyperdriveBinding {}
}
