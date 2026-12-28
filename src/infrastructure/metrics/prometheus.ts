/**
 * Registry mínimo de métricas no formato de exposição Prometheus 0.0.4
 * (`text/plain; version=0.0.4; charset=utf-8`), sem dependência externa.
 *
 * Implementa apenas os três tipos usados pela aplicação (`counter`, `gauge`, `histogram`)
 * com o mínimo de cardinalidade controlada por quem chama (labels são strings curtas).
 */

/** Content-Type canônico do formato de exposição Prometheus 0.0.4. */
export const PROMETHEUS_CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";

/** Buckets clássicos de latência HTTP em segundos (0,5% … 10 s) + bucket implícito `+Inf`. */
export const DEFAULT_HISTOGRAM_BUCKETS: readonly number[] = Object.freeze([
  0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10,
]);

const METRIC_NAME_RE = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/u;
const LABEL_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/u;

/** Conjunto imutável de labels de uma série (nome → valor). */
export type MetricLabels = Readonly<Record<string, string>>;

/** Contrato interno de uma métrica registrada no `MetricsRegistry`. */
interface RegisteredMetric {
  readonly name: string;
  render(): string;
  reset(): void;
}

/**
 * Formata um número para o formato de exposição Prometheus (`NaN`, `+Inf`, `-Inf`, inteiros e
 * decimais arredondados em 12 dígitos significativos para evitar ruído de ponto flutuante).
 *
 * @param value Valor numérico da amostra.
 * @returns Representação textual aceita pelo parser Prometheus.
 * @throws Nunca lança.
 * @example formatMetricValue(0.1 + 0.2); // => "0.3"
 */
export function formatMetricValue(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (value === Number.POSITIVE_INFINITY) return "+Inf";
  if (value === Number.NEGATIVE_INFINITY) return "-Inf";
  if (Number.isInteger(value)) return String(value);
  return String(Number(value.toPrecision(12)));
}

/** Escapa `\`, `"` e `\n` de um valor de label conforme a linha de texto Prometheus. */
function escapeLabelValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n");
}

/** Valida o nome de uma métrica contra `[a-zA-Z_:][a-zA-Z0-9_:]*`. */
function assertMetricName(name: string): void {
  if (!METRIC_NAME_RE.test(name)) {
    throw new TypeError(`Nome de métrica inválido: ${name}`);
  }
}

/** Valida os nomes das labels contra `[a-zA-Z_][a-zA-Z0-9_]*`. */
function assertLabelNames(labels: MetricLabels): void {
  for (const key of Object.keys(labels)) {
    if (!LABEL_NAME_RE.test(key)) {
      throw new TypeError(`Nome de label inválido: ${key}`);
    }
  }
}

/** Chave canônica de série: labels ordenadas por nome (independe da ordem de inserção). */
function seriesKey(labels: MetricLabels): string {
  return Object.keys(labels)
    .sort()
    .map((key) => `${key}\u0000${labels[key] ?? ""}`)
    .join("\u0001");
}

/** Renderiza `{k="v",...}` (ou string vazia quando não há labels), preservando a ordem dada. */
function renderLabels(entries: readonly (readonly [string, string])[]): string {
  if (entries.length === 0) return "";
  const rendered = entries.map(([key, value]) => `${key}="${escapeLabelValue(value)}"`).join(",");
  return `{${rendered}}`;
}

/** Série genérica (labels + valor escalar) com lookup canônico por labels. */
class SeriesStore {
  private readonly series = new Map<
    string,
    { readonly entries: readonly (readonly [string, string])[]; value: number }
  >();

  /** Obtém (ou cria com `initialValue`) a série correspondente às labels. */
  getOrCreate(labels: MetricLabels, initialValue: number): { value: number } {
    assertLabelNames(labels);
    const key = seriesKey(labels);
    let entry = this.series.get(key);
    if (!entry) {
      entry = { entries: Object.entries(labels), value: initialValue };
      this.series.set(key, entry);
    }
    return entry;
  }

  /** Lê o valor atual (0 quando a série ainda não existe). */
  peek(labels: MetricLabels): number {
    return this.series.get(seriesKey(labels))?.value ?? 0;
  }

  /** Remove todas as séries acumuladas. */
  clear(): void {
    this.series.clear();
  }

  /** Renderiza as linhas `name{labels} value` na ordem de criação das séries. */
  renderSeries(name: string): string {
    let out = "";
    for (const { entries, value } of this.series.values()) {
      out += `${name}${renderLabels(entries)} ${formatMetricValue(value)}\n`;
    }
    return out;
  }
}

/**
 * Contador monotônico Prometheus (`# TYPE <name> counter`).
 *
 * @example
 * const c = new Counter("http_requests_total", "Requisições HTTP.");
 * c.inc({ method: "GET", status: "200" });
 * c.render(); // "# HELP http_requests_total ...\n# TYPE http_requests_total counter\nhttp_requests_total{method=\"GET\",status=\"200\"} 1\n"
 */
export class Counter implements RegisteredMetric {
  private readonly store = new SeriesStore();

  constructor(
    readonly name: string,
    readonly help: string,
  ) {
    assertMetricName(name);
  }

  /**
   * Incrementa a série em `amount` (padrão 1).
   *
   * @param labels Labels da série.
   * @param amount Incremento não negativo e finito.
   * @throws RangeError Se `amount` for negativo, `NaN` ou infinito.
   * @example counter.inc({ route: "/api/health" }, 2);
   */
  inc(labels: MetricLabels = {}, amount = 1): void {
    if (!Number.isFinite(amount) || amount < 0) {
      throw new RangeError(`Incremento inválido para counter ${this.name}: ${amount}`);
    }
    this.store.getOrCreate(labels, 0).value += amount;
  }

  /** Valor atual da série (0 quando nunca incrementada). */
  get(labels: MetricLabels = {}): number {
    return this.store.peek(labels);
  }

  /** Zera todas as séries mantendo HELP/TYPE. */
  reset(): void {
    this.store.clear();
  }

  /** Renderiza HELP, TYPE e todas as séries no formato Prometheus. */
  render(): string {
    return `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} counter\n${this.store.renderSeries(this.name)}`;
  }
}

/**
 * Gauge Prometheus (`# TYPE <name> gauge`): último valor escrito, aceita `+Inf`/`NaN`.
 *
 * @example
 * const g = new Gauge("outbox_jobs", "Jobs por status.");
 * g.set(3, { status: "DEAD_LETTER" });
 */
export class Gauge implements RegisteredMetric {
  private readonly store = new SeriesStore();

  constructor(
    readonly name: string,
    readonly help: string,
  ) {
    assertMetricName(name);
  }

  /**
   * Define o valor atual da série.
   *
   * @param value Novo valor (pode ser `Infinity` ou `NaN`).
   * @param labels Labels da série.
   * @throws TypeError Se `value` não for `number`.
   * @example gauge.set(42, { check: "database" });
   */
  set(value: number, labels: MetricLabels = {}): void {
    if (typeof value !== "number") {
      throw new TypeError(`Valor inválido para gauge ${this.name}`);
    }
    this.store.getOrCreate(labels, value).value = value;
  }

  /** Valor atual da série (0 quando nunca definida). */
  get(labels: MetricLabels = {}): number {
    return this.store.peek(labels);
  }

  /** Remove todas as séries mantendo HELP/TYPE. */
  reset(): void {
    this.store.clear();
  }

  /** Renderiza HELP, TYPE e todas as séries no formato Prometheus. */
  render(): string {
    return `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} gauge\n${this.store.renderSeries(this.name)}`;
  }
}

interface HistogramSeries {
  readonly entries: readonly (readonly [string, string])[];
  readonly bucketCounts: number[];
  sum: number;
  count: number;
}

/**
 * Histograma Prometheus (`# TYPE <name> histogram`): buckets cumulativos `le`, `_sum` e `_count`
 * (o bucket `+Inf` é sempre emitido implicitamente com a contagem total).
 *
 * @example
 * const h = new Histogram("http_request_duration_seconds", "Latência.", [0.1, 1]);
 * h.observe({ route: "/api/health" }, 0.042);
 */
export class Histogram implements RegisteredMetric {
  private readonly series = new Map<string, HistogramSeries>();
  /** Limites crescentes (sem `+Inf`), validados no construtor. */
  readonly buckets: readonly number[];

  constructor(
    readonly name: string,
    readonly help: string,
    buckets: readonly number[] = DEFAULT_HISTOGRAM_BUCKETS,
  ) {
    assertMetricName(name);
    const sorted = [...buckets];
    for (let i = 0; i < sorted.length; i += 1) {
      const bound = sorted[i] ?? 0;
      if (!Number.isFinite(bound) || bound <= 0) {
        throw new RangeError(`Bucket inválido para histogram ${name}: ${bound}`);
      }
      if (i > 0 && bound <= (sorted[i - 1] ?? 0)) {
        throw new RangeError(`Buckets do histogram ${name} devem ser estritamente crescentes`);
      }
    }
    this.buckets = Object.freeze(sorted);
  }

  /**
   * Registra uma observação em segundos.
   *
   * @param labels Labels da série.
   * @param valueSeconds Duração observada (finita e não negativa).
   * @throws RangeError Se `valueSeconds` for negativo, `NaN` ou infinito.
   * @example histogram.observe({ route: "/api/metrics" }, 0.012);
   */
  observe(labels: MetricLabels, valueSeconds: number): void {
    if (!Number.isFinite(valueSeconds) || valueSeconds < 0) {
      throw new RangeError(`Observação inválida para histogram ${this.name}: ${valueSeconds}`);
    }
    assertLabelNames(labels);
    const key = seriesKey(labels);
    let entry = this.series.get(key);
    if (!entry) {
      entry = {
        entries: Object.entries(labels),
        bucketCounts: this.buckets.map(() => 0),
        sum: 0,
        count: 0,
      };
      this.series.set(key, entry);
    }
    for (let i = 0; i < this.buckets.length; i += 1) {
      if (valueSeconds <= (this.buckets[i] ?? 0)) {
        entry.bucketCounts[i] = (entry.bucketCounts[i] ?? 0) + 1;
      }
    }
    entry.sum += valueSeconds;
    entry.count += 1;
  }

  /** Remove todas as séries mantendo HELP/TYPE e buckets. */
  reset(): void {
    this.series.clear();
  }

  /** Renderiza HELP, TYPE, buckets cumulativos (`le`), `_sum` e `_count`. */
  render(): string {
    let out = `# HELP ${this.name} ${this.help}\n# TYPE ${this.name} histogram\n`;
    for (const { entries, bucketCounts, sum, count } of this.series.values()) {
      for (let i = 0; i < this.buckets.length; i += 1) {
        const le = formatMetricValue(this.buckets[i] ?? 0);
        out += `${this.name}_bucket${renderLabels([...entries, ["le", le]])} ${bucketCounts[i] ?? 0}\n`;
      }
      out += `${this.name}_bucket${renderLabels([...entries, ["le", "+Inf"]])} ${count}\n`;
      out += `${this.name}_sum${renderLabels(entries)} ${formatMetricValue(sum)}\n`;
      out += `${this.name}_count${renderLabels(entries)} ${count}\n`;
    }
    return out;
  }
}

/**
 * Registro ordenado de métricas que renderiza um único documento no formato Prometheus.
 *
 * @example
 * const registry = new MetricsRegistry();
 * const hits = registry.counter("app_hits_total", "Hits.");
 * hits.inc();
 * registry.render(); // documento Prometheus completo
 */
export class MetricsRegistry {
  private readonly registered: RegisteredMetric[] = [];
  private readonly names = new Set<string>();

  /**
   * Registra um contador novo.
   *
   * @param name Nome da métrica (único no registry).
   * @param help Texto de ajuda (linha `# HELP`).
   * @throws Error Se o nome já estiver registrado ou for inválido.
   * @example const c = registry.counter("worker_jobs_total", "Jobs processados.");
   */
  counter(name: string, help: string): Counter {
    const metric = new Counter(name, help);
    this.register(metric);
    return metric;
  }

  /**
   * Registra um gauge novo.
   *
   * @param name Nome da métrica (único no registry).
   * @param help Texto de ajuda (linha `# HELP`).
   * @throws Error Se o nome já estiver registrado ou for inválido.
   * @example const g = registry.gauge("worker_up", "Worker vivo.");
   */
  gauge(name: string, help: string): Gauge {
    const metric = new Gauge(name, help);
    this.register(metric);
    return metric;
  }

  /**
   * Registra um histograma novo.
   *
   * @param name Nome da métrica (único no registry).
   * @param help Texto de ajuda (linha `# HELP`).
   * @param buckets Limites crescentes em segundos (padrão `DEFAULT_HISTOGRAM_BUCKETS`).
   * @throws Error Se o nome já estiver registrado, for inválido ou os buckets não crescerem.
   * @example const h = registry.histogram("http_request_duration_seconds", "Latência.");
   */
  histogram(name: string, help: string, buckets?: readonly number[]): Histogram {
    const metric = new Histogram(name, help, buckets);
    this.register(metric);
    return metric;
  }

  /** Zera as séries de todas as métricas registradas, preservando HELP/TYPE. */
  reset(): void {
    for (const metric of this.registered) {
      metric.reset();
    }
  }

  /**
   * Renderiza todas as métricas registradas na ordem de registro.
   *
   * @returns Documento no formato Prometheus (vazio quando nada foi registrado).
   * @throws Nunca lança.
   * @example res.text(); // => "# HELP ...\n# TYPE ...\n"
   */
  render(): string {
    return this.registered.map((metric) => metric.render()).join("");
  }

  private register(metric: RegisteredMetric): void {
    if (this.names.has(metric.name)) {
      throw new Error(`Métrica duplicada no registry: ${metric.name}`);
    }
    this.names.add(metric.name);
    this.registered.push(metric);
  }
}
