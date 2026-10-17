// Deliberately differs from the product's old hardcoded list, including id != exec model.
const model = (name, displayName, efforts, isDefault = false) => ({ id: "catalog-" + name, model: name, displayName, description: "From the installed test CLI", hidden: false, supportedReasoningEfforts: efforts.map((reasoningEffort) => ({ reasoningEffort, description: reasoningEffort + " reasoning from CLI" })), defaultReasoningEffort: efforts[0], isDefault });
export const FAKE_MODELS = [
  model("gpt-6-astra", "GPT-6-Astra", ["low", "medium", "high", "xhigh", "max"]),
  model("gpt-5.6-sol", "GPT-5.6-Sol", ["low", "high"]),
  model("gpt-5.6-terra", "GPT-5.6-Terra", ["low", "high"]),
  model("gpt-5.6-luna", "GPT-5.6-Luna", ["low", "high"]),
  model("studio-model-2026", "Studio Preview", ["low", "high", "ultra"], true),
];
