// Keep the Workers binding type local to the API. Loading all the Workers
// ambient DOM types would change the fetch signatures in the web workspace.
import type { Hyperdrive as HyperdriveBinding } from "@cloudflare/workers-types";

declare global {
  interface Hyperdrive extends HyperdriveBinding {}
}
