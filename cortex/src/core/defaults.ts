import servicesJson from '../../config/services.json';
import weightsJson from '../../config/weights.json';
import fitJson from '../../config/fit.json';
import type { Config, ServiceDef, Weights } from './types';

export function defaultServices(): ServiceDef[] {
  return (servicesJson.services as ServiceDef[]).map((s) => ({ ...s }));
}

export function defaultWeights(): Weights {
  return JSON.parse(JSON.stringify(weightsJson)) as Weights;
}

export function defaultFitMatrix(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const [k, v] of Object.entries(fitJson)) {
    if (k.startsWith('_')) continue;
    out[k] = { ...(v as Record<string, number>) };
  }
  return out;
}

export function defaultConfig(nowIso: string): Config {
  return {
    version: 1,
    updatedAt: nowIso,
    updatedBy: 'system',
    weights: defaultWeights(),
    fitMatrix: defaultFitMatrix(),
  };
}
