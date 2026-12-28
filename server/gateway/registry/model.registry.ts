import { MODEL_CONFIG, type ModelName } from "../config/model.config.ts";
import { getProvider } from "./provider.registry.ts";

export function getProviderForModel(model: ModelName) {
  const config = MODEL_CONFIG[model];
  return getProvider(config.provider);
}
