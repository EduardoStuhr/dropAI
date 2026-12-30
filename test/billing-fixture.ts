// Synthetic Responses telemetry. No provider or billing access.
export function metered(input: number, output: number, model = "gpt-6-luna") {
  return {
    model,
    service_tier: "default",
    usage: {
      input_tokens: input,
      output_tokens: output,
      total_tokens: input + output,
      input_tokens_details: {
        cached_tokens: 0,
        cache_write_tokens: 0,
        cache_write_tokens_details: { ttl_30m_tokens: 0, ttl_12h_tokens: 0 },
      },
    },
  };
}
