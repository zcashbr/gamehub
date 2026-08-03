/**
 * Mock em memória do MetricsRepository, para testes do MetricsService sem banco.
 * Recebe os dados brutos diretamente no construtor.
 */

import type {
  MetricsRepository,
  MetricsRawData,
} from "./metrics-repository.js";

export class InMemoryMetricsRepository implements MetricsRepository {
  constructor(private readonly data: MetricsRawData) {}

  async collectRawData(): Promise<MetricsRawData> {
    return this.data;
  }
}