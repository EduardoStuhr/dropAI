// Offline calculation only. No environment, transport, billing or budget mutation.
// Rates in nano-USD per token. A 30-minute write is an alternative input rate,
// not a surcharge added to the full input price.
import { pathToFileURL } from "node:url";
export function scenarios() {
  return [
    ["Luna Standard · duas ações", 1050000, 800, 2, 200, 750],
    ["Luna Standard · gravação 30 min", 1050000, 800, 2, 250, 750],
    ["Luna Standard · uma ação", 1050000, 800, 1, 200, 750],
    ["Terra 6.1 Standard", 1050000, 800, 2, 2000, 7500],
    ["Terra 6.1 · gravação 30 min", 1050000, 800, 2, 2500, 7500],
    ["Luna Flex · sem gravação", 1050000, 800, 2, 100, 375],
    ["Luna Flex · gravação 30 min", 1050000, 800, 2, 125, 375],
    ["GPT-5.4 nano · descontinuando", 400000, 800, 2, 200, 1250],
    ["Luna · texto curto condicionado", 16384, 800, 0, 100, 500],
    ["Luna · texto curto com gravação 30 min", 16384, 800, 0, 125, 500],
    ["Gubo + regras locais · apenas IA", 0, 0, 0, 0, 0],
  ].map(([label, input, output, tools, inRate, outRate]) => {
    const micros =
      Math.ceil((input * inRate + output * outRate) / 1000) + tools * 10000;
    return {
      label,
      input,
      output,
      tools,
      micros,
      threeSeparate: 3 * micros,
      authorized: false,
    };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.table(scenarios());
