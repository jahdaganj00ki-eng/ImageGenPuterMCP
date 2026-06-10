import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import * as vscode from "vscode";

type ScopeMode = "same-origin" | "same-host" | "custom-allowlist";
type ArtifactOutputMode =
  | "workspace-folder"
  | "custom-directory"
  | "output-channel-only";
type AnalysisStatus = "queued" | "running" | "completed" | "failed";
type ResourceType = "document" | "script" | "asset";
type EndpointCategory =
  | "rest"
  | "graphql"
  | "websocket"
  | "sse"
  | "form"
  | "other";
type DiscoveryEvidenceType =
  | "html-form"
  | "inline-script"
  | "script"
  | "network"
  | "html-config";
type DiscoveryRelevance = "high" | "medium" | "low";

interface ExtensionConfiguration {
  scopeMode: ScopeMode;
  scopeAllowlist: string[];
  maxCrawlDepth: number;
  maxPages: number;
  analysisTimeoutMs: number;
  requestTimeoutMs: number;
  artifactOutputMode: ArtifactOutputMode;
  artifactOutputDirectory: string;
}

interface PreparedAnalysisRequest {
  id: string;
  prompt: string;
  targetUrl: string;
  createdAt: string;
  configuration: ExtensionConfiguration;
  artifactTarget: string;
}

interface CrawlQueueEntry {
  url: string;
  depth: number;
  discoveredFrom?: string;
}

interface AnalysisProgressSnapshot {
  status: AnalysisStatus;
  message: string;
  maxPages: number;
  queuedCount: number;
  processedPages: number;
  discoveredPages: number;
  capturedScripts: number;
  capturedAssets: number;
  currentUrl?: string;
  startedAt: string;
  completedAt?: string;
}

interface NetworkRecord {
  url: string;
  method: string;
  resourceType: ResourceType;
  sourceUrl?: string;
  statusCode?: number;
  ok: boolean;
  durationMs: number;
  contentType?: string;
  contentLength?: number;
  inScope: boolean;
  error?: string;
}

interface CapturedResource {
  url: string;
  resourceType: Exclude<ResourceType, "document">;
  inScope: boolean;
  sourceUrl: string;
  statusCode?: number;
  contentType?: string;
  contentLength?: number;
  artifactPath?: string;
  snippet?: string;
  detectedTechnologies?: string[];
  discoveredSignals?: DiscoverySignal[];
  error?: string;
}

interface CapturedForm {
  action: string;
  method: string;
  enctype?: string;
  inputNames: string[];
  inScope: boolean;
  snippet?: string;
}

interface CapturedPage {
  url: string;
  depth: number;
  discoveredFrom?: string;
  inScope: boolean;
  statusCode?: number;
  title?: string;
  htmlArtifactPath?: string;
  htmlSize: number;
  internalLinks: string[];
  externalLinks: string[];
  scripts: CapturedResource[];
  assets: CapturedResource[];
  forms: CapturedForm[];
  inlineScriptCount: number;
  inlineScriptSnippets: string[];
  discoveredSignals: DiscoverySignal[];
  network: NetworkRecord[];
  warnings: string[];
}

interface DiscoveryEvidence {
  type: DiscoveryEvidenceType;
  pageUrl?: string;
  sourceUrl?: string;
  artifactPath?: string;
  detail: string;
  snippet?: string;
}

interface DiscoverySignal {
  endpoint: string;
  category: EndpointCategory;
  methods: string[];
  queryParameters: string[];
  payloadHints: string[];
  technologies: string[];
  evidence: DiscoveryEvidence;
  relevance: DiscoveryRelevance;
  confidence: DiscoveryRelevance;
  inScope: boolean;
  notes: string[];
}

interface EndpointDiscovery {
  endpoint: string;
  category: EndpointCategory;
  methods: string[];
  host?: string;
  path?: string;
  queryParameters: string[];
  payloadHints: string[];
  technologies: string[];
  evidence: DiscoveryEvidence[];
  relevance: DiscoveryRelevance;
  confidence: DiscoveryRelevance;
  inScope: boolean;
  notes: string[];
}

interface TechnologyDiscovery {
  name: string;
  evidence: DiscoveryEvidence[];
  relatedEndpoints: string[];
  relevance: DiscoveryRelevance;
}

interface DiscoverySummary {
  totalEndpoints: number;
  byCategory: Record<EndpointCategory, number>;
  totalTechnologies: number;
}

interface DiscoveryReport {
  endpoints: EndpointDiscovery[];
  technologies: TechnologyDiscovery[];
  summary: DiscoverySummary;
}

interface GeneratedScriptArtifact {
  kind: "curl" | "fetch" | "playwright" | "metadata" | "manifest";
  fileName: string;
  relativePath?: string;
  absolutePath?: string;
  description: string;
}

interface EndpointArtifactBundle {
  endpoint: string;
  category: EndpointCategory;
  methods: string[];
  directoryName: string;
  directoryPath?: string;
  assumptions: string[];
  needsBrowserAutomation: boolean;
  artifacts: GeneratedScriptArtifact[];
}

interface ArtifactGenerationSummary {
  totalEndpointDirectories: number;
  curlExamples: number;
  fetchExamples: number;
  playwrightScripts: number;
  metadataFiles: number;
  manifestFiles: number;
}

interface ArtifactGenerationReport {
  generatedAt: string;
  writtenToDisk: boolean;
  endpointArtifacts: EndpointArtifactBundle[];
  summary: ArtifactGenerationSummary;
}

interface ReportHighlight {
  title: string;
  detail: string;
  relevance: DiscoveryRelevance;
  endpoint?: string;
  artifactPaths: string[];
}

interface AnalysisCoverageSummary {
  configuredMaxPages: number;
  configuredMaxDepth: number;
  visitedPages: number;
  discoveredPages: number;
  queueRemaining: number;
  successfulPages: number;
  failedPages: number;
  inScopePages: number;
  outOfScopePages: number;
  pagesWithWarnings: number;
  pagesWithForms: number;
  pagesWithInlineScripts: number;
  networkRequests: number;
  networkFailures: number;
  scriptsCaptured: number;
  assetsCaptured: number;
  artifactDirectories: number;
  limitsHit: string[];
}

interface AnalysisUncertainty {
  title: string;
  detail: string;
  severity: DiscoveryRelevance;
  relatedEndpoint?: string;
}

interface RecommendedAction {
  title: string;
  detail: string;
  priority: DiscoveryRelevance;
}

interface StructuredAnalysisReport {
  headline: string;
  executiveSummary: string[];
  highlights: ReportHighlight[];
  coverage: AnalysisCoverageSummary;
  warnings: string[];
  uncertainties: AnalysisUncertainty[];
  followUpActions: RecommendedAction[];
}

interface AnalysisReport {
  request: PreparedAnalysisRequest;
  progress: AnalysisProgressSnapshot;
  pages: CapturedPage[];
  network: NetworkRecord[];
  discovery: DiscoveryReport;
  artifacts: ArtifactGenerationReport;
  structured: StructuredAnalysisReport;
  warnings: string[];
  artifactRoot?: string;
  startedAt: string;
  completedAt: string;
  durationMs: number;
}

interface FetchCaptureResult {
  record: NetworkRecord;
  bodyText?: string;
  bodyBuffer?: Buffer;
}

interface HtmlReferenceSet {
  internalLinks: string[];
  externalLinks: string[];
  scripts: string[];
  assets: string[];
  forms: CapturedForm[];
  inlineScriptSnippets: string[];
  inlineScriptBlocks: string[];
}

interface AnalysisRuntimeContext {
  request: PreparedAnalysisRequest;
  outputChannel: vscode.OutputChannel;
  artifactRoot?: string;
  deadline: number;
  resourceCache: Map<string, CapturedResource>;
  scopeMatcher: (candidate: URL) => boolean;
}

interface QueuedAnalysis {
  request: PreparedAnalysisRequest;
  notifyProgress: (snapshot: AnalysisProgressSnapshot) => void;
  execute: (
    notifyProgress: (snapshot: AnalysisProgressSnapshot) => void
  ) => Promise<AnalysisReport>;
  resolve: (report: AnalysisReport) => void;
  reject: (error: unknown) => void;
}

const OUTPUT_CHANNEL_NAME = "Website API Analysis";
const LAST_REQUEST_KEY = "websiteApiAnalysis.lastPreparedRequest";
const LAST_REPORT_MARKDOWN_KEY = "websiteApiAnalysis.lastReportMarkdownPath";
const SCRIPT_TEXT_CAPTURE_LIMIT = 200_000;
const INLINE_SCRIPT_SNIPPET_LIMIT = 5;
const INLINE_SCRIPT_PREVIEW_LENGTH = 200;
const INLINE_SCRIPT_ANALYSIS_LIMIT = 20;
const STRUCTURED_REPORT_HIGHLIGHT_LIMIT = 5;
const STRUCTURED_REPORT_UNCERTAINTY_LIMIT = 6;
const STRUCTURED_REPORT_ACTION_LIMIT = 6;

class AnalysisJobQueue {
  private activeRequestId?: string;
  private readonly pending: QueuedAnalysis[] = [];

  constructor(private readonly outputChannel: vscode.OutputChannel) {}

  enqueue(
    request: PreparedAnalysisRequest,
    notifyProgress: (snapshot: AnalysisProgressSnapshot) => void,
    execute: (
      notifyProgress: (snapshot: AnalysisProgressSnapshot) => void
    ) => Promise<AnalysisReport>
  ): Promise<AnalysisReport> {
    return new Promise<AnalysisReport>((resolve, reject) => {
      this.pending.push({
        request,
        notifyProgress,
        execute,
        resolve,
        reject
      });

      notifyProgress(
        createProgressSnapshot(request, "queued", {
          message: `Analyseauftrag wartet in der Queue (Position ${this.pending.length})`,
          queuedCount: this.pending.length,
          processedPages: 0,
          discoveredPages: 1,
          capturedScripts: 0,
          capturedAssets: 0
        })
      );

      this.outputChannel.appendLine(
        `[Queue] ${request.id} fuer ${request.targetUrl} eingereiht (Position ${this.pending.length}).`
      );

      this.notifyQueuedEntries();
      void this.runNext();
    });
  }

  private async runNext(): Promise<void> {
    if (this.activeRequestId || this.pending.length === 0) {
      return;
    }

    const next = this.pending.shift();
    if (!next) {
      return;
    }

    this.activeRequestId = next.request.id;
    next.notifyProgress(
      createProgressSnapshot(next.request, "running", {
        message: "Analyse gestartet",
        queuedCount: this.pending.length,
        processedPages: 0,
        discoveredPages: 1,
        capturedScripts: 0,
        capturedAssets: 0,
        currentUrl: next.request.targetUrl
      })
    );

    try {
      const report = await next.execute(next.notifyProgress);
      next.resolve(report);
    } catch (error) {
      next.reject(error);
    } finally {
      this.activeRequestId = undefined;
      this.notifyQueuedEntries();
      void this.runNext();
    }
  }

  private notifyQueuedEntries(): void {
    this.pending.forEach((entry, index) => {
      entry.notifyProgress(
        createProgressSnapshot(entry.request, "queued", {
          message: `Analyseauftrag wartet in der Queue (Position ${index + 1})`,
          queuedCount: this.pending.length,
          processedPages: 0,
          discoveredPages: 1,
          capturedScripts: 0,
          capturedAssets: 0
        })
      );
    });
  }
}

export function activate(context: vscode.ExtensionContext): void {
  const outputChannel = vscode.window.createOutputChannel(OUTPUT_CHANNEL_NAME);
  const analysisQueue = new AnalysisJobQueue(outputChannel);
  context.subscriptions.push(outputChannel);

  const startAnalysisCommand = vscode.commands.registerCommand(
    "websiteApiAnalysis.startAnalysis",
    async () => {
      const userInput = await vscode.window.showInputBox({
        title: "Website/API-Analyse starten",
        prompt:
          "Beschreibe die Analyse in natuerlicher Sprache oder gib direkt eine URL an.",
        placeHolder:
          "z. B. Analysiere diese Webseite https://example.com auf APIs und Endpunkte",
        ignoreFocusOut: true,
        validateInput: (value) => {
          if (!value.trim()) {
            return "Bitte gib einen Prompt oder eine URL ein.";
          }

          const candidate = extractUrlCandidate(value);
          if (!candidate) {
            return "Die Eingabe muss mindestens eine URL oder einen URL-aehnlichen Host enthalten.";
          }

          try {
            const normalized = normalizeUrlCandidate(candidate);
            const parsed = new URL(normalized);
            if (!["http:", "https:"].includes(parsed.protocol)) {
              return "Nur http- und https-URLs werden unterstuetzt.";
            }
          } catch (error) {
            return `Die URL ist ungueltig: ${getErrorMessage(error)}`;
          }

          return undefined;
        }
      });

      if (!userInput) {
        return;
      }

      const urlCandidate = extractUrlCandidate(userInput);
      if (!urlCandidate) {
        void vscode.window.showErrorMessage(
          "Es konnte keine URL in der Eingabe erkannt werden."
        );
        return;
      }

      const normalizedUrl = normalizeUrlCandidate(urlCandidate);
      const configuration = readConfiguration();
      const configurationErrors = validateConfiguration(configuration);

      if (configurationErrors.length > 0) {
        void vscode.window.showErrorMessage(configurationErrors[0]);
        return;
      }

      const request = createPreparedRequest(
        userInput.trim(),
        normalizedUrl,
        configuration
      );

      await context.workspaceState.update(LAST_REQUEST_KEY, request);

      outputChannel.show(true);
      logPreparedRequest(outputChannel, request);

      try {
        const report = await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: "Autonome Website/API-Analyse",
            cancellable: false
          },
          async (progress) =>
            analysisQueue.enqueue(request, (snapshot) => {
              progress.report({
                message: formatProgressMessage(snapshot)
              });
              logProgressSnapshot(outputChannel, request, snapshot);
            }, async (notifyProgress) =>
              runAnalysis(request, outputChannel, notifyProgress)
            )
        );

        await context.workspaceState.update(LAST_REQUEST_KEY, report.request);
        await context.workspaceState.update(
          LAST_REPORT_MARKDOWN_KEY,
          report.artifactRoot ? path.join(report.artifactRoot, "report.md") : undefined
        );

        const detailParts = [
          `${report.pages.length} Seiten`,
          `${report.discovery.summary.totalEndpoints} Endpoints`,
          `${report.warnings.length} Warnungen`
        ];
        const action = await vscode.window.showInformationMessage(
          `Analyse abgeschlossen: ${detailParts.join(", ")}${
            report.artifactRoot ? `, Artefakte unter ${report.artifactRoot}` : ""
          }.`,
          ...(report.artifactRoot ? ["Bericht oeffnen"] : []),
          "Output anzeigen"
        );
        if (action === "Bericht oeffnen" && report.artifactRoot) {
          await openReportDocument(path.join(report.artifactRoot, "report.md"));
        } else if (action === "Output anzeigen") {
          outputChannel.show(true);
        }
      } catch (error) {
        const message = getErrorMessage(error);
        outputChannel.appendLine(`[Fehler] ${message}`);
        void vscode.window.showErrorMessage(
          `Die Analyse fuer ${request.targetUrl} ist fehlgeschlagen: ${message}`
        );
      }
    }
  );

  const openLastReportCommand = vscode.commands.registerCommand(
    "websiteApiAnalysis.openLastReport",
    async () => {
      const lastReportPath = context.workspaceState.get<string>(LAST_REPORT_MARKDOWN_KEY);
      if (!lastReportPath) {
        void vscode.window.showInformationMessage(
          "Es ist noch kein gespeicherter Bericht verfuegbar. Starte zuerst eine Analyse mit Artefakt-Ausgabe."
        );
        return;
      }

      try {
        await fs.access(lastReportPath);
        await openReportDocument(lastReportPath);
      } catch {
        void vscode.window.showWarningMessage(
          `Der letzte Bericht wurde nicht gefunden: ${lastReportPath}`
        );
      }
    }
  );

  context.subscriptions.push(startAnalysisCommand, openLastReportCommand);
}

export function deactivate(): void {
  // Die Queue arbeitet nur waehrend die Extension aktiv ist.
}

async function runAnalysis(
  request: PreparedAnalysisRequest,
  outputChannel: vscode.OutputChannel,
  notifyProgress: (snapshot: AnalysisProgressSnapshot) => void
): Promise<AnalysisReport> {
  const startedAt = new Date().toISOString();
  const runtimeContext: AnalysisRuntimeContext = {
    request,
    outputChannel,
    artifactRoot: await ensureArtifactRoot(request),
    deadline: Date.now() + request.configuration.analysisTimeoutMs,
    resourceCache: new Map<string, CapturedResource>(),
    scopeMatcher: createScopeMatcher(request)
  };
  const crawlQueue: CrawlQueueEntry[] = [
    {
      url: request.targetUrl,
      depth: 0
    }
  ];
  const queuedUrls = new Set<string>([request.targetUrl]);
  const visitedUrls = new Set<string>();
  const pages: CapturedPage[] = [];
  const network: NetworkRecord[] = [];
  const warnings: string[] = [];
  let capturedScripts = 0;
  let capturedAssets = 0;

  outputChannel.appendLine(
    `[Analyse] ${request.id} gestartet. Scope=${request.configuration.scopeMode}, maxDepth=${request.configuration.maxCrawlDepth}, maxPages=${request.configuration.maxPages}`
  );

  while (crawlQueue.length > 0 && pages.length < request.configuration.maxPages) {
    if (Date.now() > runtimeContext.deadline) {
      warnings.push("Das Gesamt-Timeout wurde erreicht; der Crawl wurde beendet.");
      outputChannel.appendLine("[Analyse] Gesamt-Timeout erreicht, Crawl wird beendet.");
      break;
    }

    const nextEntry = crawlQueue.shift();
    if (!nextEntry) {
      break;
    }

    const canonicalPageUrl = normalizeUrlCandidate(nextEntry.url);
    queuedUrls.delete(canonicalPageUrl);

    if (visitedUrls.has(canonicalPageUrl)) {
      continue;
    }

    visitedUrls.add(canonicalPageUrl);
    notifyProgress(
      createProgressSnapshot(request, "running", {
        message: `Analysiere Seite ${pages.length + 1} von maximal ${request.configuration.maxPages}`,
        queuedCount: crawlQueue.length,
        processedPages: pages.length,
        discoveredPages: visitedUrls.size + crawlQueue.length,
        capturedScripts,
        capturedAssets,
        currentUrl: canonicalPageUrl
      })
    );

    const page = await analyzePage(nextEntry, runtimeContext);
    pages.push(page);
    network.push(...page.network);
    capturedScripts += page.scripts.length;
    capturedAssets += page.assets.length;
    warnings.push(...page.warnings);

    outputChannel.appendLine(
      `[Seite] ${page.url} -> Status ${page.statusCode ?? "n/a"}, ${page.internalLinks.length} interne Links, ${page.scripts.length} Skripte, ${page.assets.length} Assets`
    );

    if (nextEntry.depth >= request.configuration.maxCrawlDepth) {
      continue;
    }

    for (const candidate of page.internalLinks) {
      if (
        visitedUrls.has(candidate) ||
        queuedUrls.has(candidate) ||
        pages.length + crawlQueue.length >= request.configuration.maxPages
      ) {
        continue;
      }

      crawlQueue.push({
        url: candidate,
        depth: nextEntry.depth + 1,
        discoveredFrom: page.url
      });
      queuedUrls.add(candidate);
    }

    notifyProgress(
      createProgressSnapshot(request, "running", {
        message: `Queue aktualisiert: ${crawlQueue.length} Seiten offen`,
        queuedCount: crawlQueue.length,
        processedPages: pages.length,
        discoveredPages: visitedUrls.size + crawlQueue.length,
        capturedScripts,
        capturedAssets,
        currentUrl: page.url
      })
    );
  }

  if (crawlQueue.length > 0 && pages.length >= request.configuration.maxPages) {
    warnings.push(
      "Die maximale Seitenanzahl wurde erreicht; weitere interne Links wurden nicht mehr verarbeitet."
    );
  }

  const completedAt = new Date().toISOString();
  const finalProgress = createProgressSnapshot(request, "completed", {
    message: "Analyse abgeschlossen",
    queuedCount: crawlQueue.length,
    processedPages: pages.length,
    discoveredPages: visitedUrls.size + crawlQueue.length,
    capturedScripts,
    capturedAssets,
    completedAt
  });
  const discovery = buildDiscoveryReport(pages, network);
  const artifacts = await generateArtifacts(runtimeContext, discovery, request);
  const reportBase = {
    request,
    progress: finalProgress,
    pages,
    network,
    discovery,
    artifacts,
    warnings: Array.from(new Set(warnings)),
    artifactRoot: runtimeContext.artifactRoot,
    startedAt,
    completedAt,
    durationMs: new Date(completedAt).getTime() - new Date(startedAt).getTime()
  };
  const report: AnalysisReport = {
    ...reportBase,
    structured: buildStructuredAnalysisReport(reportBase)
  };

  await writeAnalysisReport(runtimeContext, report);
  notifyProgress(finalProgress);
  logReportSummary(outputChannel, report);

  return report;
}

async function analyzePage(
  entry: CrawlQueueEntry,
  runtime: AnalysisRuntimeContext
): Promise<CapturedPage> {
  const network: NetworkRecord[] = [];
  const warnings: string[] = [];
  const normalizedUrl = normalizeUrlCandidate(entry.url);
  const pageUrl = new URL(normalizedUrl);
  const inScope = runtime.scopeMatcher(pageUrl);
  const htmlResult = await captureTextResponse({
    url: normalizedUrl,
    method: "GET",
    resourceType: "document",
    sourceUrl: entry.discoveredFrom,
    inScope,
    timeoutMs: runtime.request.configuration.requestTimeoutMs
  });

  network.push(htmlResult.record);

  if (!htmlResult.record.ok || !htmlResult.bodyText) {
    warnings.push(
      `HTML von ${normalizedUrl} konnte nicht gelesen werden: ${
        htmlResult.record.error ?? `HTTP ${htmlResult.record.statusCode ?? "n/a"}`
      }`
    );

    return {
      url: normalizedUrl,
      depth: entry.depth,
      discoveredFrom: entry.discoveredFrom,
      inScope,
      statusCode: htmlResult.record.statusCode,
      htmlSize: 0,
      internalLinks: [],
      externalLinks: [],
      scripts: [],
      assets: [],
      forms: [],
      inlineScriptCount: 0,
      inlineScriptSnippets: [],
      discoveredSignals: [],
      network,
      warnings
    };
  }

  const html = htmlResult.bodyText;
  const htmlArtifactPath = await writeTextArtifact(
    runtime,
    "pages",
    normalizedUrl,
    html,
    ".html"
  );
  const references = extractHtmlReferences(html, pageUrl, runtime.scopeMatcher);
  const discoveredSignals = [
    ...createFormDiscoverySignals(
      references.forms,
      normalizedUrl,
      htmlArtifactPath
    ),
    ...createInlineScriptDiscoverySignals(
      references.inlineScriptBlocks,
      normalizedUrl,
      htmlArtifactPath,
      inScope
    )
  ];
  const scripts = await captureReferencedResources(
    references.scripts,
    "script",
    normalizedUrl,
    runtime,
    network
  );
  const assets = await captureReferencedResources(
    references.assets,
    "asset",
    normalizedUrl,
    runtime,
    network
  );

  return {
    url: normalizedUrl,
    depth: entry.depth,
    discoveredFrom: entry.discoveredFrom,
    inScope,
    statusCode: htmlResult.record.statusCode,
    title: extractHtmlTitle(html),
    htmlArtifactPath,
    htmlSize: Buffer.byteLength(html, "utf8"),
    internalLinks: references.internalLinks,
    externalLinks: references.externalLinks,
    scripts,
    assets,
    forms: references.forms,
    inlineScriptCount: references.inlineScriptSnippets.length,
    inlineScriptSnippets: references.inlineScriptSnippets,
    discoveredSignals: [
      ...discoveredSignals,
      ...scripts.flatMap((resource) => resource.discoveredSignals ?? [])
    ],
    network,
    warnings
  };
}

async function captureReferencedResources(
  urls: string[],
  resourceType: Exclude<ResourceType, "document">,
  sourceUrl: string,
  runtime: AnalysisRuntimeContext,
  network: NetworkRecord[]
): Promise<CapturedResource[]> {
  const resources: CapturedResource[] = [];

  for (const url of urls) {
    const cacheKey = `${resourceType}:${url}`;
    const cached = runtime.resourceCache.get(cacheKey);
    if (cached) {
      resources.push({
        ...cached,
        sourceUrl
      });
      continue;
    }

    const parsedUrl = new URL(url);
    const inScope = runtime.scopeMatcher(parsedUrl);
    const result =
      resourceType === "script"
        ? await captureTextResponse({
            url,
            method: "GET",
            resourceType,
            sourceUrl,
            inScope,
            timeoutMs: runtime.request.configuration.requestTimeoutMs
          })
        : await captureBinaryResponse({
            url,
            method: "HEAD",
            resourceType,
            sourceUrl,
            inScope,
            timeoutMs: runtime.request.configuration.requestTimeoutMs
          });

    network.push(result.record);

    const artifactPath =
      resourceType === "script" && result.bodyText
        ? await writeTextArtifact(
            runtime,
            "scripts",
            url,
            result.bodyText.slice(0, SCRIPT_TEXT_CAPTURE_LIMIT),
            pickArtifactExtension(url, ".js")
          )
        : resourceType === "asset"
          ? await writeJsonArtifact(runtime, "assets", url, {
              url,
              statusCode: result.record.statusCode,
              contentType: result.record.contentType,
              contentLength: result.record.contentLength,
              sourceUrl,
              inScope,
              error: result.record.error
            })
          : undefined;
    const discoveredSignals =
      resourceType === "script" && result.bodyText
        ? createScriptDiscoverySignals(
            result.bodyText,
            url,
            sourceUrl,
            artifactPath,
            inScope
          )
        : undefined;
    const detectedTechnologies =
      resourceType === "script" && result.bodyText
        ? detectTechnologies(result.bodyText)
        : undefined;

    const resource: CapturedResource = {
      url,
      resourceType,
      inScope,
      sourceUrl,
      statusCode: result.record.statusCode,
      contentType: result.record.contentType,
      contentLength: result.record.contentLength,
      artifactPath,
      snippet:
        resourceType === "script" && result.bodyText
          ? collapseWhitespace(result.bodyText).slice(0, INLINE_SCRIPT_PREVIEW_LENGTH)
          : undefined,
      detectedTechnologies,
      discoveredSignals,
      error: result.record.error
    };

    runtime.resourceCache.set(cacheKey, resource);
    resources.push(resource);
  }

  return resources;
}

async function captureTextResponse(options: {
  url: string;
  method: string;
  resourceType: ResourceType;
  sourceUrl?: string;
  inScope: boolean;
  timeoutMs: number;
}): Promise<FetchCaptureResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await fetch(options.url, {
      method: options.method,
      headers: {
        "user-agent": "website-api-analysis-vscode-extension"
      },
      redirect: "follow",
      signal: controller.signal
    });
    const bodyText = await response.text();

    return {
      record: {
        url: response.url || options.url,
        method: options.method,
        resourceType: options.resourceType,
        sourceUrl: options.sourceUrl,
        statusCode: response.status,
        ok: response.ok,
        durationMs: Date.now() - start,
        contentType: response.headers.get("content-type") ?? undefined,
        contentLength: parseContentLength(response.headers.get("content-length")),
        inScope: options.inScope
      },
      bodyText
    };
  } catch (error) {
    return {
      record: {
        url: options.url,
        method: options.method,
        resourceType: options.resourceType,
        sourceUrl: options.sourceUrl,
        ok: false,
        durationMs: Date.now() - start,
        inScope: options.inScope,
        error: getErrorMessage(error)
      }
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function captureBinaryResponse(options: {
  url: string;
  method: string;
  resourceType: Exclude<ResourceType, "document" | "script">;
  sourceUrl?: string;
  inScope: boolean;
  timeoutMs: number;
}): Promise<FetchCaptureResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs);

  try {
    const response = await fetch(options.url, {
      method: options.method,
      headers: {
        "user-agent": "website-api-analysis-vscode-extension"
      },
      redirect: "follow",
      signal: controller.signal
    });

    if (options.method === "HEAD") {
      return {
        record: {
          url: response.url || options.url,
          method: options.method,
          resourceType: options.resourceType,
          sourceUrl: options.sourceUrl,
          statusCode: response.status,
          ok: response.ok,
          durationMs: Date.now() - start,
          contentType: response.headers.get("content-type") ?? undefined,
          contentLength: parseContentLength(response.headers.get("content-length")),
          inScope: options.inScope
        }
      };
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return {
      record: {
        url: response.url || options.url,
        method: options.method,
        resourceType: options.resourceType,
        sourceUrl: options.sourceUrl,
        statusCode: response.status,
        ok: response.ok,
        durationMs: Date.now() - start,
        contentType: response.headers.get("content-type") ?? undefined,
        contentLength:
          parseContentLength(response.headers.get("content-length")) ?? buffer.byteLength,
        inScope: options.inScope
      },
      bodyBuffer: buffer
    };
  } catch (error) {
    if (options.method === "HEAD") {
      return captureBinaryResponse({
        ...options,
        method: "GET"
      });
    }

    return {
      record: {
        url: options.url,
        method: options.method,
        resourceType: options.resourceType,
        sourceUrl: options.sourceUrl,
        ok: false,
        durationMs: Date.now() - start,
        inScope: options.inScope,
        error: getErrorMessage(error)
      }
    };
  } finally {
    clearTimeout(timeout);
  }
}

function extractHtmlReferences(
  html: string,
  baseUrl: URL,
  isInScope: (candidate: URL) => boolean
): HtmlReferenceSet {
  const internalLinks = new Set<string>();
  const externalLinks = new Set<string>();
  const scripts = new Set<string>();
  const assets = new Set<string>();

  for (const href of extractTagAttributeValues(html, "a", "href")) {
    const resolved = resolveReference(baseUrl, href);
    if (!resolved) {
      continue;
    }

    if (isInScope(new URL(resolved))) {
      internalLinks.add(resolved);
    } else {
      externalLinks.add(resolved);
    }
  }

  for (const scriptUrl of extractTagAttributeValues(html, "script", "src")) {
    const resolved = resolveReference(baseUrl, scriptUrl);
    if (resolved) {
      scripts.add(resolved);
    }
  }

  const assetSelectors: Array<[string, string]> = [
    ["img", "src"],
    ["link", "href"],
    ["source", "src"],
    ["video", "src"],
    ["audio", "src"],
    ["iframe", "src"],
    ["embed", "src"],
    ["object", "data"]
  ];

  for (const [tagName, attributeName] of assetSelectors) {
    for (const value of extractTagAttributeValues(html, tagName, attributeName)) {
      const resolved = resolveReference(baseUrl, value);
      if (resolved) {
        assets.add(resolved);
      }
    }
  }

  return {
    internalLinks: Array.from(internalLinks),
    externalLinks: Array.from(externalLinks),
    scripts: Array.from(scripts),
    assets: Array.from(assets),
    forms: extractHtmlForms(html, baseUrl, isInScope),
    inlineScriptSnippets: extractInlineScriptSnippets(html),
    inlineScriptBlocks: extractInlineScriptBlocks(html)
  };
}

function extractTagAttributeValues(
  html: string,
  tagName: string,
  attributeName: string
): string[] {
  const values: string[] = [];
  const tagPattern = new RegExp(`<${tagName}\\b[^>]*>`, "gi");
  let tagMatch: RegExpExecArray | null;

  while ((tagMatch = tagPattern.exec(html)) !== null) {
    const tag = tagMatch[0];
    const rawValue = extractAttributeValue(tag, attributeName);

    if (!rawValue) {
      continue;
    }

    values.push(rawValue.trim());
  }

  return values;
}

function extractAttributeValue(
  tag: string,
  attributeName: string
): string | undefined {
  const attributePattern = new RegExp(
    `\\b${attributeName}\\s*=\\s*(?:"([^"]+)"|'([^']+)'|([^\\s>]+))`,
    "i"
  );
  const attributeMatch = tag.match(attributePattern);
  return attributeMatch?.[1] ?? attributeMatch?.[2] ?? attributeMatch?.[3];
}

function extractInlineScriptSnippets(html: string): string[] {
  const snippets: string[] = [];
  const pattern = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while (
    (match = pattern.exec(html)) !== null &&
    snippets.length < INLINE_SCRIPT_SNIPPET_LIMIT
  ) {
    const collapsed = collapseWhitespace(match[1] ?? "");
    if (collapsed) {
      snippets.push(collapsed.slice(0, INLINE_SCRIPT_PREVIEW_LENGTH));
    }
  }

  return snippets;
}

function extractInlineScriptBlocks(html: string): string[] {
  const blocks: string[] = [];
  const pattern = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;

  while (
    (match = pattern.exec(html)) !== null &&
    blocks.length < INLINE_SCRIPT_ANALYSIS_LIMIT
  ) {
    const source = (match[1] ?? "").trim();
    if (source) {
      blocks.push(source.slice(0, SCRIPT_TEXT_CAPTURE_LIMIT));
    }
  }

  return blocks;
}

function extractHtmlForms(
  html: string,
  baseUrl: URL,
  isInScope: (candidate: URL) => boolean
): CapturedForm[] {
  const forms: CapturedForm[] = [];
  const pattern = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(html)) !== null) {
    const openingTag = `<form${match[1] ?? ""}>`;
    const body = match[2] ?? "";
    const action =
      resolveReference(baseUrl, extractAttributeValue(openingTag, "action") ?? "") ??
      normalizeUrlCandidate(baseUrl.toString());
    const method = (
      extractAttributeValue(openingTag, "method") ?? "GET"
    ).toUpperCase();
    const enctype = extractAttributeValue(openingTag, "enctype");
    const inputNames = extractFormInputNames(body);
    const inScope = isInScope(new URL(action));

    forms.push({
      action,
      method,
      enctype,
      inputNames,
      inScope,
      snippet: collapseWhitespace(match[0]).slice(0, INLINE_SCRIPT_PREVIEW_LENGTH)
    });
  }

  return forms;
}

function extractFormInputNames(formHtml: string): string[] {
  const names = new Set<string>();
  const pattern = /<(?:input|select|textarea|button)\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(formHtml)) !== null) {
    const name = extractAttributeValue(match[0], "name");
    if (name) {
      names.add(name.trim());
    }
  }

  return Array.from(names);
}

function extractHtmlTitle(html: string): string | undefined {
  const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const title = match?.[1] ? collapseWhitespace(match[1]) : "";
  return title || undefined;
}

function resolveReference(baseUrl: URL, rawValue: string): string | undefined {
  const trimmed = rawValue.trim();
  if (
    !trimmed ||
    trimmed.startsWith("#") ||
    trimmed.startsWith("javascript:") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("tel:") ||
    trimmed.startsWith("data:")
  ) {
    return undefined;
  }

  try {
    return normalizeUrlCandidate(new URL(trimmed, baseUrl).toString());
  } catch {
    return undefined;
  }
}

function createFormDiscoverySignals(
  forms: CapturedForm[],
  pageUrl: string,
  artifactPath?: string
): DiscoverySignal[] {
  return forms.map((form) => ({
    endpoint: form.action,
    category: "form",
    methods: [form.method],
    queryParameters: collectQueryParameters(form.action),
    payloadHints: form.inputNames.length > 0 ? [`Felder: ${form.inputNames.join(", ")}`] : [],
    technologies: ["html-form"],
    evidence: {
      type: "html-form",
      pageUrl,
      sourceUrl: pageUrl,
      artifactPath,
      detail: `HTML-Formularziel ${form.method} ${form.action}`,
      snippet: form.snippet
    },
    relevance: form.inputNames.length >= 2 ? "high" : "medium",
    confidence: "high",
    inScope: form.inScope,
    notes: form.enctype ? [`enctype=${form.enctype}`] : []
  }));
}

function createInlineScriptDiscoverySignals(
  scriptBlocks: string[],
  pageUrl: string,
  artifactPath: string | undefined,
  inScope: boolean
): DiscoverySignal[] {
  return scriptBlocks.flatMap((block, index) =>
    analyzeSourceForSignals(
      block,
      pageUrl,
      {
        type: "inline-script",
        pageUrl,
        sourceUrl: pageUrl,
        artifactPath,
        detail: `Inline-Skript ${index + 1} auf ${pageUrl}`
      },
      inScope
    )
  );
}

function createScriptDiscoverySignals(
  scriptSource: string,
  scriptUrl: string,
  pageUrl: string,
  artifactPath: string | undefined,
  inScope: boolean
): DiscoverySignal[] {
  return analyzeSourceForSignals(
    scriptSource,
    scriptUrl,
    {
      type: "script",
      pageUrl,
      sourceUrl: scriptUrl,
      artifactPath,
      detail: `Externes Skript ${scriptUrl}`
    },
    inScope
  );
}

function analyzeSourceForSignals(
  sourceText: string,
  baseUrl: string,
  evidenceBase: Omit<DiscoveryEvidence, "snippet">,
  defaultInScope: boolean
): DiscoverySignal[] {
  const signals: DiscoverySignal[] = [];
  const seen = new Set<string>();
  const technologies = detectTechnologies(sourceText);

  const pushSignal = (
    endpointCandidate: string,
    categoryHint: EndpointCategory | undefined,
    methodHint: string | undefined,
    snippetSource: string,
    confidence: DiscoveryRelevance,
    extraPayloadHints: string[] = [],
    extraNotes: string[] = []
  ): void => {
    const endpoint = normalizeEndpointCandidate(endpointCandidate, baseUrl);
    if (!endpoint) {
      return;
    }

    const category = categoryHint ?? inferEndpointCategory(endpoint, snippetSource);
    const methods = category === "websocket"
      ? ["CONNECT"]
      : category === "sse"
        ? ["GET"]
        : methodHint
          ? [methodHint.toUpperCase()]
          : [];
    const key = `${category}:${endpoint}:${methods.join(",")}`;
    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    signals.push({
      endpoint,
      category,
      methods,
      queryParameters: collectQueryParameters(endpoint),
      payloadHints: Array.from(
        new Set([
          ...derivePayloadHints(snippetSource, category),
          ...extraPayloadHints
        ])
      ),
      technologies,
      evidence: {
        ...evidenceBase,
        snippet: collapseWhitespace(snippetSource).slice(0, 280)
      },
      relevance: inferSignalRelevance(category, endpoint, methods),
      confidence,
      inScope: inferEndpointInScope(endpoint, baseUrl, defaultInScope),
      notes: extraNotes
    });
  };

  const fetchPattern = /fetch\(\s*(['"`])([^'"`]+)\1([\s\S]{0,240})\)/gi;
  let match: RegExpExecArray | null;
  while ((match = fetchPattern.exec(sourceText)) !== null) {
    const methodMatch = match[3]?.match(/\bmethod\s*:\s*['"`]([a-z]+)['"`]/i);
    pushSignal(
      match[2],
      undefined,
      methodMatch?.[1],
      extractSnippetAround(sourceText, match.index ?? 0),
      /query\s*:|mutation\s*:|subscription\s*:|\bgql`/i.test(match[0])
        ? "high"
        : "medium"
    );
  }

  const axiosMethodPattern =
    /axios\.(get|post|put|patch|delete|head|options)\(\s*(['"`])([^'"`]+)\2/gi;
  while ((match = axiosMethodPattern.exec(sourceText)) !== null) {
    pushSignal(
      match[3],
      undefined,
      match[1],
      extractSnippetAround(sourceText, match.index ?? 0),
      "medium"
    );
  }

  const axiosConfigPattern = /axios\(\s*\{[\s\S]{0,400}?\}\s*\)/gi;
  while ((match = axiosConfigPattern.exec(sourceText)) !== null) {
    const urlMatch = match[0].match(/\burl\s*:\s*(['"`])([^'"`]+)\1/i);
    if (!urlMatch?.[2]) {
      continue;
    }
    const methodMatch = match[0].match(/\bmethod\s*:\s*['"`]([a-z]+)['"`]/i);
    pushSignal(
      urlMatch[2],
      undefined,
      methodMatch?.[1],
      collapseWhitespace(match[0]),
      "medium"
    );
  }

  const xhrPattern =
    /\.open\(\s*(['"`])([A-Z]+)\1\s*,\s*(['"`])([^'"`]+)\3/gi;
  while ((match = xhrPattern.exec(sourceText)) !== null) {
    pushSignal(
      match[4],
      undefined,
      match[2],
      extractSnippetAround(sourceText, match.index ?? 0),
      "medium"
    );
  }

  const websocketPattern = /new\s+WebSocket\(\s*(['"`])([^'"`]+)\1/gi;
  while ((match = websocketPattern.exec(sourceText)) !== null) {
    pushSignal(
      match[2],
      "websocket",
      "CONNECT",
      extractSnippetAround(sourceText, match.index ?? 0),
      "high"
    );
  }

  const eventSourcePattern = /new\s+EventSource\(\s*(['"`])([^'"`]+)\1/gi;
  while ((match = eventSourcePattern.exec(sourceText)) !== null) {
    pushSignal(
      match[2],
      "sse",
      "GET",
      extractSnippetAround(sourceText, match.index ?? 0),
      "high"
    );
  }

  const genericUrlPattern =
    /(['"`])((?:https?:\/\/|wss?:\/\/|\/)[^'"`\s]{2,})\1/gi;
  while ((match = genericUrlPattern.exec(sourceText)) !== null) {
    if (!looksLikeEndpointCandidate(match[2])) {
      continue;
    }
    pushSignal(
      match[2],
      undefined,
      undefined,
      extractSnippetAround(sourceText, match.index ?? 0),
      "low"
    );
  }

  return signals;
}

function detectTechnologies(sourceText: string): string[] {
  const detections: Array<[RegExp, string]> = [
    [/\bfetch\s*\(/i, "fetch"],
    [/\baxios\b/i, "axios"],
    [/\bXMLHttpRequest\b/i, "xmlhttprequest"],
    [/\bgraphql\b|\bgql`/i, "graphql"],
    [/\bApollo(Client|Link|Provider)?\b/i, "apollo"],
    [/\bgraphql-request\b/i, "graphql-request"],
    [/\bRelay(Environment|Modern)?\b/i, "relay"],
    [/\bnew\s+WebSocket\s*\(/i, "websocket"],
    [/\bsocket\.io\b|\bio\s*\(/i, "socket.io"],
    [/\bnew\s+EventSource\s*\(/i, "eventsource"],
    [/\bFormData\s*\(/i, "formdata"]
  ];

  return detections
    .filter(([pattern]) => pattern.test(sourceText))
    .map(([, name]) => name);
}

function buildDiscoveryReport(
  pages: CapturedPage[],
  network: NetworkRecord[]
): DiscoveryReport {
  const signals = [
    ...pages.flatMap((page) => page.discoveredSignals),
    ...network.flatMap((record) => createNetworkDiscoverySignals(record))
  ];
  const endpointMap = new Map<string, EndpointDiscovery>();

  for (const signal of signals) {
    const key = `${signal.category}:${signal.endpoint}`;
    const existing = endpointMap.get(key);
    if (!existing) {
      const parsed = parseEndpointParts(signal.endpoint);
      endpointMap.set(key, {
        endpoint: signal.endpoint,
        category: signal.category,
        methods: Array.from(new Set(signal.methods)),
        host: parsed.host,
        path: parsed.path,
        queryParameters: Array.from(new Set(signal.queryParameters)),
        payloadHints: Array.from(new Set(signal.payloadHints)),
        technologies: Array.from(new Set(signal.technologies)),
        evidence: [signal.evidence],
        relevance: signal.relevance,
        confidence: signal.confidence,
        inScope: signal.inScope,
        notes: Array.from(new Set(signal.notes))
      });
      continue;
    }

    existing.methods = Array.from(new Set([...existing.methods, ...signal.methods]));
    existing.queryParameters = Array.from(
      new Set([...existing.queryParameters, ...signal.queryParameters])
    );
    existing.payloadHints = Array.from(
      new Set([...existing.payloadHints, ...signal.payloadHints])
    );
    existing.technologies = Array.from(
      new Set([...existing.technologies, ...signal.technologies])
    );
    existing.evidence = dedupeEvidence([...existing.evidence, signal.evidence]);
    existing.relevance = maxRelevance(existing.relevance, signal.relevance);
    existing.confidence = maxRelevance(existing.confidence, signal.confidence);
    existing.inScope = existing.inScope || signal.inScope;
    existing.notes = Array.from(new Set([...existing.notes, ...signal.notes]));
  }

  const endpoints = Array.from(endpointMap.values()).sort(compareDiscoveries);
  const technologies = buildTechnologyDiscoveries(endpoints);
  const byCategory: Record<EndpointCategory, number> = {
    rest: 0,
    graphql: 0,
    websocket: 0,
    sse: 0,
    form: 0,
    other: 0
  };

  for (const endpoint of endpoints) {
    byCategory[endpoint.category] += 1;
  }

  return {
    endpoints,
    technologies,
    summary: {
      totalEndpoints: endpoints.length,
      byCategory,
      totalTechnologies: technologies.length
    }
  };
}

async function generateArtifacts(
  runtime: AnalysisRuntimeContext,
  discovery: DiscoveryReport,
  request: PreparedAnalysisRequest
): Promise<ArtifactGenerationReport> {
  const generatedAt = new Date().toISOString();
  const endpointArtifacts: EndpointArtifactBundle[] = [];
  const summary: ArtifactGenerationSummary = {
    totalEndpointDirectories: 0,
    curlExamples: 0,
    fetchExamples: 0,
    playwrightScripts: 0,
    metadataFiles: 0,
    manifestFiles: 0
  };

  for (const [index, endpoint] of discovery.endpoints.entries()) {
    const directoryName = createEndpointDirectoryName(endpoint, index);
    const relativeDirectory = path.join("generated", "endpoints", directoryName);
    const directoryPath = runtime.artifactRoot
      ? path.join(runtime.artifactRoot, relativeDirectory)
      : undefined;
    const assumptions = buildEndpointAssumptions(endpoint);
    const bundle: EndpointArtifactBundle = {
      endpoint: endpoint.endpoint,
      category: endpoint.category,
      methods: endpoint.methods.length > 0
        ? endpoint.methods
        : [inferPrimaryMethod(endpoint)],
      directoryName,
      directoryPath,
      assumptions,
      needsBrowserAutomation: shouldGeneratePlaywright(endpoint),
      artifacts: []
    };

    if (directoryPath) {
      await fs.mkdir(directoryPath, { recursive: true });
    }

    const metadataRelativePath = path.join(relativeDirectory, "endpoint.json");
    const metadataAbsolutePath = await writeGeneratedArtifact(
      runtime,
      metadataRelativePath,
      JSON.stringify(
        {
          endpoint: endpoint.endpoint,
          category: endpoint.category,
          methods: bundle.methods,
          host: endpoint.host,
          path: endpoint.path,
          queryParameters: endpoint.queryParameters,
          payloadHints: endpoint.payloadHints,
          technologies: endpoint.technologies,
          relevance: endpoint.relevance,
          confidence: endpoint.confidence,
          inScope: endpoint.inScope,
          assumptions,
          evidence: endpoint.evidence,
          notes: endpoint.notes
        },
        null,
        2
      )
    );
    bundle.artifacts.push({
      kind: "metadata",
      fileName: "endpoint.json",
      relativePath: metadataRelativePath,
      absolutePath: metadataAbsolutePath,
      description: "Metadaten, Belege und Annahmen fuer diesen Endpoint"
    });
    summary.metadataFiles += 1;

    const curlRelativePath = path.join(relativeDirectory, "curl.sh");
    const curlAbsolutePath = await writeGeneratedArtifact(
      runtime,
      curlRelativePath,
      generateCurlExample(endpoint, request)
    );
    bundle.artifacts.push({
      kind: "curl",
      fileName: "curl.sh",
      relativePath: curlRelativePath,
      absolutePath: curlAbsolutePath,
      description: "Reproduzierbares curl-Beispiel mit Platzhaltern fuer Auth und Payload"
    });
    summary.curlExamples += 1;

    const fetchRelativePath = path.join(relativeDirectory, "fetch.mjs");
    const fetchAbsolutePath = await writeGeneratedArtifact(
      runtime,
      fetchRelativePath,
      generateFetchExample(endpoint)
    );
    bundle.artifacts.push({
      kind: "fetch",
      fileName: "fetch.mjs",
      relativePath: fetchRelativePath,
      absolutePath: fetchAbsolutePath,
      description: "Node-/Browser-kompatibles fetch-Beispiel mit dokumentierten Annahmen"
    });
    summary.fetchExamples += 1;

    if (bundle.needsBrowserAutomation) {
      const playwrightRelativePath = path.join(relativeDirectory, "playwright.spec.ts");
      const playwrightAbsolutePath = await writeGeneratedArtifact(
        runtime,
        playwrightRelativePath,
        generatePlaywrightExample(endpoint, request)
      );
      bundle.artifacts.push({
        kind: "playwright",
        fileName: "playwright.spec.ts",
        relativePath: playwrightRelativePath,
        absolutePath: playwrightAbsolutePath,
        description: "Browserbasierter Reproduktions-Flow fuer komplexere oder sessionabhaengige Requests"
      });
      summary.playwrightScripts += 1;
    }

    endpointArtifacts.push(bundle);
  }

  summary.totalEndpointDirectories = endpointArtifacts.length;

  const report: ArtifactGenerationReport = {
    generatedAt,
    writtenToDisk: Boolean(runtime.artifactRoot),
    endpointArtifacts,
    summary
  };

  const manifestRelativePath = path.join("generated", "manifest.json");
  const manifestBundle: EndpointArtifactBundle = {
    endpoint: "__manifest__",
    category: "other",
    methods: [],
    directoryName: "generated",
    directoryPath: runtime.artifactRoot
      ? path.join(runtime.artifactRoot, "generated")
      : undefined,
    assumptions: [
      "Dieses Manifest beschreibt alle erzeugten Endpoint-Artefakte der Analyse."
    ],
    needsBrowserAutomation: false,
    artifacts: [
      {
        kind: "manifest",
        fileName: "manifest.json",
        relativePath: manifestRelativePath,
        absolutePath: undefined,
        description: "Gesamtindex aller generierten Skripte und Artefakte"
      }
    ]
  };

  summary.manifestFiles += 1;
  endpointArtifacts.unshift(manifestBundle);

  const manifestAbsolutePath = await writeGeneratedArtifact(
    runtime,
    manifestRelativePath,
    JSON.stringify(report, null, 2)
  );
  manifestBundle.artifacts[0].absolutePath = manifestAbsolutePath;

  return report;
}

function createNetworkDiscoverySignals(record: NetworkRecord): DiscoverySignal[] {
  if (!record.ok || !looksLikeNetworkEndpoint(record)) {
    return [];
  }

  const category = inferEndpointCategory(record.url, record.contentType ?? "");
  return [
    {
      endpoint: record.url,
      category,
      methods:
        record.method && !["HEAD"].includes(record.method.toUpperCase())
          ? [record.method.toUpperCase()]
          : [],
      queryParameters: collectQueryParameters(record.url),
      payloadHints: deriveNetworkPayloadHints(record),
      technologies: category === "graphql" ? ["graphql"] : [],
      evidence: {
        type: "network",
        pageUrl: record.sourceUrl,
        sourceUrl: record.url,
        detail: `Beobachteter Netzwerkverkehr ${record.method} ${record.url}`
      },
      relevance: inferSignalRelevance(category, record.url, [record.method]),
      confidence: "high",
      inScope: record.inScope,
      notes:
        record.statusCode !== undefined ? [`HTTP-Status ${record.statusCode}`] : []
    }
  ];
}

function buildTechnologyDiscoveries(
  endpoints: EndpointDiscovery[]
): TechnologyDiscovery[] {
  const technologyMap = new Map<string, TechnologyDiscovery>();

  for (const endpoint of endpoints) {
    for (const technology of endpoint.technologies) {
      const existing = technologyMap.get(technology);
      if (!existing) {
        technologyMap.set(technology, {
          name: technology,
          evidence: endpoint.evidence.slice(0, 3),
          relatedEndpoints: [endpoint.endpoint],
          relevance: endpoint.relevance
        });
        continue;
      }

      existing.evidence = dedupeEvidence([
        ...existing.evidence,
        ...endpoint.evidence.slice(0, 2)
      ]);
      existing.relatedEndpoints = Array.from(
        new Set([...existing.relatedEndpoints, endpoint.endpoint])
      );
      existing.relevance = maxRelevance(existing.relevance, endpoint.relevance);
    }
  }

  return Array.from(technologyMap.values()).sort(
    (left, right) =>
      relevanceToRank(right.relevance) - relevanceToRank(left.relevance) ||
      right.relatedEndpoints.length - left.relatedEndpoints.length ||
      left.name.localeCompare(right.name)
  );
}

function dedupeEvidence(evidence: DiscoveryEvidence[]): DiscoveryEvidence[] {
  const seen = new Set<string>();
  return evidence.filter((entry) => {
    const key = [
      entry.type,
      entry.pageUrl,
      entry.sourceUrl,
      entry.artifactPath,
      entry.detail,
      entry.snippet
    ].join("|");
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function compareDiscoveries(left: EndpointDiscovery, right: EndpointDiscovery): number {
  return (
    relevanceToRank(right.relevance) - relevanceToRank(left.relevance) ||
    relevanceToRank(right.confidence) - relevanceToRank(left.confidence) ||
    left.category.localeCompare(right.category) ||
    left.endpoint.localeCompare(right.endpoint)
  );
}

function parseEndpointParts(endpoint: string): { host?: string; path?: string } {
  try {
    const parsed = new URL(endpoint);
    return {
      host: parsed.host,
      path: parsed.pathname || "/"
    };
  } catch {
    return {
      path: endpoint
    };
  }
}

function normalizeEndpointCandidate(
  candidate: string,
  baseUrl: string
): string | undefined {
  try {
    const parsed = new URL(candidate, baseUrl);
    if (!["http:", "https:", "ws:", "wss:"].includes(parsed.protocol)) {
      return undefined;
    }
    parsed.hash = "";
    return parsed.toString();
  } catch {
    return undefined;
  }
}

function inferEndpointCategory(
  endpoint: string,
  context: string
): EndpointCategory {
  const combined = `${endpoint} ${context}`.toLowerCase();
  if (combined.includes("graphql") || /\b(query|mutation|subscription)\b/i.test(context)) {
    return "graphql";
  }
  if (endpoint.startsWith("ws://") || endpoint.startsWith("wss://")) {
    return "websocket";
  }
  if (combined.includes("eventsource") || combined.includes("text/event-stream")) {
    return "sse";
  }
  if (looksLikeRestEndpoint(endpoint)) {
    return "rest";
  }
  return "other";
}

function inferSignalRelevance(
  category: EndpointCategory,
  endpoint: string,
  methods: string[]
): DiscoveryRelevance {
  if (category === "graphql" || category === "websocket") {
    return "high";
  }
  if (category === "form" || category === "sse") {
    return "medium";
  }
  if (methods.some((method) => ["POST", "PUT", "PATCH", "DELETE"].includes(method))) {
    return "high";
  }
  if (looksLikeRestEndpoint(endpoint)) {
    return "medium";
  }
  return "low";
}

function looksLikeEndpointCandidate(candidate: string): boolean {
  const lower = candidate.toLowerCase();
  return (
    lower.startsWith("ws://") ||
    lower.startsWith("wss://") ||
    lower.includes("/api") ||
    lower.includes("graphql") ||
    lower.includes("/rest") ||
    /\/v\d+\//i.test(lower) ||
    lower.includes("/events") ||
    lower.includes("/event-stream") ||
    lower.includes("/stream") ||
    lower.includes("/sse") ||
    lower.includes("/socket") ||
    lower.includes("/ws")
  );
}

function looksLikeRestEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    return (
      !hasAssetLikeExtension(parsed.pathname) &&
      (parsed.pathname.includes("/api") ||
        parsed.pathname.includes("/rest") ||
        /\/v\d+\//i.test(parsed.pathname) ||
        parsed.searchParams.size > 0)
    );
  } catch {
    return looksLikeEndpointCandidate(endpoint);
  }
}

function looksLikeNetworkEndpoint(record: NetworkRecord): boolean {
  if (!record.url || record.resourceType === "document") {
    return false;
  }

  try {
    const parsed = new URL(record.url);
    if (hasAssetLikeExtension(parsed.pathname)) {
      return false;
    }
  } catch {
    return false;
  }

  const contentType = (record.contentType ?? "").toLowerCase();
  return (
    looksLikeEndpointCandidate(record.url) ||
    contentType.includes("application/json") ||
    contentType.includes("application/graphql") ||
    contentType.includes("text/event-stream") ||
    ["POST", "PUT", "PATCH", "DELETE"].includes(record.method.toUpperCase())
  );
}

function hasAssetLikeExtension(pathname: string): boolean {
  return /\.(?:js|mjs|cjs|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|map|mp4|mp3|wav|pdf)$/i.test(
    pathname
  );
}

function collectQueryParameters(endpoint: string): string[] {
  try {
    return Array.from(new URL(endpoint).searchParams.keys()).sort();
  } catch {
    return [];
  }
}

function derivePayloadHints(
  snippet: string,
  category: EndpointCategory
): string[] {
  const hints: string[] = [];
  if (category === "graphql") {
    hints.push("GraphQL-Muster erkannt");
  }
  if (/\bquery\b/i.test(snippet)) {
    hints.push("enthaelt query");
  }
  if (/\bmutation\b/i.test(snippet)) {
    hints.push("enthaelt mutation");
  }
  if (/\bsubscription\b/i.test(snippet)) {
    hints.push("enthaelt subscription");
  }
  if (/JSON\.stringify\s*\(/i.test(snippet)) {
    hints.push("JSON-Body");
  }
  if (/new\s+FormData\s*\(/i.test(snippet)) {
    hints.push("FormData");
  }
  return Array.from(new Set(hints));
}

function deriveNetworkPayloadHints(record: NetworkRecord): string[] {
  const hints: string[] = [];
  if (record.contentType?.includes("application/json")) {
    hints.push("JSON-Antwort");
  }
  if (record.contentType?.includes("application/graphql")) {
    hints.push("GraphQL-Content-Type");
  }
  if (record.contentType?.includes("text/event-stream")) {
    hints.push("SSE-Content-Type");
  }
  if (record.statusCode !== undefined && record.statusCode >= 400) {
    hints.push("Fehlerantwort");
  }
  return hints;
}

function extractSnippetAround(sourceText: string, index: number): string {
  const start = Math.max(0, index - 80);
  const end = Math.min(sourceText.length, index + 200);
  return sourceText.slice(start, end);
}

function inferEndpointInScope(
  endpoint: string,
  baseUrl: string,
  defaultInScope: boolean
): boolean {
  try {
    return new URL(endpoint).origin === new URL(baseUrl).origin && defaultInScope;
  } catch {
    return defaultInScope;
  }
}

function maxRelevance(
  left: DiscoveryRelevance,
  right: DiscoveryRelevance
): DiscoveryRelevance {
  return relevanceToRank(left) >= relevanceToRank(right) ? left : right;
}

function relevanceToRank(value: DiscoveryRelevance): number {
  switch (value) {
    case "high":
      return 3;
    case "medium":
      return 2;
    case "low":
    default:
      return 1;
  }
}

function readConfiguration(): ExtensionConfiguration {
  const configuration = vscode.workspace.getConfiguration("websiteApiAnalysis");

  return {
    scopeMode: configuration.get<ScopeMode>("scopeMode", "same-origin"),
    scopeAllowlist: configuration.get<string[]>("scopeAllowlist", []),
    maxCrawlDepth: configuration.get<number>("maxCrawlDepth", 2),
    maxPages: configuration.get<number>("maxPages", 25),
    analysisTimeoutMs: configuration.get<number>("analysisTimeoutMs", 60_000),
    requestTimeoutMs: configuration.get<number>("requestTimeoutMs", 15_000),
    artifactOutputMode: configuration.get<ArtifactOutputMode>(
      "artifactOutputMode",
      "workspace-folder"
    ),
    artifactOutputDirectory: configuration.get<string>(
      "artifactOutputDirectory",
      ".website-api-analysis"
    )
  };
}

function validateConfiguration(configuration: ExtensionConfiguration): string[] {
  const errors: string[] = [];

  if (configuration.maxCrawlDepth < 0) {
    errors.push("`websiteApiAnalysis.maxCrawlDepth` darf nicht negativ sein.");
  }

  if (configuration.maxPages < 1) {
    errors.push("`websiteApiAnalysis.maxPages` muss mindestens 1 sein.");
  }

  if (configuration.analysisTimeoutMs < 1_000) {
    errors.push(
      "`websiteApiAnalysis.analysisTimeoutMs` muss mindestens 1000 ms betragen."
    );
  }

  if (configuration.requestTimeoutMs < 1_000) {
    errors.push(
      "`websiteApiAnalysis.requestTimeoutMs` muss mindestens 1000 ms betragen."
    );
  }

  if (
    configuration.artifactOutputMode !== "output-channel-only" &&
    !configuration.artifactOutputDirectory.trim()
  ) {
    errors.push(
      "`websiteApiAnalysis.artifactOutputDirectory` darf nicht leer sein."
    );
  }

  if (
    configuration.scopeMode === "custom-allowlist" &&
    configuration.scopeAllowlist.length === 0
  ) {
    errors.push(
      "Bei `websiteApiAnalysis.scopeMode = custom-allowlist` muss `scopeAllowlist` mindestens einen Eintrag enthalten."
    );
  }

  return errors;
}

function createPreparedRequest(
  prompt: string,
  targetUrl: string,
  configuration: ExtensionConfiguration
): PreparedAnalysisRequest {
  return {
    id: createRequestId(),
    prompt,
    targetUrl,
    createdAt: new Date().toISOString(),
    configuration,
    artifactTarget: resolveArtifactTarget(configuration)
  };
}

function createRequestId(): string {
  return `analysis-${Date.now().toString(36)}`;
}

function resolveArtifactTarget(configuration: ExtensionConfiguration): string {
  if (configuration.artifactOutputMode === "output-channel-only") {
    return "Nur Output-Channel";
  }

  if (path.isAbsolute(configuration.artifactOutputDirectory)) {
    return configuration.artifactOutputDirectory;
  }

  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    return path.resolve(configuration.artifactOutputDirectory);
  }

  return path.join(
    workspaceFolder.uri.fsPath,
    configuration.artifactOutputDirectory
  );
}

async function ensureArtifactRoot(
  request: PreparedAnalysisRequest
): Promise<string | undefined> {
  if (request.configuration.artifactOutputMode === "output-channel-only") {
    return undefined;
  }

  const targetDirectory = path.join(request.artifactTarget, request.id);
  await fs.mkdir(targetDirectory, { recursive: true });
  return targetDirectory;
}

async function writeAnalysisReport(
  runtime: AnalysisRuntimeContext,
  report: AnalysisReport
): Promise<void> {
  if (!runtime.artifactRoot) {
    return;
  }

  const reportPath = path.join(runtime.artifactRoot, "report.json");
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2), "utf8");
  const agentReportPath = path.join(runtime.artifactRoot, "report.agent.json");
  await fs.writeFile(
    agentReportPath,
    JSON.stringify(
      {
        request: {
          id: report.request.id,
          targetUrl: report.request.targetUrl,
          createdAt: report.request.createdAt
        },
        progress: report.progress,
        structured: report.structured,
        discoverySummary: report.discovery.summary,
        artifactSummary: report.artifacts.summary,
        artifactRoot: report.artifactRoot
      },
      null,
      2
    ),
    "utf8"
  );
  const markdownReportPath = path.join(runtime.artifactRoot, "report.md");
  await fs.writeFile(markdownReportPath, renderMarkdownReport(report), "utf8");
}

async function writeGeneratedArtifact(
  runtime: AnalysisRuntimeContext,
  relativePath: string,
  content: string
): Promise<string | undefined> {
  if (!runtime.artifactRoot) {
    return undefined;
  }

  const targetPath = path.join(runtime.artifactRoot, relativePath);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, content, "utf8");
  return targetPath;
}

async function writeTextArtifact(
  runtime: AnalysisRuntimeContext,
  subDirectory: string,
  sourceUrl: string,
  content: string,
  fallbackExtension: string
): Promise<string | undefined> {
  if (!runtime.artifactRoot) {
    return undefined;
  }

  const fileName = `${createArtifactBaseName(sourceUrl)}${fallbackExtension}`;
  const targetPath = path.join(runtime.artifactRoot, subDirectory, fileName);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, content, "utf8");
  return targetPath;
}

async function writeJsonArtifact(
  runtime: AnalysisRuntimeContext,
  subDirectory: string,
  sourceUrl: string,
  payload: unknown
): Promise<string | undefined> {
  return writeTextArtifact(
    runtime,
    subDirectory,
    sourceUrl,
    JSON.stringify(payload, null, 2),
    ".json"
  );
}

function createArtifactBaseName(sourceUrl: string): string {
  const parsed = new URL(sourceUrl);
  const joinedPath = [parsed.hostname, parsed.pathname, parsed.search]
    .filter(Boolean)
    .join("-");
  const safeSegment = joinedPath.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "");
  const hash = createHash("sha1").update(sourceUrl).digest("hex").slice(0, 10);
  return `${safeSegment || "root"}-${hash}`;
}

function createEndpointDirectoryName(
  endpoint: EndpointDiscovery,
  index: number
): string {
  return `${String(index + 1).padStart(3, "0")}-${createArtifactBaseName(endpoint.endpoint)}`;
}

function buildEndpointAssumptions(endpoint: EndpointDiscovery): string[] {
  const assumptions = [
    "Authentifizierungsdaten sind nicht bekannt und muessen bei Bedarf ergaenzt werden.",
    "Generierte Payloads sind Platzhalter und sollten vor echter Nutzung validiert werden."
  ];

  if (!endpoint.inScope) {
    assumptions.push("Der Endpoint liegt ausserhalb des konfigurierten Scopes und wurde nur indirekt entdeckt.");
  }

  if (endpoint.category === "graphql") {
    assumptions.push("Das GraphQL-Beispiel nutzt eine generische Introspektions-nahe Query als Ausgangspunkt.");
  }

  if (endpoint.category === "form") {
    assumptions.push("Form-Felder stammen aus statischer HTML-Analyse und koennen dynamisch erweiterte Felder verfehlen.");
  }

  if (endpoint.category === "websocket" || endpoint.category === "sse") {
    assumptions.push("Realtime-Endpunkte benoetigen oft eine bestehende Session oder browserseitige Initialisierung.");
  }

  return Array.from(new Set([...assumptions, ...endpoint.notes]));
}

function shouldGeneratePlaywright(endpoint: EndpointDiscovery): boolean {
  if (["graphql", "websocket", "sse", "form"].includes(endpoint.category)) {
    return true;
  }

  if (endpoint.payloadHints.some((hint) => /formdata|json-body|mutation|subscription/i.test(hint))) {
    return true;
  }

  return endpoint.methods.some((method) => ["POST", "PUT", "PATCH", "DELETE"].includes(method));
}

function inferPrimaryMethod(endpoint: EndpointDiscovery): string {
  if (endpoint.methods.length > 0) {
    return endpoint.methods[0];
  }

  switch (endpoint.category) {
    case "graphql":
      return "POST";
    case "websocket":
      return "CONNECT";
    case "sse":
      return "GET";
    case "form":
      return "POST";
    case "rest":
    case "other":
    default:
      return "GET";
  }
}

function generateCurlExample(
  endpoint: EndpointDiscovery,
  request: PreparedAnalysisRequest
): string {
  const primaryMethod = inferPrimaryMethod(endpoint);
  const body = buildExampleBody(endpoint);
  const curlLines = [
    "#!/usr/bin/env bash",
    "set -euo pipefail",
    "",
    `# Analyse-Quelle: ${request.targetUrl}`,
    `# Endpoint: ${endpoint.endpoint}`,
    `# Kategorie: ${endpoint.category}`,
    "# Annahmen:",
    "# - Authorization nur bei Bedarf aktivieren oder ersetzen.",
    "# - Platzhalter-Payload vor produktiver Nutzung pruefen.",
    "",
    `API_URL=${toShellString(endpoint.endpoint)}`,
    "AUTH_HEADER='Authorization: Bearer <TOKEN>'",
    "",
    "curl -i \\",
    `  -X ${primaryMethod} \\`,
    "  -H 'Accept: application/json' \\",
    "  -H \"$AUTH_HEADER\" \\"
  ];

  if (body.contentType) {
    curlLines.push(`  -H 'Content-Type: ${body.contentType}' \\`);
  }

  if (body.curlDataFlag) {
    curlLines.push(`  ${body.curlDataFlag} \\`);
  }

  curlLines.push("  \"$API_URL\"");

  if (endpoint.category === "websocket" || endpoint.category === "sse") {
    curlLines.splice(
      9,
      curlLines.length - 9,
      "# Hinweis: Dieser Endpoint ist browser- oder streamorientiert.",
      "# Verwende bevorzugt das Playwright-Skript fuer eine realistischere Reproduktion.",
      "printf 'Endpoint ist fuer Browser-/Stream-Reproduktion vorgesehen: %s\\n' \"$API_URL\""
    );
  }

  return `${curlLines.join("\n")}\n`;
}

function generateFetchExample(endpoint: EndpointDiscovery): string {
  const primaryMethod = inferPrimaryMethod(endpoint);
  const body = buildExampleBody(endpoint);
  const requestInitLines = [
    `  method: ${JSON.stringify(primaryMethod)},`,
    "  headers,"
  ];

  if (body.fetchBodyExpression) {
    requestInitLines.push(`  body: ${body.fetchBodyExpression},`);
  }

  if (endpoint.category === "websocket" || endpoint.category === "sse") {
    return `${[
      `const endpointUrl = ${JSON.stringify(endpoint.endpoint)};`,
      "",
      "console.log(",
      `  ${JSON.stringify(`Dieser Endpoint (${endpoint.category}) wird besser ueber das Playwright-Skript im Browserkontext reproduziert:`)},`,
      "  endpointUrl",
      ");"
    ].join("\n")}\n`;
  }

  return `${[
    `const endpointUrl = ${JSON.stringify(endpoint.endpoint)};`,
    "const headers = {",
    "  Accept: 'application/json',",
    "  Authorization: 'Bearer <TOKEN>',",
    body.contentType ? `  'Content-Type': ${JSON.stringify(body.contentType)}` : "",
    "};",
    "",
    "const requestInit = {",
    requestInitLines.join("\n"),
    "  credentials: 'include',",
    "};",
    "",
    "const response = await fetch(endpointUrl, requestInit);",
    "const responseText = await response.text();",
    "console.log(JSON.stringify({",
    "  status: response.status,",
    "  ok: response.ok,",
    "  headers: Object.fromEntries(response.headers.entries()),",
    "  body: responseText",
    "}, null, 2));"
  ].filter(Boolean).join("\n")}\n`;
}

function generatePlaywrightExample(
  endpoint: EndpointDiscovery,
  request: PreparedAnalysisRequest
): string {
  const primaryMethod = inferPrimaryMethod(endpoint);
  const body = buildExampleBody(endpoint);
  const browserFlow = buildPlaywrightBrowserFlow(endpoint, body, primaryMethod);

  return `${[
    "import { test, expect } from '@playwright/test';",
    "",
    `test(${JSON.stringify(`rekonstruiert ${endpoint.category} ${endpoint.endpoint}`)}, async ({ page }) => {`,
    `  const analysisTarget = ${JSON.stringify(request.targetUrl)};`,
    `  const endpointUrl = ${JSON.stringify(endpoint.endpoint)};`,
    "  const observed: Array<{ method: string; url: string }> = [];",
    "",
    "  page.on('request', (request) => {",
    "    if (request.url().startsWith(endpointUrl)) {",
    "      observed.push({ method: request.method(), url: request.url() });",
    "    }",
    "  });",
    "",
    "  await page.goto(analysisTarget, { waitUntil: 'domcontentloaded' });",
    "  // TODO: Vor echten Requests Session, Cookies oder Login herstellen.",
    browserFlow,
    "  expect(observed.length).toBeGreaterThanOrEqual(0);",
    "});"
  ].join("\n")}\n`;
}

function buildPlaywrightBrowserFlow(
  endpoint: EndpointDiscovery,
  body: ExampleBody,
  primaryMethod: string
): string {
  switch (endpoint.category) {
    case "websocket":
      return [
        "  await page.evaluate(async (target) => {",
        "    await new Promise<void>((resolve, reject) => {",
        "      const socket = new WebSocket(target);",
        "      socket.addEventListener('open', () => {",
        "        socket.close();",
        "        resolve();",
        "      });",
        "      socket.addEventListener('error', () => reject(new Error('WebSocket konnte nicht geoeffnet werden.')));",
        "      setTimeout(() => reject(new Error('WebSocket-Timeout erreicht.')), 5000);",
        "    });",
        "  }, endpointUrl);"
      ].join("\n");
    case "sse":
      return [
        "  await page.evaluate(async (target) => {",
        "    await new Promise<void>((resolve, reject) => {",
        "      const stream = new EventSource(target, { withCredentials: true });",
        "      stream.addEventListener('open', () => {",
        "        stream.close();",
        "        resolve();",
        "      });",
        "      stream.addEventListener('error', () => {",
        "        stream.close();",
        "        reject(new Error('SSE-Stream konnte nicht gestartet werden.'));",
        "      });",
        "      setTimeout(() => {",
        "        stream.close();",
        "        reject(new Error('SSE-Timeout erreicht.'));",
        "      }, 5000);",
        "    });",
        "  }, endpointUrl);"
      ].join("\n");
    default:
      return [
        "  await page.evaluate(async ({ endpointUrl, method, body }) => {",
        "    const headers: Record<string, string> = {",
        "      Accept: 'application/json',",
        "      Authorization: 'Bearer <TOKEN>',",
        body.contentType ? `      'Content-Type': ${JSON.stringify(body.contentType)}` : "",
        "    };",
        "    const response = await fetch(endpointUrl, {",
        "      method,",
        "      headers,",
        "      credentials: 'include',",
        body.browserBodyExpression ? `      body: ${body.browserBodyExpression}` : "",
        "    });",
        "    return { status: response.status, ok: response.ok };",
        "  }, {",
        "    endpointUrl,",
        `    method: ${JSON.stringify(primaryMethod)},`,
        `    body: ${body.browserBodyArgument ?? "undefined"}`,
        "  });"
      ].filter(Boolean).join("\n");
  }
}

interface ExampleBody {
  contentType?: string;
  curlDataFlag?: string;
  fetchBodyExpression?: string;
  browserBodyExpression?: string;
  browserBodyArgument?: string;
}

function buildExampleBody(endpoint: EndpointDiscovery): ExampleBody {
  if (endpoint.category === "graphql") {
    const payload = JSON.stringify(
      {
        query: "query ExampleQuery { __typename }",
        variables: {}
      },
      null,
      2
    );
    const inlinePayload = JSON.stringify({
      query: "query ExampleQuery { __typename }",
      variables: {}
    });
    return {
      contentType: "application/json",
      curlDataFlag: `--data-raw ${toShellString(inlinePayload)}`,
      fetchBodyExpression: `JSON.stringify(${payload})`,
      browserBodyExpression: "JSON.stringify(body)",
      browserBodyArgument: payload
    };
  }

  if (endpoint.category === "form") {
    const fieldNames = extractFieldNamesFromPayloadHints(endpoint.payloadHints);
    const entries = fieldNames.length > 0
      ? fieldNames.map((name) => [name, `<${name}>`])
      : [["exampleField", "<value>"]];
    const urlSearchParamsLiteral = entries
      .map(([name, value]) => `  [${JSON.stringify(name)}, ${JSON.stringify(value)}]`)
      .join(",\n");
    return {
      contentType: "application/x-www-form-urlencoded",
      curlDataFlag: `--data ${toShellString(entries.map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(value)}`).join("&"))}`,
      fetchBodyExpression: `new URLSearchParams([\n${urlSearchParamsLiteral}\n]).toString()`,
      browserBodyExpression: "new URLSearchParams(body).toString()",
      browserBodyArgument: `[\n${urlSearchParamsLiteral}\n    ]`
    };
  }

  if (endpoint.methods.some((method) => ["POST", "PUT", "PATCH", "DELETE"].includes(method))) {
    const payload = JSON.stringify(
      {
        example: "value",
        note: "Ersetze diese Platzhalter vor echtem Einsatz."
      },
      null,
      2
    );
    const inlinePayload = JSON.stringify({
      example: "value",
      note: "Ersetze diese Platzhalter vor echtem Einsatz."
    });
    return {
      contentType: "application/json",
      curlDataFlag: `--data-raw ${toShellString(inlinePayload)}`,
      fetchBodyExpression: `JSON.stringify(${payload})`,
      browserBodyExpression: "JSON.stringify(body)",
      browserBodyArgument: payload
    };
  }

  return {};
}

function extractFieldNamesFromPayloadHints(hints: string[]): string[] {
  const fieldHint = hints.find((hint) => hint.startsWith("Felder: "));
  if (!fieldHint) {
    return [];
  }

  return fieldHint
    .replace(/^Felder:\s*/u, "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function toShellString(value: string): string {
  return `'${value.replace(/'/g, `'\"'\"'`)}'`;
}

function createScopeMatcher(
  request: PreparedAnalysisRequest
): (candidate: URL) => boolean {
  const target = new URL(request.targetUrl);
  const allowlist = request.configuration.scopeAllowlist.map((entry) =>
    entry.trim().toLowerCase()
  );

  return (candidate: URL): boolean => {
    switch (request.configuration.scopeMode) {
      case "same-origin":
        return candidate.origin === target.origin;
      case "same-host":
        return candidate.hostname === target.hostname;
      case "custom-allowlist":
        return allowlist.some((entry) => matchesAllowlistEntry(candidate, entry));
      default:
        return false;
    }
  };
}

function matchesAllowlistEntry(candidate: URL, entry: string): boolean {
  if (!entry) {
    return false;
  }

  const candidateHost = candidate.hostname.toLowerCase();
  const candidateOrigin = candidate.origin.toLowerCase();

  if (/^https?:\/\//i.test(entry)) {
    try {
      return candidateOrigin === new URL(entry).origin.toLowerCase();
    } catch {
      return false;
    }
  }

  return candidateHost === entry || candidateHost.endsWith(`.${entry}`);
}

function extractUrlCandidate(input: string): string | undefined {
  const directUrlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  if (directUrlMatch?.[0]) {
    return directUrlMatch[0];
  }

  const hostLikeMatch = input.match(
    /\b(?:www\.)?[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s"'<>]*)?\b/i
  );

  return hostLikeMatch?.[0];
}

function normalizeUrlCandidate(candidate: string): string {
  const withProtocol = /^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)
    ? candidate
    : `https://${candidate}`;
  const parsed = new URL(withProtocol);

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Nur http- und https-URLs werden unterstuetzt.");
  }

  parsed.hash = "";
  if ((parsed.pathname === "/" || parsed.pathname === "") && !parsed.search) {
    return parsed.origin;
  }

  return parsed.toString();
}

function logPreparedRequest(
  outputChannel: vscode.OutputChannel,
  request: PreparedAnalysisRequest
): void {
  outputChannel.clear();
  outputChannel.appendLine("== Website API Analysis ==");
  outputChannel.appendLine(`Analyse-ID: ${request.id}`);
  outputChannel.appendLine(`Zeitpunkt: ${request.createdAt}`);
  outputChannel.appendLine(`Ziel-URL: ${request.targetUrl}`);
  outputChannel.appendLine(`Prompt: ${request.prompt}`);
  outputChannel.appendLine("");
  outputChannel.appendLine("Konfiguration:");
  outputChannel.appendLine(`- Scope-Modus: ${request.configuration.scopeMode}`);
  outputChannel.appendLine(
    `- Scope-Allowlist: ${
      request.configuration.scopeAllowlist.join(", ") || "(leer)"
    }`
  );
  outputChannel.appendLine(
    `- Crawl-Tiefe: ${request.configuration.maxCrawlDepth}`
  );
  outputChannel.appendLine(`- Max. Seiten: ${request.configuration.maxPages}`);
  outputChannel.appendLine(
    `- Analyse-Timeout: ${request.configuration.analysisTimeoutMs} ms`
  );
  outputChannel.appendLine(
    `- Request-Timeout: ${request.configuration.requestTimeoutMs} ms`
  );
  outputChannel.appendLine(
    `- Ausgabe-Modus: ${request.configuration.artifactOutputMode}`
  );
  outputChannel.appendLine(`- Artefakt-Ziel: ${request.artifactTarget}`);
  outputChannel.appendLine("");
  outputChannel.appendLine(
    "Task 2-4 aktiv: Crawl, Discovery sowie strukturierte Skript-/Artefakt-Generierung fuer gefundene Endpoints sind vorbereitet."
  );
  outputChannel.appendLine("");
}

function logProgressSnapshot(
  outputChannel: vscode.OutputChannel,
  request: PreparedAnalysisRequest,
  snapshot: AnalysisProgressSnapshot
): void {
  outputChannel.appendLine(
    `[Status] ${request.id} ${snapshot.status}: ${snapshot.message} | Seiten=${snapshot.processedPages}, Queue=${snapshot.queuedCount}, Skripte=${snapshot.capturedScripts}, Assets=${snapshot.capturedAssets}${
      snapshot.currentUrl ? ` | URL=${snapshot.currentUrl}` : ""
    }`
  );
}

function logReportSummary(
  outputChannel: vscode.OutputChannel,
  report: AnalysisReport
): void {
  outputChannel.appendLine("");
  outputChannel.appendLine("== Analysebericht ==");
  outputChannel.appendLine(report.structured.headline);
  outputChannel.appendLine(
    `Kurzfazit: ${report.structured.executiveSummary.join(" | ")}`
  );
  outputChannel.appendLine("");
  outputChannel.appendLine("Abdeckung:");
  outputChannel.appendLine(
    `- Seiten: ${report.structured.coverage.visitedPages}/${report.structured.coverage.configuredMaxPages} besucht, ${report.structured.coverage.discoveredPages} entdeckt, ${report.structured.coverage.queueRemaining} in Rest-Queue`
  );
  outputChannel.appendLine(
    `- Scope: ${report.structured.coverage.inScopePages} im Scope, ${report.structured.coverage.outOfScopePages} ausserhalb`
  );
  outputChannel.appendLine(
    `- Ressourcen: ${report.structured.coverage.scriptsCaptured} Skripte, ${report.structured.coverage.assetsCaptured} Assets, ${report.structured.coverage.networkRequests} Requests`
  );
  outputChannel.appendLine(
    `- Kategorien: REST=${report.discovery.summary.byCategory.rest}, GraphQL=${report.discovery.summary.byCategory.graphql}, WebSocket=${report.discovery.summary.byCategory.websocket}, SSE=${report.discovery.summary.byCategory.sse}, Formulare=${report.discovery.summary.byCategory.form}`
  );
  if (report.structured.coverage.limitsHit.length > 0) {
    outputChannel.appendLine(
      `- Limits/Abbruchkriterien: ${report.structured.coverage.limitsHit.join("; ")}`
    );
  }
  if (report.structured.highlights.length > 0) {
    outputChannel.appendLine("");
    outputChannel.appendLine("Priorisierte Funde:");
    for (const highlight of report.structured.highlights) {
      outputChannel.appendLine(
        `- [${highlight.relevance.toUpperCase()}] ${highlight.title}: ${highlight.detail}`
      );
    }
  }
  if (report.artifactRoot) {
    outputChannel.appendLine("");
    outputChannel.appendLine(`Artefakte: ${report.artifactRoot}`);
    outputChannel.appendLine(`- Menschenlesbar: ${path.join(report.artifactRoot, "report.md")}`);
    outputChannel.appendLine(`- Agentenlesbar: ${path.join(report.artifactRoot, "report.agent.json")}`);
  }
  if (report.warnings.length > 0) {
    outputChannel.appendLine("");
    outputChannel.appendLine("Warnungen:");
    for (const warning of report.warnings) {
      outputChannel.appendLine(`- ${warning}`);
    }
  }
  if (report.structured.uncertainties.length > 0) {
    outputChannel.appendLine("");
    outputChannel.appendLine("Unsicherheiten:");
    for (const uncertainty of report.structured.uncertainties) {
      outputChannel.appendLine(
        `- [${uncertainty.severity.toUpperCase()}] ${uncertainty.title}: ${uncertainty.detail}`
      );
    }
  }
  if (report.structured.followUpActions.length > 0) {
    outputChannel.appendLine("");
    outputChannel.appendLine("Empfohlene Folgeaktionen:");
    for (const action of report.structured.followUpActions) {
      outputChannel.appendLine(
        `- [${action.priority.toUpperCase()}] ${action.title}: ${action.detail}`
      );
    }
  }
}

function createProgressSnapshot(
  request: PreparedAnalysisRequest,
  status: AnalysisStatus,
  values: {
    message: string;
    queuedCount: number;
    processedPages: number;
    discoveredPages: number;
    capturedScripts: number;
    capturedAssets: number;
    currentUrl?: string;
    completedAt?: string;
  }
): AnalysisProgressSnapshot {
  return {
    status,
    message: values.message,
    maxPages: request.configuration.maxPages,
    queuedCount: values.queuedCount,
    processedPages: values.processedPages,
    discoveredPages: values.discoveredPages,
    capturedScripts: values.capturedScripts,
    capturedAssets: values.capturedAssets,
    currentUrl: values.currentUrl,
    startedAt: request.createdAt,
    completedAt: values.completedAt
  };
}

function formatProgressMessage(snapshot: AnalysisProgressSnapshot): string {
  const pageProgress = `${snapshot.processedPages}/${snapshot.maxPages}`;
  const coverageHint = `${snapshot.discoveredPages} entdeckt`;
  return `${snapshot.message} | Seiten ${pageProgress} | ${coverageHint} | Queue ${snapshot.queuedCount} | Skripte ${snapshot.capturedScripts} | Assets ${snapshot.capturedAssets}`;
}

function pickArtifactExtension(sourceUrl: string, fallback: string): string {
  const pathname = new URL(sourceUrl).pathname;
  const extension = path.extname(pathname);
  return extension && extension.length <= 10 ? extension : fallback;
}

function parseContentLength(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

function buildStructuredAnalysisReport(
  report: Omit<AnalysisReport, "structured">
): StructuredAnalysisReport {
  const coverage = buildCoverageSummary(report);
  const highlightArtifacts = new Map<string, string[]>();
  for (const bundle of report.artifacts.endpointArtifacts) {
    if (bundle.endpoint === "__manifest__") {
      continue;
    }
    highlightArtifacts.set(
      bundle.endpoint,
      bundle.artifacts
        .map((artifact) => artifact.absolutePath)
        .filter((artifactPath): artifactPath is string => Boolean(artifactPath))
    );
  }

  const highlights = report.discovery.endpoints
    .slice(0, STRUCTURED_REPORT_HIGHLIGHT_LIMIT)
    .map<ReportHighlight>((endpoint) => ({
      title: `${endpoint.category.toUpperCase()} ${endpoint.endpoint}`,
      detail: [
        endpoint.methods.length > 0
          ? `Methoden: ${endpoint.methods.join(", ")}`
          : "Methode unbekannt",
        `Konfidenz: ${endpoint.confidence}`,
        `Belege: ${endpoint.evidence.length}`,
        endpoint.technologies.length > 0
          ? `Technologien: ${endpoint.technologies.join(", ")}`
          : undefined
      ]
        .filter(Boolean)
        .join(" | "),
      relevance: endpoint.relevance,
      endpoint: endpoint.endpoint,
      artifactPaths: highlightArtifacts.get(endpoint.endpoint) ?? []
    }));
  const uncertainties = buildUncertainties(report, coverage);
  const followUpActions = buildRecommendedActions(report, coverage, uncertainties);
  const highPriorityFindings = report.discovery.endpoints.filter(
    (endpoint) => endpoint.relevance === "high"
  ).length;
  const coverageSummary = coverage.limitsHit.length > 0
    ? `Limits getroffen: ${coverage.limitsHit.join("; ")}`
    : "Keine konfigurationsbedingten Limits erreicht";

  return {
    headline: `Analyse fuer ${report.request.targetUrl}: ${report.discovery.summary.totalEndpoints} Endpoints, ${report.discovery.summary.totalTechnologies} Technologien, ${report.warnings.length} Warnungen`,
    executiveSummary: [
      `${highPriorityFindings} priorisierte Funde mit hoher Relevanz`,
      `${coverage.visitedPages}/${coverage.configuredMaxPages} Seiten besucht (${coverage.discoveredPages} entdeckt)`,
      `${report.artifacts.summary.totalEndpointDirectories} Endpoint-Artefaktordner erzeugt`,
      coverageSummary
    ],
    highlights,
    coverage,
    warnings: report.warnings,
    uncertainties,
    followUpActions
  };
}

function buildCoverageSummary(
  report: Omit<AnalysisReport, "structured">
): AnalysisCoverageSummary {
  const successfulPages = report.pages.filter(
    (page) => page.statusCode !== undefined && page.statusCode >= 200 && page.statusCode < 400
  ).length;
  const failedPages = report.pages.length - successfulPages;
  const inScopePages = report.pages.filter((page) => page.inScope).length;
  const outOfScopePages = report.pages.length - inScopePages;
  const pagesWithWarnings = report.pages.filter((page) => page.warnings.length > 0).length;
  const pagesWithForms = report.pages.filter((page) => page.forms.length > 0).length;
  const pagesWithInlineScripts = report.pages.filter((page) => page.inlineScriptCount > 0).length;
  const networkFailures = report.network.filter((record) => !record.ok).length;
  const scriptsCaptured = report.pages.reduce((sum, page) => sum + page.scripts.length, 0);
  const assetsCaptured = report.pages.reduce((sum, page) => sum + page.assets.length, 0);
  const limitsHit: string[] = [];

  if (
    report.progress.processedPages >= report.request.configuration.maxPages &&
    report.progress.discoveredPages > report.progress.processedPages
  ) {
    limitsHit.push("maxPages erreicht");
  }
  if (report.warnings.some((warning) => /timeout/i.test(warning))) {
    limitsHit.push("Timeout erreicht");
  }
  if (report.progress.queuedCount > 0) {
    limitsHit.push(`${report.progress.queuedCount} Seiten blieben in der Queue`);
  }

  return {
    configuredMaxPages: report.request.configuration.maxPages,
    configuredMaxDepth: report.request.configuration.maxCrawlDepth,
    visitedPages: report.pages.length,
    discoveredPages: report.progress.discoveredPages,
    queueRemaining: report.progress.queuedCount,
    successfulPages,
    failedPages,
    inScopePages,
    outOfScopePages,
    pagesWithWarnings,
    pagesWithForms,
    pagesWithInlineScripts,
    networkRequests: report.network.length,
    networkFailures,
    scriptsCaptured,
    assetsCaptured,
    artifactDirectories: report.artifacts.summary.totalEndpointDirectories,
    limitsHit
  };
}

function buildUncertainties(
  report: Omit<AnalysisReport, "structured">,
  coverage: AnalysisCoverageSummary
): AnalysisUncertainty[] {
  const uncertainties: AnalysisUncertainty[] = [];
  const lowConfidenceEndpoints = report.discovery.endpoints.filter(
    (endpoint) => endpoint.confidence === "low"
  );
  const outOfScopeEndpoints = report.discovery.endpoints.filter(
    (endpoint) => !endpoint.inScope
  );

  for (const warning of report.warnings.slice(0, STRUCTURED_REPORT_UNCERTAINTY_LIMIT)) {
    uncertainties.push({
      title: "Analysewarnung",
      detail: warning,
      severity: /timeout|maximale seitenanzahl/i.test(warning) ? "high" : "medium"
    });
  }

  if (coverage.failedPages > 0) {
    uncertainties.push({
      title: "Seiten konnten nicht vollstaendig gelesen werden",
      detail: `${coverage.failedPages} von ${coverage.visitedPages} besuchten Seiten lieferten keinen erfolgreichen HTML-Abruf.`,
      severity: "high"
    });
  }

  if (lowConfidenceEndpoints.length > 0) {
    uncertainties.push({
      title: "Niedrige Konfidenz bei Endpoint-Erkennung",
      detail: `${lowConfidenceEndpoints.length} Endpoints beruhen nur auf schwachen statischen oder generischen Hinweisen.`,
      severity: "medium",
      relatedEndpoint: lowConfidenceEndpoints[0]?.endpoint
    });
  }

  if (outOfScopeEndpoints.length > 0) {
    uncertainties.push({
      title: "Funde ausserhalb des konfigurierten Scopes",
      detail: `${outOfScopeEndpoints.length} Endpoints wurden nur indirekt beobachtet und lagen ausserhalb des aktiven Scope-Matchings.`,
      severity: "medium",
      relatedEndpoint: outOfScopeEndpoints[0]?.endpoint
    });
  }

  if (report.discovery.endpoints.length === 0) {
    uncertainties.push({
      title: "Keine Endpoints erkannt",
      detail: "Es wurden keine belastbaren API- oder Realtime-Endpoints gefunden; moeglicherweise fehlten dynamische Browser-Interaktionen oder Authentifizierung.",
      severity: "high"
    });
  }

  return uncertainties.slice(0, STRUCTURED_REPORT_UNCERTAINTY_LIMIT);
}

function buildRecommendedActions(
  report: Omit<AnalysisReport, "structured">,
  coverage: AnalysisCoverageSummary,
  uncertainties: AnalysisUncertainty[]
): RecommendedAction[] {
  const actions: RecommendedAction[] = [];
  const highestPriorityEndpoint = report.discovery.endpoints.find(
    (endpoint) => endpoint.relevance === "high"
  );

  if (highestPriorityEndpoint) {
    actions.push({
      title: "Priorisierte Endpoints verifizieren",
      detail: `Validiere zuerst ${highestPriorityEndpoint.endpoint} mit den generierten curl-/fetch-/Playwright-Artefakten.`,
      priority: "high"
    });
  }

  if (coverage.limitsHit.length > 0) {
    actions.push({
      title: "Analysegrenzen erweitern",
      detail: `Pruefe Scope, maxPages, maxCrawlDepth oder Timeouts, weil folgende Limits sichtbar wurden: ${coverage.limitsHit.join("; ")}.`,
      priority: "high"
    });
  }

  if (coverage.networkFailures > 0 || coverage.failedPages > 0) {
    actions.push({
      title: "Fehlgeschlagene Abrufe untersuchen",
      detail: `${coverage.failedPages} Seiten und ${coverage.networkFailures} Requests waren nicht erfolgreich; Login, Bot-Schutz oder Header koennen fehlen.`,
      priority: "medium"
    });
  }

  if (report.discovery.endpoints.some((endpoint) => !endpoint.inScope)) {
    actions.push({
      title: "Externe Systeme separat pruefen",
      detail: "Ausserhalb des Scopes gefundene Hosts koennen Downstream-APIs oder Drittanbieter sein und sollten getrennt bewertet werden.",
      priority: "medium"
    });
  }

  if (uncertainties.some((entry) => entry.severity === "high")) {
    actions.push({
      title: "Unsicherheiten gezielt abbauen",
      detail: "Fokussiere die naechste Analyse auf die als hoch eingestuften Unsicherheiten und dokumentiere benoetigte Sessions, Tokens oder Nutzerpfade.",
      priority: "medium"
    });
  }

  return actions.slice(0, STRUCTURED_REPORT_ACTION_LIMIT);
}

function renderMarkdownReport(report: AnalysisReport): string {
  const lines: string[] = [
    "# Analysebericht",
    "",
    "## Kurzfazit",
    `- Ziel: ${report.request.targetUrl}`,
    `- Analyse-ID: ${report.request.id}`,
    `- Zeitraum: ${report.startedAt} bis ${report.completedAt}`,
    `- Dauer: ${report.durationMs} ms`,
    `- Ergebnis: ${report.structured.headline}`
  ];

  if (report.structured.executiveSummary.length > 0) {
    lines.push("", "## Zusammenfassung");
    for (const entry of report.structured.executiveSummary) {
      lines.push(`- ${entry}`);
    }
  }

  lines.push(
    "",
    "## Abdeckung",
    `- Besuchte Seiten: ${report.structured.coverage.visitedPages}/${report.structured.coverage.configuredMaxPages}`,
    `- Entdeckte Seiten: ${report.structured.coverage.discoveredPages}`,
    `- Restliche Queue: ${report.structured.coverage.queueRemaining}`,
    `- Scope: ${report.structured.coverage.inScopePages} im Scope, ${report.structured.coverage.outOfScopePages} ausserhalb`,
    `- Erfolgreiche Seiten: ${report.structured.coverage.successfulPages}, fehlgeschlagene Seiten: ${report.structured.coverage.failedPages}`,
    `- Ressourcen: ${report.structured.coverage.scriptsCaptured} Skripte, ${report.structured.coverage.assetsCaptured} Assets, ${report.structured.coverage.networkRequests} Requests`
  );
  if (report.structured.coverage.limitsHit.length > 0) {
    lines.push(`- Limits: ${report.structured.coverage.limitsHit.join("; ")}`);
  }

  lines.push(
    "",
    "## Priorisierte Funde",
    ...(
      report.structured.highlights.length > 0
        ? report.structured.highlights.flatMap((highlight) => [
            `- ${highlight.title} | Relevanz: ${highlight.relevance}`,
            `- Detail: ${highlight.detail}`,
            `- Artefakte: ${highlight.artifactPaths.join(", ") || "keine"}`
          ])
        : ["- Keine priorisierten Funde vorhanden."]
    )
  );

  lines.push(
    "",
    "## Warnungen",
    ...(
      report.structured.warnings.length > 0
        ? report.structured.warnings.map((warning) => `- ${warning}`)
        : ["- Keine Warnungen."]
    )
  );

  lines.push(
    "",
    "## Unsicherheiten",
    ...(
      report.structured.uncertainties.length > 0
        ? report.structured.uncertainties.map(
            (entry) =>
              `- [${entry.severity.toUpperCase()}] ${entry.title}: ${entry.detail}${
                entry.relatedEndpoint ? ` (Bezug: ${entry.relatedEndpoint})` : ""
              }`
          )
        : ["- Keine expliziten Unsicherheiten erfasst."]
    )
  );

  lines.push(
    "",
    "## Folgeaktionen",
    ...(
      report.structured.followUpActions.length > 0
        ? report.structured.followUpActions.map(
            (action) => `- [${action.priority.toUpperCase()}] ${action.title}: ${action.detail}`
          )
        : ["- Keine Folgeaktionen vorgeschlagen."]
    ),
    "",
    "## Kategorien",
    `- REST: ${report.discovery.summary.byCategory.rest}`,
    `- GraphQL: ${report.discovery.summary.byCategory.graphql}`,
    `- WebSocket: ${report.discovery.summary.byCategory.websocket}`,
    `- SSE: ${report.discovery.summary.byCategory.sse}`,
    `- Formulare: ${report.discovery.summary.byCategory.form}`,
    `- Sonstige: ${report.discovery.summary.byCategory.other}`,
    "",
    "## Artefakte",
    `- Root: ${report.artifactRoot ?? "nicht auf Platte geschrieben"}`,
    `- curl-Beispiele: ${report.artifacts.summary.curlExamples}`,
    `- fetch-Beispiele: ${report.artifacts.summary.fetchExamples}`,
    `- Playwright-Skripte: ${report.artifacts.summary.playwrightScripts}`,
    `- Metadateien: ${report.artifacts.summary.metadataFiles}`,
    `- Manifeste: ${report.artifacts.summary.manifestFiles}`
  );

  return `${lines.join("\n")}\n`;
}

async function openReportDocument(reportPath: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument(reportPath);
  await vscode.window.showTextDocument(document, {
    preview: false
  });
}
