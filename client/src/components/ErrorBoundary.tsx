import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("UI error boundary caught:", error.name, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#050505] text-[#F5F2EB] flex items-center justify-center px-6">
          <div className="w-full max-w-md border border-white/20 bg-[#0A0A0A] p-8 space-y-5">
            <div className="text-sm font-bold tracking-[-0.02em] text-[#F5F2EB]">
              ModelMesh
            </div>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight text-[#F5F2EB]">
                Something interrupted the page
              </h1>
              <p className="text-xs leading-relaxed text-[#F5F2EB]/65">
                Reloading usually clears this right away. Your saved account,
                keys, and chat history are safe.
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 py-2.5 text-xs font-mono font-semibold bg-[#F5F2EB] text-[#050505] hover:bg-white transition-colors"
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
