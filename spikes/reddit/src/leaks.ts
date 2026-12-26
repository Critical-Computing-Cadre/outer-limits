import { decide, type Place } from "./decide.ts";
import { READS } from "./map.ts";
import { describeRequest, type RequestReport, type SeenRequest } from "./requests.ts";

/**
 * Notices anything that got past the barriers. The browser tells us about a request when it's made,
 * and again when it's really on its way, so one that was blocked is never counted.
 */
export class LeakWatcher {
  #onTheWay = new Map<string, SeenRequest>();
  #leaks: RequestReport[] = [];
  #placeOf: (tabId: number) => Promise<Place>;

  constructor(placeOf: (tabId: number) => Promise<Place>) {
    this.#placeOf = placeOf;
  }

  seen(requestId: string, r: SeenRequest): void {
    this.#onTheWay.set(requestId, r);
  }

  stopped(requestId: string): void {
    this.#onTheWay.delete(requestId);
  }

  /** Returns the leak, if this was one. */
  async sent(requestId: string): Promise<RequestReport | undefined> {
    const r = this.#onTheWay.get(requestId);
    this.#onTheWay.delete(requestId);
    if (!r || decide(r, await this.#placeOf(r.tabId), READS) === "let through") return undefined;
    const leak = describeRequest(r);
    this.#leaks.push(leak);
    return leak;
  }

  leaks(): RequestReport[] {
    return this.#leaks;
  }
}
