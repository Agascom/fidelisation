import { useMemo, useState, type ReactNode } from "react";
import {
  apiRequestRaw,
  errorMessage,
  getApiUrl,
  type HttpMethod,
  type QueryParams,
  type RawApiResult,
} from "./api";
import { ErrorBanner, JsonView, Panel, Spinner, isRecord, navigate, useApi } from "./ui";

interface OpenApiOperation {
  tags?: string[];
  summary?: string;
  description?: string;
  security?: unknown[];
  parameters?: Array<{ name?: string; in?: string; required?: boolean }>;
  requestBody?: {
    required?: boolean;
    content?: Record<string, { schema?: unknown }>;
  };
  responses?: Record<string, { description?: string }>;
}

interface OpenApiDocument {
  info?: { title?: string; version?: string; description?: string };
  paths?: Record<string, Record<string, OpenApiOperation>>;
  components?: { schemas?: Record<string, unknown> };
}

interface Endpoint {
  key: string;
  method: HttpMethod;
  path: string;
  tag: string;
  summary: string;
  operation: OpenApiOperation;
}

const HTTP_METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];
const METHOD_ORDER: Record<HttpMethod, number> = { GET: 0, POST: 1, PATCH: 2, PUT: 3, DELETE: 4 };
const TAG_LABELS: Record<string, string> = {
  Health: "Santé",
  Auth: "Authentification",
  AdminSalons: "Admin — Salons",
  Salons: "Salons",
  Clients: "Clients",
  Memberships: "Équipe",
  Programs: "Programmes de fidélité",
  Catalog: "Catalogue / prestations",
  Cards: "Cartes",
  Visits: "Visites",
  Referrals: "Parrainage",
  Redemptions: "Récompenses",
  Appointments: "Rendez-vous",
  Campaigns: "Campagnes",
  AdminStats: "Admin — Statistiques",
  Relances: "Relances",
  IaConfirmation: "Confirmation IA",
  Subscriptions: "Abonnements",
  Stats: "Statistiques",
};

function collectEndpoints(doc: OpenApiDocument | null): Endpoint[] {
  if (!doc?.paths) return [];
  const list: Endpoint[] = [];
  for (const [path, operations] of Object.entries(doc.paths)) {
    if (!isRecord(operations)) continue;
    for (const [rawMethod, operation] of Object.entries(operations)) {
      const method = rawMethod.toUpperCase() as HttpMethod;
      if (!HTTP_METHODS.includes(method)) continue;
      const op = isRecord(operation) ? (operation as OpenApiOperation) : {};
      list.push({
        key: `${method} ${path}`,
        method,
        path,
        tag: op.tags?.[0] ?? "Autres",
        summary: op.summary ?? "",
        operation: op,
      });
    }
  }
  return list.sort((a, b) => {
    if (a.tag !== b.tag) return a.tag.localeCompare(b.tag);
    if (a.path !== b.path) return a.path.localeCompare(b.path);
    return METHOD_ORDER[a.method] - METHOD_ORDER[b.method];
  });
}

function pathParamNames(path: string): string[] {
  const names: string[] = [];
  const regex = /\{([^}]+)\}/g;
  let match = regex.exec(path);
  while (match) {
    const name = match[1];
    if (name) names.push(name);
    match = regex.exec(path);
  }
  return names;
}

function resolveSchema(doc: OpenApiDocument, schema: unknown, depth = 0): Record<string, unknown> | null {
  if (!isRecord(schema) || depth > 6) return null;
  if (typeof schema.$ref === "string") {
    const match = /^#\/components\/schemas\/(.+)$/.exec(schema.$ref);
    if (!match) return null;
    const name = match[1] ?? "";
    const target = doc.components?.schemas?.[name];
    return isRecord(target) ? resolveSchema(doc, target, depth + 1) : null;
  }
  return schema;
}

function sampleValue(doc: OpenApiDocument, schema: unknown, key: string, depth: number): unknown {
  const resolved = resolveSchema(doc, schema, depth);
  if (!resolved) return null;
  if (resolved.example !== undefined) return resolved.example;
  if (resolved.default !== undefined) return resolved.default;
  const enumValues = Array.isArray(resolved.enum) ? resolved.enum : null;
  if (enumValues && enumValues.length > 0) return enumValues[0];
  const rawType = resolved.type;
  const type = Array.isArray(rawType) ? rawType.find((t) => t !== "null") : rawType;
  if (type === "integer" || type === "number") return 0;
  if (type === "boolean") return false;
  if (type === "array") return [sampleValue(doc, resolved.items, key, depth + 1)];
  if (type === "object" || isRecord(resolved.properties)) return skeletonFromSchema(doc, resolved, depth + 1, false);
  if (resolved.format === "date-time" || /At$/.test(key)) return new Date().toISOString();
  return "";
}

function skeletonFromSchema(
  doc: OpenApiDocument,
  schema: unknown,
  depth = 0,
  requiredOnly = true
): Record<string, unknown> {
  const resolved = resolveSchema(doc, schema, depth);
  if (!resolved || !isRecord(resolved.properties)) return {};
  const required = new Set(
    Array.isArray(resolved.required)
      ? resolved.required.filter((item): item is string => typeof item === "string")
      : []
  );
  const out: Record<string, unknown> = {};
  for (const [key, propSchema] of Object.entries(resolved.properties)) {
    const prop = resolveSchema(doc, propSchema, depth + 1);
    const hasDefault = isRecord(prop) && prop.default !== undefined;
    if (requiredOnly && !required.has(key) && !hasDefault) continue;
    out[key] = sampleValue(doc, propSchema, key, depth + 1);
  }
  return out;
}

function bodySchemaOf(operation: OpenApiOperation): unknown {
  const content = operation.requestBody?.content;
  if (!content) return null;
  const json = content["application/json"] ?? Object.values(content)[0];
  return json?.schema ?? null;
}

function prettyBody(result: RawApiResult): string {
  if (result.contentType.includes("json")) {
    try {
      return JSON.stringify(JSON.parse(result.body) as unknown, null, 2);
    } catch {
      return result.body;
    }
  }
  return result.body;
}

/** Explorateur générique : couvre tous les endpoints publiés par /openapi.json. */
export function ApiExplorerScreen(): ReactNode {
  const docState = useApi<OpenApiDocument>("/openapi.json");
  const [tagFilter, setTagFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [pathParams, setPathParams] = useState<Record<string, string>>({});
  const [queryText, setQueryText] = useState("");
  const [bodyText, setBodyText] = useState("");
  const [result, setResult] = useState<RawApiResult | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const endpoints = useMemo(() => collectEndpoints(docState.data), [docState.data]);
  const tags = useMemo(() => Array.from(new Set(endpoints.map((endpoint) => endpoint.tag))), [endpoints]);

  const visibleEndpoints = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return endpoints.filter((endpoint) => {
      if (tagFilter !== "ALL" && endpoint.tag !== tagFilter) return false;
      if (!needle) return true;
      return (
        endpoint.path.toLowerCase().includes(needle) ||
        endpoint.method.toLowerCase().includes(needle) ||
        endpoint.summary.toLowerCase().includes(needle) ||
        endpoint.tag.toLowerCase().includes(needle)
      );
    });
  }, [endpoints, tagFilter, search]);

  const selected = endpoints.find((endpoint) => endpoint.key === selectedKey) ?? null;
  const selectedBodySchema = selected ? bodySchemaOf(selected.operation) : null;

  const selectEndpoint = (endpoint: Endpoint): void => {
    setSelectedKey(endpoint.key);
    const params: Record<string, string> = {};
    for (const name of pathParamNames(endpoint.path)) params[name] = "";
    setPathParams(params);
    setQueryText("");
    setResult(null);
    setElapsedMs(null);
    setSendError(null);
    const schema = bodySchemaOf(endpoint.operation);
    if (schema && endpoint.method !== "GET" && endpoint.method !== "DELETE") {
      const skeleton = skeletonFromSchema(docState.data ?? {}, schema);
      setBodyText(JSON.stringify(skeleton, null, 2));
    } else {
      setBodyText("");
    }
  };

  const send = (): void => {
    if (!selected || sending) return;
    setSending(true);
    setSendError(null);
    setResult(null);
    setElapsedMs(null);

    let path = selected.path;
    for (const name of pathParamNames(selected.path)) {
      const value = (pathParams[name] ?? "").trim();
      if (!value) {
        setSendError(`Renseignez le paramètre de chemin « ${name} ».`);
        setSending(false);
        return;
      }
      path = path.replace(`{${name}}`, encodeURIComponent(value));
    }

    const query: QueryParams = {};
    const rawQuery = queryText.trim().replace(/^\?/, "");
    if (rawQuery) {
      new URLSearchParams(rawQuery).forEach((value, key) => {
        query[key] = value;
      });
    }

    let body: unknown;
    const hasBody = selected.method !== "GET" && selected.method !== "DELETE" && bodyText.trim() !== "";
    if (hasBody) {
      try {
        body = JSON.parse(bodyText) as unknown;
      } catch {
        setSendError("Le corps JSON envoyé n'est pas valide.");
        setSending(false);
        return;
      }
    }

    const startedAt = performance.now();
    apiRequestRaw(selected.method, path, { query, ...(hasBody ? { body } : {}) })
      .then((res) => {
        setResult(res);
        setElapsedMs(Math.round(performance.now() - startedAt));
      })
      .catch((err: unknown) => {
        setSendError(errorMessage(err));
      })
      .finally(() => {
        setSending(false);
      });
  };

  const apiUrl = getApiUrl();

  return (
    <div className="explorer">
      <Panel
        title="Explorateur d'API"
        description={`${endpoints.length} endpoints chargés depuis ${apiUrl}/openapi.json — les requêtes utilisent votre session super admin.`}
        actions={
          <>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate("#admin/system")}>
              ← Système
            </button>
            <a className="btn btn-ghost btn-sm" href={`${apiUrl}/docs`} target="_blank" rel="noreferrer">
              Documentation ReDoc ↗
            </a>
            <button type="button" className="btn btn-ghost btn-sm" onClick={docState.reload} disabled={docState.loading}>
              Recharger
            </button>
          </>
        }
      >
        {docState.error ? <ErrorBanner message={docState.error} /> : null}
        {docState.loading && endpoints.length === 0 ? <Spinner label="Chargement de la spécification OpenAPI…" /> : null}
        <div className="explorer-filters">
          <input
            type="search"
            placeholder="Filtrer par chemin, méthode, résumé…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select value={tagFilter} onChange={(event) => setTagFilter(event.target.value)}>
            <option value="ALL">Tous les groupes ({endpoints.length})</option>
            {tags.map((tag) => (
              <option key={tag} value={tag}>
                {TAG_LABELS[tag] ?? tag} ({endpoints.filter((endpoint) => endpoint.tag === tag).length})
              </option>
            ))}
          </select>
        </div>

        <div className="explorer-layout">
          <div className="explorer-list" role="list">
            {visibleEndpoints.length === 0 ? <p className="empty-state">Aucun endpoint ne correspond au filtre.</p> : null}
            {visibleEndpoints.map((endpoint) => (
              <button
                type="button"
                key={endpoint.key}
                role="listitem"
                className={`endpoint-item ${selectedKey === endpoint.key ? "endpoint-item-active" : ""}`}
                onClick={() => selectEndpoint(endpoint)}
              >
                <span className={`method method-${endpoint.method.toLowerCase()}`}>{endpoint.method}</span>
                <span className="endpoint-text">
                  <span className="endpoint-path">{endpoint.path}</span>
                  {endpoint.summary ? <span className="endpoint-summary">{endpoint.summary}</span> : null}
                </span>
              </button>
            ))}
          </div>

          <div className="explorer-detail">
            {!selected ? (
              <div className="explorer-placeholder">
                <p>Sélectionnez un endpoint à gauche pour composer et exécuter une requête réelle.</p>
                <p className="muted">
                  Tous les endpoints de l'API sont disponibles, y compris les routes publiques de carte
                  (<code>/api/v1/cards/{"{publicToken}"}</code>) et les routes super admin.
                </p>
              </div>
            ) : (
              <>
                <div className="endpoint-title">
                  <span className={`method method-${selected.method.toLowerCase()}`}>{selected.method}</span>
                  <code className="endpoint-path-full">{selected.path}</code>
                </div>
                {selected.summary ? <p className="endpoint-desc">{selected.summary}</p> : null}
                {selected.operation.description ? (
                  <p className="muted">{selected.operation.description}</p>
                ) : null}

                {pathParamNames(selected.path).length > 0 ? (
                  <div className="explorer-section">
                    <h4>Paramètres de chemin</h4>
                    <div className="form-grid">
                      {pathParamNames(selected.path).map((name) => (
                        <div className="form-field" key={name}>
                          <label htmlFor={`pp-${name}`}>{name} *</label>
                          <input
                            id={`pp-${name}`}
                            type="text"
                            placeholder="UUID ou jeton"
                            value={pathParams[name] ?? ""}
                            onChange={(event) =>
                              setPathParams((prev) => ({ ...prev, [name]: event.target.value }))
                            }
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                <div className="explorer-section">
                  <h4>Paramètres de requête (query string)</h4>
                  <input
                    type="text"
                    placeholder="ex. page=1&limit=20&search=awa"
                    value={queryText}
                    onChange={(event) => setQueryText(event.target.value)}
                  />
                </div>

                {selected.method !== "GET" && selected.method !== "DELETE" ? (
                  <div className="explorer-section">
                    <div className="explorer-section-head">
                      <h4>Corps de la requête (JSON)</h4>
                      {selectedBodySchema ? (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => {
                            const skeleton = skeletonFromSchema(docState.data ?? {}, selectedBodySchema);
                            setBodyText(JSON.stringify(skeleton, null, 2));
                          }}
                        >
                          Régénérer le squelette
                        </button>
                      ) : null}
                    </div>
                    <textarea
                      className="code-input"
                      rows={10}
                      spellCheck={false}
                      placeholder="{ }"
                      value={bodyText}
                      onChange={(event) => setBodyText(event.target.value)}
                    />
                    {selectedBodySchema ? (
                      <details className="json-details">
                        <summary>Schéma de corps attendu (OpenAPI)</summary>
                        <JsonView value={resolveSchema(docState.data ?? {}, selectedBodySchema) ?? selectedBodySchema} />
                      </details>
                    ) : (
                      <p className="muted">Aucun corps déclaré dans la spécification pour cet endpoint.</p>
                    )}
                  </div>
                ) : null}

                <div className="form-actions">
                  <button type="button" className="btn btn-primary" onClick={send} disabled={sending}>
                    {sending ? "Envoi…" : `Envoyer ${selected.method}`}
                  </button>
                </div>

                <ErrorBanner message={sendError} />

                {result ? (
                  <div className="explorer-result">
                    <div className="result-head">
                      <span className={`status-pill ${result.ok ? "status-ok" : "status-ko"}`}>
                        HTTP {result.status}
                      </span>
                      {elapsedMs !== null ? <span className="muted">{elapsedMs} ms</span> : null}
                      {result.contentType ? <span className="muted">{result.contentType}</span> : null}
                    </div>
                    {result.contentType.startsWith("image/") ? (
                      <p className="muted">
                        Réponse binaire image ({result.body.length} caractères). Ouvrez l'URL directement
                        dans un onglet pour la visualiser.
                      </p>
                    ) : (
                      <pre className="json-view result-body">{prettyBody(result)}</pre>
                    )}
                  </div>
                ) : null}
              </>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
