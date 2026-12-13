import net from 'node:net';
import { performance } from 'node:perf_hooks';

export function tcpProbe({ host, port }, timeoutMs) {
  return new Promise((resolve) => {
    const startedAt = performance.now();
    const socket = net.createConnection({ host, port });
    let finished = false;

    const finish = (result) => {
      if (finished) return;
      finished = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish({ ok: true, latencyMs: performance.now() - startedAt }));
    socket.once('timeout', () => finish({ ok: false, error: 'timeout' }));
    socket.once('error', (error) => finish({ ok: false, error: error.code ?? error.message }));
  });
}

async function runLimited(tasks, concurrency) {
  const results = new Array(tasks.length);
  let next = 0;

  async function worker() {
    while (next < tasks.length) {
      const index = next++;
      results[index] = await tasks[index]();
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return results;
}

export async function measureEndpoints(endpoints, options) {
  const tasks = endpoints.flatMap((endpoint) =>
    Array.from({ length: options.samples }, () => async () => ({
      endpoint,
      result: await tcpProbe(endpoint, options.timeoutMs),
    })),
  );

  const observations = await runLimited(tasks, options.concurrency);
  return endpoints.map((endpoint) => ({
    endpoint,
    samples: observations
      .filter((observation) => observation.endpoint === endpoint)
      .map((observation) => observation.result),
  }));
}
