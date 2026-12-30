import { test } from "node:test";
import assert from "node:assert";
import { RealtimeClient } from "../../src/realtime-client";

test("a listener or reply callback that throws doesn't drop the connection", async (t) => {
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const push = (event: string, data: unknown) =>
        stream.enqueue(new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
    t.mock.method(console, "error", () => {});
    t.mock.method(globalThis, "fetch", async (url: string) =>
        url.endsWith("/stream")
            ? new Response(new ReadableStream({ start: (controller) => void (stream = controller) }))
            : new Response(null, { status: 202 })
    );

    const client = new RealtimeClient("");
    t.after(() => client.close());
    let disconnects = 0;
    client.on("disconnect", () => disconnects++);
    client.on("bad", () => {
        throw new Error("listener");
    });
    client.emit("ask", () => {
        throw new Error("callback");
    });
    const delivered = new Promise((resolve) => client.on("good", resolve));

    await new Promise((resolve) => setImmediate(resolve));
    push("open", { id: "1" });
    push("ack", [1, { ok: false }]);
    push("message", ["bad"]);
    push("message", ["good", "still here"]);

    assert.strictEqual(await delivered, "still here");
    assert.strictEqual(client.connected, true);
    assert.strictEqual(disconnects, 0);
});
