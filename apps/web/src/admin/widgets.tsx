import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { ErrorBanner, JsonView, Spinner, useApi } from "./ui";

/** Propriétés communes aux modules d'un salon. */
export interface ModuleProps {
  salonId: string;
  /** Préfixe d'API du salon : `/api/v1/salons/{salonId}`. */
  base: string;
  /** Identifiant client transmis par la route (ex. onglet Cartes → client présélectionné). */
  sub?: string;
  /** Met à jour l'identifiant client dans la route (onglet + client). */
  onSelectClient?: (clientId: string) => void;
}

export interface ActionOutput {
  title: string;
  payload?: unknown;
  error?: string;
}

/** Affiche la réponse (ou l'erreur) d'une action API dans un panneau dédié. */
export function OutputPanel({
  output,
  onClose,
}: {
  output: ActionOutput | null;
  onClose?: () => void;
}): ReactNode {
  if (!output) return null;
  return (
    <section className={`panel output-panel ${output.error ? "output-error" : ""}`}>
      <div className="panel-head">
        <h3 className="panel-title">{output.title}</h3>
        {onClose ? (
          <div className="panel-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              Fermer
            </button>
          </div>
        ) : null}
      </div>
      {output.error ? (
        <ErrorBanner message={output.error} />
      ) : (
        <JsonView value={output.payload ?? null} />
      )}
    </section>
  );
}

export interface ClientScopedPanelProps {
  title: string;
  description?: string;
  initialClientId?: string;
  /** Construit le chemin GET à partir de l'identifiant client. */
  loadPath: (clientId: string) => string;
  onClientChange?: (clientId: string) => void;
  showJson?: boolean;
  actions?: ReactNode;
  children?: (clientId: string, reload: () => void, stamp: number) => ReactNode;
}

/**
 * Panneau dont la ressource dépend d'un identifiant client saisi par l'admin
 * (récompenses, préférences de relance, progression de parrainage…).
 */
export function ClientScopedPanel({
  title,
  description,
  initialClientId,
  loadPath,
  onClientChange,
  showJson = true,
  actions,
  children,
}: ClientScopedPanelProps): ReactNode {
  const [input, setInput] = useState(initialClientId ?? "");
  const [clientId, setClientId] = useState(initialClientId ?? "");
  const lastInitial = useRef(initialClientId);

  useEffect(() => {
    if (initialClientId && initialClientId !== lastInitial.current) {
      lastInitial.current = initialClientId;
      setInput(initialClientId);
      setClientId(initialClientId);
    }
  }, [initialClientId]);

  const state = useApi<unknown>(clientId ? loadPath(clientId) : null);

  const apply = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const next = input.trim();
    setClientId(next);
    onClientChange?.(next);
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h3 className="panel-title">{title}</h3>
          {description ? <p className="muted panel-desc">{description}</p> : null}
        </div>
        <div className="panel-actions">
          {actions}
          {clientId ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={state.reload}
              disabled={state.loading}
            >
              Rafraîchir
            </button>
          ) : null}
        </div>
      </div>

      <form className="filter-row" onSubmit={apply}>
        <input
          type="text"
          placeholder="Identifiant client (UUID)"
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <button type="submit" className="btn btn-secondary">
          Charger le client
        </button>
      </form>

      {!clientId ? (
        <p className="empty-state">
          Saisissez l'identifiant d'un client (onglet « Clients ») puis cliquez sur « Charger le client ».
        </p>
      ) : null}

      {state.error ? <ErrorBanner message={state.error} /> : null}
      {state.loading && state.data === null ? <Spinner /> : null}

      {clientId && state.data !== null ? (
        <>
          {showJson ? (
            <details className="json-details" open>
              <summary>Réponse de l'API</summary>
              <JsonView value={state.data} />
            </details>
          ) : null}
          {children ? (
            <div className="client-scoped-children">
              {children(clientId, state.reload, state.stamp)}
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
