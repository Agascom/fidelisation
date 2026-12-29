import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { apiDownload, apiRequest, errorMessage, type HttpMethod, type QueryParams } from "./api";
import {
  ActionButton,
  ErrorBanner,
  JsonView,
  Spinner,
  columnLabel,
  extractRows,
  extractTotal,
  formatCell,
  isRecord,
  useApi,
  type Row,
} from "./ui";

/* -------------------------------------------------------------------------- */
/* Définition des champs de formulaire                                        */
/* -------------------------------------------------------------------------- */

export type FormValue = string | boolean;
export type FormValues = Record<string, FormValue>;

export type FieldType =
  | "text"
  | "email"
  | "password"
  | "number"
  | "checkbox"
  | "select"
  | "bool"
  | "textarea"
  | "datetime"
  | "json"
  | "list"
  | "hidden";

export interface SelectOption {
  value: string;
  label: string;
}

export interface FieldDef {
  /** Nom du champ dans le corps JSON ; un point crée un objet imbriqué (`manager.email`). */
  name: string;
  label: string;
  type?: FieldType;
  required?: boolean;
  placeholder?: string;
  help?: string;
  options?: SelectOption[];
  defaultValue?: string | boolean;
  rows?: number;
}

export function getPathValue(source: Row | undefined, name: string): unknown {
  if (!source) return undefined;
  let cursor: unknown = source;
  for (const part of name.split(".")) {
    if (!isRecord(cursor)) return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

function setPathValue(target: Record<string, unknown>, name: string, value: unknown): void {
  const parts = name.split(".");
  let cursor: Record<string, unknown> = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const key = parts[i] ?? "";
    const next = cursor[key];
    if (isRecord(next)) {
      cursor = next;
    } else {
      const created: Record<string, unknown> = {};
      cursor[key] = created;
      cursor = created;
    }
  }
  cursor[parts[parts.length - 1] ?? name] = value;
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Valeurs initiales d'un formulaire à partir des champs et, éventuellement, d'une ligne existante. */
export function initialValues(fields: FieldDef[], initial?: Row): FormValues {
  const values: FormValues = {};
  for (const field of fields) {
    const type = field.type ?? "text";
    const current = getPathValue(initial, field.name);

    if (type === "checkbox") {
      values[field.name] = typeof current === "boolean" ? current : field.defaultValue === true;
      continue;
    }
    if (type === "bool") {
      if (typeof current === "boolean") values[field.name] = String(current);
      else if (typeof field.defaultValue === "boolean") values[field.name] = String(field.defaultValue);
      else values[field.name] = "";
      continue;
    }
    if (current !== undefined && current !== null) {
      if (type === "datetime" && typeof current === "string") {
        values[field.name] = toLocalInput(current);
      } else if (typeof current === "string") {
        values[field.name] = current;
      } else if (typeof current === "number" || typeof current === "boolean") {
        values[field.name] = String(current);
      } else {
        values[field.name] = JSON.stringify(current);
      }
      continue;
    }
    if (type === "select") {
      if (typeof field.defaultValue === "string") values[field.name] = field.defaultValue;
      else if (field.options && field.options.length > 0) values[field.name] = field.options[0]?.value ?? "";
      else values[field.name] = "";
      continue;
    }
    values[field.name] = typeof field.defaultValue === "string" ? field.defaultValue : "";
  }
  return values;
}

export interface BuiltPayload {
  body?: Record<string, unknown>;
  error?: string;
}

/** Convertit les valeurs saisies en corps JSON conforme aux schémas Zod de l'API. */
export function buildPayload(fields: FieldDef[], values: FormValues): BuiltPayload {
  const body: Record<string, unknown> = {};

  for (const field of fields) {
    const type = field.type ?? "text";
    const raw = values[field.name];

    if (type === "checkbox") {
      const checked = raw === true;
      if (checked || field.defaultValue !== undefined) setPathValue(body, field.name, checked);
      continue;
    }

    const text = typeof raw === "string" ? raw : "";
    if (text.trim() === "") {
      if (field.required) return { error: `Le champ « ${field.label} » est requis.` };
      continue;
    }

    switch (type) {
      case "number": {
        const num = Number(text);
        if (!Number.isFinite(num)) return { error: `« ${field.label} » doit être un nombre.` };
        setPathValue(body, field.name, num);
        break;
      }
      case "json": {
        try {
          setPathValue(body, field.name, JSON.parse(text) as unknown);
        } catch {
          return { error: `« ${field.label} » n'est pas un JSON valide.` };
        }
        break;
      }
      case "list": {
        const items = text
          .split(/[\s,;]+/)
          .map((item) => item.trim())
          .filter(Boolean);
        setPathValue(body, field.name, items);
        break;
      }
      case "datetime": {
        const date = new Date(text);
        if (Number.isNaN(date.getTime())) return { error: `« ${field.label} » n'est pas une date valide.` };
        setPathValue(body, field.name, date.toISOString());
        break;
      }
      case "bool": {
        if (text !== "true" && text !== "false") {
          return { error: `« ${field.label} » doit valoir Oui ou Non.` };
        }
        setPathValue(body, field.name, text === "true");
        break;
      }
      case "password":
      case "textarea":
      case "hidden":
        setPathValue(body, field.name, text);
        break;
      default:
        setPathValue(body, field.name, text.trim());
    }
  }

  if (Object.keys(body).length === 0) return { error: "Renseignez au moins un champ." };
  return { body };
}

/* -------------------------------------------------------------------------- */
/* Formulaire dynamique                                                       */
/* -------------------------------------------------------------------------- */

export interface DynamicFormProps {
  fields: FieldDef[];
  submitLabel: string;
  onSubmit: (body: Record<string, unknown>) => Promise<unknown> | unknown;
  onCancel?: () => void;
  initial?: Row;
  resetOnSuccess?: boolean;
  extra?: ReactNode;
  compact?: boolean;
}

function FieldControl({
  field,
  value,
  disabled,
  onChange,
}: {
  field: FieldDef;
  value: FormValue;
  disabled: boolean;
  onChange: (next: FormValue) => void;
}): ReactNode {
  const type = field.type ?? "text";
  const id = `field-${field.name.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

  if (type === "hidden") return null;

  if (type === "checkbox") {
    return (
      <label className="checkbox-line" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{field.label}</span>
      </label>
    );
  }

  if (type === "select") {
    const stringValue = typeof value === "string" ? value : "";
    return (
      <select
        id={id}
        value={stringValue}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {field.required ? null : <option value="">—</option>}
        {(field.options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }

  if (type === "bool") {
    const stringValue = typeof value === "string" ? value : "";
    return (
      <select
        id={id}
        value={stringValue}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {field.required ? null : <option value="">— (inchangé)</option>}
        <option value="true">Oui</option>
        <option value="false">Non</option>
      </select>
    );
  }

  const stringValue = typeof value === "string" ? value : "";

  if (type === "textarea" || type === "json") {
    return (
      <textarea
        id={id}
        rows={field.rows ?? (type === "json" ? 5 : 3)}
        value={stringValue}
        placeholder={field.placeholder}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  const inputType =
    type === "datetime"
      ? "datetime-local"
      : type === "number"
        ? "number"
        : type === "password"
          ? "password"
          : type === "email"
            ? "email"
            : "text";

  return (
    <input
      id={id}
      type={inputType}
      value={stringValue}
      placeholder={field.placeholder}
      disabled={disabled}
      autoComplete={type === "password" ? "new-password" : "off"}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** Formulaire généré à partir de FieldDef (création, édition, configuration). */
export function DynamicForm({
  fields,
  submitLabel,
  onSubmit,
  onCancel,
  initial,
  resetOnSuccess = true,
  extra,
  compact = false,
}: DynamicFormProps): ReactNode {
  const [values, setValues] = useState<FormValues>(() => initialValues(fields, initial));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const visibleFields = fields.filter((field) => (field.type ?? "text") !== "hidden");

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy) return;
    const built = buildPayload(fields, values);
    if (built.error || !built.body) {
      setError(built.error ?? "Formulaire invalide.");
      return;
    }
    setError(null);
    setBusy(true);
    Promise.resolve()
      .then(() => onSubmit(built.body as Record<string, unknown>))
      .then(() => {
        if (resetOnSuccess) setValues(initialValues(fields, initial));
      })
      .catch((err: unknown) => {
        setError(errorMessage(err));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <form className={`dynamic-form ${compact ? "dynamic-form-compact" : ""}`} onSubmit={handleSubmit}>
      <div className="form-grid">
        {visibleFields.map((field) => {
          const type = field.type ?? "text";
          const value = values[field.name] ?? (type === "checkbox" ? false : "");
          if (type === "checkbox") {
            return (
              <div key={field.name} className="form-field form-field-checkbox">
                <FieldControl
                  field={field}
                  value={value}
                  disabled={busy}
                  onChange={(next) => setValues((prev) => ({ ...prev, [field.name]: next }))}
                />
                {field.help ? <span className="field-help">{field.help}</span> : null}
              </div>
            );
          }
          return (
            <div
              key={field.name}
              className={`form-field ${type === "textarea" || type === "json" ? "form-field-wide" : ""}`}
            >
              <label htmlFor={`field-${field.name.replace(/[^a-zA-Z0-9_-]/g, "-")}`}>
                {field.label}
                {field.required ? <span className="required"> *</span> : null}
              </label>
              <FieldControl
                field={field}
                value={value}
                disabled={busy}
                onChange={(next) => setValues((prev) => ({ ...prev, [field.name]: next }))}
              />
              {field.help ? <span className="field-help">{field.help}</span> : null}
            </div>
          );
        })}
      </div>
      {extra}
      <ErrorBanner message={error} />
      <div className="form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Enregistrement…" : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
        ) : null}
      </div>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Panneau de configuration (GET + formulaire)                                */
/* -------------------------------------------------------------------------- */

export interface ConfigPanelProps {
  title: string;
  description?: string;
  loadPath: string | null;
  loadQuery?: QueryParams;
  fields: FieldDef[];
  /** Valeurs fixes injectées dans le formulaire (ex. salonId requis par le schéma). */
  initial?: Row;
  /** Extrait l'objet à préremplir depuis la réponse (par défaut la réponse elle-même). */
  pick?: (data: unknown) => Row;
  submitLabel?: string;
  submit: (body: Record<string, unknown>) => Promise<unknown> | unknown;
  onDone?: () => void;
  /** Bouton ou contenu additionnel affiché dans l'en-tête. */
  actions?: ReactNode;
  showJson?: boolean;
  /** Masque le formulaire (lecture seule : le panneau devient un simple visualiseur JSON). */
  hideForm?: boolean;
  refreshKey?: number;
  successMessage?: string;
}

/** Panneau « lire puis modifier » : charge la ressource, affiche le JSON et un formulaire prérempli. */
export function ConfigPanel({
  title,
  description,
  loadPath,
  loadQuery,
  fields,
  initial,
  pick,
  submitLabel = "Enregistrer",
  submit,
  onDone,
  actions,
  showJson = true,
  hideForm = false,
  refreshKey,
  successMessage,
}: ConfigPanelProps): ReactNode {
  const { data, error, loading, stamp, reload } = useApi<unknown>(loadPath, loadQuery);
  const [success, setSuccess] = useState<string | null>(null);
  const previousRefresh = useRef(refreshKey);

  useEffect(() => {
    if (previousRefresh.current !== refreshKey) {
      previousRefresh.current = refreshKey;
      reload();
    }
  }, [refreshKey, reload]);

  const picked = pick ? pick(data) : isRecord(data) ? data : {};
  const merged: Row = { ...picked, ...(initial ?? {}) };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title">{title}</h3>
          {description ? <p className="muted panel-desc">{description}</p> : null}
        </div>
        <div className="panel-actions">
          {actions}
          <button type="button" className="btn btn-ghost btn-sm" onClick={reload} disabled={loading}>
            Rafraîchir
          </button>
        </div>
      </div>
      {error ? <ErrorBanner message={error} /> : null}
      {loading && !data ? <Spinner /> : null}
      {success ? (
        <div className="alert alert-success" role="status">
          {success}
        </div>
      ) : null}
      {showJson && data !== null && data !== undefined ? (
        <details className="json-details">
          <summary>Réponse actuelle de l'API</summary>
          <JsonView value={data} />
        </details>
      ) : null}
      {!hideForm && (data !== null && data !== undefined || !loadPath) ? (
        <DynamicForm
          key={`${loadPath ?? "static"}-${stamp}`}
          fields={fields}
          initial={merged}
          submitLabel={submitLabel}
          onSubmit={async (body) => {
            setSuccess(null);
            await submit(body);
            setSuccess(successMessage ?? null);
            reload();
            onDone?.();
          }}
        />
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* ResourcePanel : liste + création + édition + actions par ligne             */
/* -------------------------------------------------------------------------- */

export interface ResourcePanelProps {
  title: string;
  description?: string;
  /** Chemin GET de la liste. */
  listPath: string;
  listQuery?: QueryParams;
  columns?: string[];
  /** Champs du formulaire de création (POST vers createPath ou listPath). */
  createFields?: FieldDef[];
  createLabel?: string;
  createPath?: string | ((body: Record<string, unknown>) => string);
  createMethod?: HttpMethod;
  transformCreate?: (body: Record<string, unknown>) => Record<string, unknown>;
  /** Champs du formulaire d'édition affiché dans le détail de chaque ligne (PATCH par défaut). */
  editFields?: FieldDef[] | ((row: Row) => FieldDef[]);
  editPath?: (row: Row) => string;
  editMethod?: HttpMethod;
  transformEdit?: (body: Record<string, unknown>, row: Row) => Record<string, unknown>;
  rowActions?: (row: Row, reload: () => void) => ReactNode;
  toolbar?: ReactNode;
  actions?: ReactNode;
  onChange?: () => void;
  refreshKey?: number;
  emptyText?: string;
  paginated?: boolean;
  pageSize?: number;
  lockedMessage?: string;
  extract?: (payload: unknown) => Row[];
  createSuccessMessage?: string;
}

function rowIdentity(row: Row, index: number): string {
  if (typeof row.id === "string") return row.id;
  for (const key of ["visitId", "clientId", "salonId", "rewardId", "conversationId", "appointmentId", "campaignId", "membershipId"]) {
    if (typeof row[key] === "string") return `${key}:${String(row[key])}:${index}`;
  }
  return `row-${index}`;
}

/** Panneau de gestion générique : tableau alimenté par l'API, formulaire de création, édition et actions. */
export function ResourcePanel(props: ResourcePanelProps): ReactNode {
  const {
    title,
    description,
    listPath,
    listQuery,
    columns,
    createFields,
    createLabel,
    createPath,
    createMethod = "POST",
    transformCreate,
    editFields,
    editPath,
    editMethod = "PATCH",
    transformEdit,
    rowActions,
    toolbar,
    actions,
    onChange,
    refreshKey,
    emptyText = "Aucun élément.",
    paginated = false,
    pageSize = 20,
    lockedMessage,
    extract,
    createSuccessMessage,
  } = props;

  const [page, setPage] = useState(1);
  const [version, setVersion] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const previousRefresh = useRef(refreshKey);

  const query: QueryParams = { ...(listQuery ?? {}) };
  if (paginated) {
    query.page = page;
    query.limit = pageSize;
  }

  const { data, error, loading, reload } = useApi<unknown>(listPath, query);

  const listQueryKey = JSON.stringify(listQuery ?? {});

  useEffect(() => {
    setPage(1);
    setExpandedId(null);
  }, [listPath, listQueryKey]);

  useEffect(() => {
    if (previousRefresh.current !== refreshKey) {
      previousRefresh.current = refreshKey;
      reload();
    }
  }, [refreshKey, reload]);

  const refreshAll = (): void => {
    reload();
    setVersion((v) => v + 1);
    onChange?.();
  };

  const rows = extract ? extract(data) : extractRows(data);
  const total = extractTotal(data);
  const hasActions = Boolean(rowActions || editFields);
  const available = rows[0] ? Object.keys(rows[0]) : [];
  const visibleColumns = columns ?? available.slice(0, 9);

  const columnCount = visibleColumns.length + (hasActions ? 1 : 0);

  const handleCreate = async (body: Record<string, unknown>): Promise<void> => {
    const payload = transformCreate ? transformCreate(body) : body;
    const path = typeof createPath === "function" ? createPath(payload) : createPath ?? listPath;
    await apiRequest(createMethod, path, { body: payload });
    setCreateOpen(false);
    setSuccess(createSuccessMessage ?? null);
    refreshAll();
  };

  const locked = Boolean(lockedMessage);

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title">{title}</h3>
          {description ? <p className="muted panel-desc">{description}</p> : null}
        </div>
        <div className="panel-actions">
          {actions}
          <button type="button" className="btn btn-ghost btn-sm" onClick={refreshAll} disabled={loading}>
            Rafraîchir
          </button>
          {!locked && createFields && createFields.length > 0 ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setCreateOpen((open) => !open)}
            >
              {createOpen ? "Fermer" : `＋ ${createLabel ?? "Ajouter"}`}
            </button>
          ) : null}
        </div>
      </div>

      {lockedMessage ? <div className="alert alert-warning">{lockedMessage}</div> : null}

      {!locked && createFields && createFields.length > 0 && createOpen ? (
        <div className="sub-panel">
          <h4>{createLabel ?? "Nouvel élément"}</h4>
          <DynamicForm
            fields={createFields}
            submitLabel={createLabel ?? "Créer"}
            onSubmit={handleCreate}
            onCancel={() => setCreateOpen(false)}
          />
        </div>
      ) : null}

      {toolbar ? <div className="toolbar-row">{toolbar}</div> : null}

      {success ? (
        <div className="alert alert-success" role="status">
          {success}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} /> : null}

      {loading && rows.length === 0 && !error ? <Spinner /> : null}

      {!error && rows.length === 0 && !loading ? <p className="empty-state">{emptyText}</p> : null}

      {rows.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {visibleColumns.map((column) => (
                  <th key={column}>{columnLabel(column)}</th>
                ))}
                {hasActions ? <th className="actions-head">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const key = rowIdentity(row, index);
                const expanded = expandedId === key;
                const editFieldsForRow =
                  typeof editFields === "function" ? editFields(row) : editFields ?? null;
                const rawCellValue = (column: string): unknown =>
                  column.includes(".") ? getPathValue(row, column) : row[column];

                return (
                  <Fragment key={key}>
                    <tr className={expanded ? "row-expanded" : ""}>
                      {visibleColumns.map((column) => {
                        const value = rawCellValue(column);
                        const title = typeof value === "string" ? value : undefined;
                        return (
                          <td key={column} title={title}>
                            {formatCell(column, value)}
                          </td>
                        );
                      })}
                      {hasActions ? (
                        <td className="actions-cell">
                          {rowActions ? rowActions(row, refreshAll) : null}
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setExpandedId(expanded ? null : key)}
                          >
                            {expanded ? "Réduire" : editFieldsForRow ? "Détails / Modifier" : "Détails"}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                    {expanded ? (
                      <tr className="details-row">
                        <td colSpan={columnCount}>
                          <div className="details-body">
                            {editFieldsForRow && editFieldsForRow.length > 0 && editPath ? (
                              <div className="editor-block">
                                <h4>Modifier</h4>
                                <DynamicForm
                                  key={`edit-${key}-${version}`}
                                  fields={editFieldsForRow}
                                  initial={row}
                                  submitLabel="Enregistrer les modifications"
                                  onSubmit={async (body) => {
                                    const payload = transformEdit ? transformEdit(body, row) : body;
                                    await apiRequest(editMethod, editPath(row), { body: payload });
                                    refreshAll();
                                  }}
                                  compact
                                />
                              </div>
                            ) : null}
                            <JsonView value={row} />
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {paginated && rows.length > 0 ? (
        <div className="pagination-bar">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || loading}
          >
            ← Précédent
          </button>
          <span className="muted">
            Page {page}
            {total !== null ? ` — ${total} résultat${total > 1 ? "s" : ""}` : ""}
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setPage((p) => p + 1)}
            disabled={loading || (total !== null ? page * pageSize >= total : rows.length < pageSize)}
          >
            Suivant →
          </button>
        </div>
      ) : null}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Petites aides réutilisables                                                */
/* -------------------------------------------------------------------------- */

/** Bouton d'action avec confirmation vers une URL API (sans corps). */
export function HttpActionButton({
  label,
  method,
  path,
  confirm,
  variant = "secondary",
  onDone,
  body,
}: {
  label: string;
  method: HttpMethod;
  path: string;
  confirm?: string;
  variant?: "primary" | "secondary" | "danger" | "ghost";
  onDone?: () => void;
  body?: unknown;
}): ReactNode {
  return (
    <ActionButton
      label={label}
      variant={variant}
      confirm={confirm}
      onClick={async () => {
        await apiRequest(method, path, body !== undefined ? { body } : {});
      }}
      onDone={onDone}
    />
  );
}

/** Bouton de téléchargement authentifié d'une ressource API. */
export function DownloadButton({ label, path }: { label: string; path: string }): ReactNode {
  return (
    <ActionButton
      label={label}
      variant="ghost"
      busyLabel="Téléchargement…"
      onClick={async () => {
        await apiDownload(path);
      }}
    />
  );
}
