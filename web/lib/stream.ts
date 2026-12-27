// Runs a question or a trip through the API's event stream and survives a dropped connection: the run finishes on
// the server, so asking again with the same request_id returns the saved result without using another question.
export class Problem extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
export type StreamEvent = { name: string; data: any };
type Options = { fetcher?: typeof fetch; wait?: (ms: number) => Promise<void> };

const FINAL = new Set(["answer", "trip"]);
const MAX_LOST = 5; // Connections that failed in a row.
const MAX_WAITS = 40; // Checks, 3 s apart, while the first run is still working.
const OFFLINE = "The connection was lost. Your answer may still arrive: check your saved items in a minute.";

/** Splits complete events off a text buffer. */
export function takeEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const blocks = buffer.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events = blocks.flatMap((block) => {
    const name = /^event: (.+)$/m.exec(block)?.[1];
    const data = /^data: (.+)$/m.exec(block)?.[1];
    return name && data ? [{ name, data: JSON.parse(data) }] : []; // Heartbeat comments have neither.
  });
  return { events, rest };
}

async function* read(response: Response): AsyncGenerator<StreamEvent> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) return;
    const taken = takeEvents(buffer + value);
    buffer = taken.rest;
    yield* taken.events;
  }
}

export async function problemFrom(response: Response): Promise<Problem> {
  const body = await response.json().catch(() => null);
  return new Problem(body?.error?.code ?? "failed", body?.error?.message ?? "Something went wrong. Please try again.");
}

export async function run<T>(path: string, body: object, onEvent: (event: StreamEvent) => void,
                             { fetcher = fetch, wait = (ms) => new Promise((done) => setTimeout(done, ms)) }: Options = {}): Promise<T> {
  let lost = 0, early = 0;
  for (let waits = 0; lost < MAX_LOST && waits < MAX_WAITS;) {
    try {
      const response = await fetcher(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) {
        const problem = await problemFrom(response);
        const resending = lost > 0;
        if (problem.code === "cooldown" && early++ < 5) {} // Asked within seconds of the last one: send it when allowed.
        else if (resending && problem.code === "duplicate") waits++; // Still being written.
        else if (resending && problem.code === "unavailable") lost++;
        else throw problem;
      } else {
        for await (const event of read(response)) {
          if (FINAL.has(event.name)) return event.data as T;
          if (event.name === "error") throw new Problem(event.data.code, event.data.message);
          onEvent(event);
        }
        lost++;
      }
    } catch (error) {
      if (error instanceof Problem) throw error;
      lost++;
    }
    await wait(3000);
  }
  throw new Problem("offline", OFFLINE);
}
