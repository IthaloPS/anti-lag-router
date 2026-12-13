function round(value) {
  return Math.round(value * 100) / 100;
}

export function summarizeSamples(samples) {
  const successful = samples.filter((sample) => sample.ok).map((sample) => sample.latencyMs);
  const lossPct = ((samples.length - successful.length) / samples.length) * 100;

  if (successful.length === 0) {
    return { latencyMs: null, jitterMs: null, lossPct: 100, reachable: false };
  }

  const latencyMs = successful.reduce((sum, value) => sum + value, 0) / successful.length;
  const variance = successful.reduce((sum, value) => sum + (value - latencyMs) ** 2, 0) / successful.length;
  return {
    latencyMs: round(latencyMs),
    jitterMs: round(Math.sqrt(variance)),
    lossPct: round(lossPct),
    reachable: true,
  };
}

export function rankMeasurements(measurements, weights) {
  return measurements
    .map(({ endpoint, samples }) => {
      const metrics = summarizeSamples(samples);
      const score = metrics.reachable
        ? metrics.latencyMs * weights.latency
          + metrics.jitterMs * weights.jitter
          + metrics.lossPct * weights.loss
        : Number.POSITIVE_INFINITY;
      return { ...endpoint, ...metrics, score: round(score) };
    })
    .sort((a, b) => a.score - b.score);
}
