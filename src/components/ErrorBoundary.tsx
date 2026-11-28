import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("[Plenário ErrorBoundary]", error, info.componentStack);
  }

  handleRecover = (): void => {
    try {
      localStorage.removeItem("plenariocaotico_v2_state");
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            padding: "24px",
            background: "#070e16",
            color: "#f1f5f9",
            fontFamily: "'Space Grotesk', system-ui, sans-serif",
            textAlign: "center",
          }}
        >
          <div
            style={{
              maxWidth: "420px",
              padding: "24px",
              borderRadius: "14px",
              background: "#0d1722",
              border: "1px solid rgba(212, 164, 70, 0.45)",
            }}
          >
            <h2 style={{ margin: "0 0 8px", color: "#f6d68f" }}>
              🔨 Sessão Interrompida por Curto-Circuito
            </h2>
            <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: "14px" }}>
              A taquigrafia encontrou um erro inesperado na tela. Clique abaixo
              para limpar o estado local e reabrir o Plenário Caótico.
            </p>
            <button
              type="button"
              onClick={this.handleRecover}
              style={{
                padding: "10px 16px",
                borderRadius: "9px",
                border: "none",
                background: "#d4a446",
                color: "#081018",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Reabrir Sessão Extraordinária
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
